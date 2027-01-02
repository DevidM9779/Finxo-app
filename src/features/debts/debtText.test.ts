import { describe, expect, it } from 'vitest';

import { debtInsightGoldenCases } from '@/engine/__fixtures__/scenarios';
import { debtInsight } from '@/engine/loans/debtInsight';
import { debtAssumptions, debtLines } from '@/features/debts/debtText';
import { DebtInsightInputSchema } from '@/schemas/debtInsight';

function insightOf(id: 'D1' | 'D4' | 'D5') {
  const golden = debtInsightGoldenCases.find((candidate) => candidate.id === id);
  return debtInsight(DebtInsightInputSchema.parse(golden?.input));
}

describe('debtLines (AC-25)', () => {
  const d1 = insightOf('D1');

  it('names the interest of the first payment of D1, and when principal takes over', () => {
    expect(debtLines(d1.current, d1.current, '2026-12')).toEqual([
      'Of the first payment of $1,199.10, an estimated $1,000.00 is interest.',
      'From June 2045 on, more of each payment goes to what you owe than to interest.',
    ]);
  });

  it('takes the month from the plan with the extra payment', () => {
    expect(debtLines(d1.current, d1.withExtra ?? d1.current, '2026-12')[1]).toBe(
      'From May 2036 on, more of each payment goes to what you owe than to interest.',
    );
  });

  it('says that the whole payment lowers what you owe without interest (D4, EC-8)', () => {
    const d4 = insightOf('D4');
    expect(debtLines(d4.current, d4.withExtra ?? d4.current, '2026-12')).toEqual([
      'The whole first payment of $1,000.00 lowers what you owe.',
    ]);
  });

  it('leaves the second line out when principal never takes over (D5)', () => {
    const d5 = insightOf('D5');
    expect(debtLines(d5.current, d5.current, '2026-12')).toEqual([
      'Of the first payment of $30,000.00, an estimated $20,000.00 is interest.',
    ]);
  });

  it('has no line without a payment', () => {
    const empty = { ...d1.current, rows: { nominal: [], todaysDollars: [] } };
    expect(debtLines(empty, empty, '2026-12')).toEqual([]);
  });
});

describe('debtAssumptions (AC-29)', () => {
  const interest = 'Interest is added monthly, and the APR stays the same.';
  const minimum =
    "The minimum payment is that month's interest plus 1% of the balance, at least $25.";

  it.each([
    ['amortized', 'nominal', [interest]],
    ['amortized', 'todaysDollars', [interest, 'Prices rise 3% a year.']],
    ['revolving', 'nominal', [interest, minimum]],
    ['revolving', 'todaysDollars', [interest, minimum, 'Prices rise 3% a year.']],
  ] as const)('lists them for a %s Debt in %s', (form, view, expected) => {
    expect(debtAssumptions(form, 300, view)).toEqual(expected);
  });
});
