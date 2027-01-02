import { describe, expect, it } from 'vitest';

import { growthDatasets } from '@/engine/__fixtures__/growth';
import { debtInsightGoldenCases, scenarioGoldenCases } from '@/engine/__fixtures__/scenarios';
import { cents } from '@/engine/money';
import { compareScenario } from '@/engine/scenario/compareScenario';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import {
  debtDifferenceText,
  monthlyEffectText,
  shortfallText,
} from '@/features/scenarios/comparisonText';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema } from '@/schemas/profile';
import { HistoricalReturnsSchema } from '@/schemas/returns';

const effect = (leftOver: number, takeHomePay = 0, preTaxContributions = 0) => ({
  period: 12,
  leftOver: cents(leftOver),
  takeHomePay: cents(takeHomePay),
  preTaxContributions: cents(preTaxContributions),
});

/** The shortfall lines of a golden case that the engine can run without the bundled data. */
function linesOf(id: 'C2' | 'C3') {
  const golden = scenarioGoldenCases.find((candidate) => candidate.id === id);
  if (!golden || golden.dataset === 'bundled') {
    throw new Error(`No case ${id}`);
  }
  const profile = FinancialProfileSchema.parse(golden.profile);
  const comparison = compareScenario(
    { profile, horizonPeriods: golden.horizonPeriods, seed: golden.seed },
    taxYear2026,
    HistoricalReturnsSchema.parse(growthDatasets[golden.dataset]),
  );
  return shortfallText(comparison, profile);
}

const debt = (periodsToPayoff: number | null, interest: number) => ({
  debtId: sampleProfile.debts[0]?.id ?? '',
  periodsToPayoff,
  totalInterest: { nominal: cents(interest), todaysDollars: cents(interest) },
});

describe('monthlyEffectText (AC-20)', () => {
  it('writes both lines for C1', () => {
    expect(monthlyEffectText(effect(-16_700, -11_700, 15_000), '2026-12')).toEqual([
      'Once every change has started, an estimated $167.00 a month less is left over, in December 2026 dollars.',
      '$150.00 a month more goes in before tax, and take-home pay falls by an estimated $117.00.',
    ]);
  });

  it('says "more" and "rises" the other way round', () => {
    expect(monthlyEffectText(effect(5_000, 11_700, -15_000), '2026-12')).toEqual([
      'Once every change has started, an estimated $50.00 a month more is left over, in December 2026 dollars.',
      '$150.00 a month less goes in before tax, and take-home pay rises by an estimated $117.00.',
    ]);
  });

  it('says "about the same" at 0', () => {
    expect(monthlyEffectText(effect(0), '2026-12')).toEqual([
      'Once every change has started, about the same amount is left over, in December 2026 dollars.',
    ]);
  });
});

describe('shortfallText (AC-21)', () => {
  it('names the first month and the account, for C2 only with the changes', () => {
    expect(linesOf('C2')).toEqual([
      'In March 2027, more goes out than comes in with these changes. This estimate takes the difference from Savings.',
    ]);
  });

  it('says for C3 that it happens without the changes too, and that the account empties', () => {
    const lines = linesOf('C3');
    expect(lines[0]).toBe(
      'In December 2026, more goes out than comes in with these changes. This estimate takes the difference from Brokerage. This also happens without your changes.',
    );
    expect(lines[1]).toMatch(/Brokerage is empty by|Brokerage could be empty by/);
  });

  it('is empty without a Shortfall, as in C1', () => {
    const none = { firstShortfall: { baseline: null, scenario: null } };
    expect(shortfallText(none as never, sampleProfile)).toEqual([]);
  });
});

describe('debtDifferenceText (AC-18, EC-7, EC-15)', () => {
  const text = (before: ReturnType<typeof debt>, after: ReturnType<typeof debt>) =>
    debtDifferenceText(before, after, 'todaysDollars');

  it('says how much sooner and how much less interest', () => {
    expect(text(debt(360, 16_949_776), debt(252, 12_229_162))).toEqual([
      '9 years sooner',
      'An estimated $47,206 less interest',
    ]);
  });

  it.each([
    [19, '1 year and 7 months sooner'],
    [13, '1 year and 1 month sooner'],
    [1, '1 month sooner'],
    [2, '2 months sooner'],
    [12, '1 year sooner'],
  ])('writes %i Periods as "%s"', (periods, expected) => {
    expect(text(debt(100, 0), debt(100 - periods, 0))).toEqual([expected]);
  });

  it('says "No change" when nothing differs', () => {
    expect(text(debt(234, 888_694), debt(234, 888_694))).toEqual(['No change']);
    expect(text(debt(null, 5), debt(null, 5))).toEqual(['No change']);
  });

  it('says that a Debt is only paid off with the extra payment (D5)', () => {
    const d5 = debtInsightGoldenCases.find(({ id }) => id === 'D5')?.expected;
    const lines = text(
      debt(d5?.current.periodsToPayoff ?? null, d5?.current.totalInterest.today ?? 0),
      debt(d5?.withExtra.periodsToPayoff ?? null, d5?.withExtra.totalInterest.today ?? 0),
    );
    expect(lines[0]).toBe('Paid off within 50 years only with the extra payment');
  });
});

describe('the copy', () => {
  it('never promises', () => {
    const all = [
      ...monthlyEffectText(effect(-1, -1, 1), '2026-12'),
      ...linesOf('C2'),
      ...linesOf('C3'),
      ...debtDifferenceText(debt(null, 2), debt(5, 1), 'nominal'),
    ].join(' ');
    expect(all).not.toMatch(/\bwill\b|guarantee/i);
  });
});
