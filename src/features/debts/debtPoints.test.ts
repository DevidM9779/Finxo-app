import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { debtInsightGoldenCases } from '@/engine/__fixtures__/scenarios';
import { debtInsight } from '@/engine/loans/debtInsight';
import { cents } from '@/engine/money';
import { debtPoints } from '@/features/debts/debtPoints';
import { DebtInsightInputSchema } from '@/schemas/debtInsight';

const none = cents(0);
const rows = (count: number) =>
  Array.from({ length: count }, (_, period) => ({
    period,
    interest: none,
    principal: none,
    extra: none,
    balance: none,
  }));

describe('debtPoints (AC-29)', () => {
  it('gives D1 the first payment, each December and the last payment', () => {
    const d1 = debtInsightGoldenCases.find(({ id }) => id === 'D1');
    const plan = debtInsight(DebtInsightInputSchema.parse(d1?.input)).current;
    const points = debtPoints(plan.rows.nominal, '2026-12');

    expect(points.map(({ month }) => month)).toEqual([
      ...Array.from({ length: 30 }, (_, year) => `${String(2026 + year)}-12`),
      '2056-11',
    ]);
    expect(points[0]).toEqual({
      period: 0,
      month: '2026-12',
      year: 2026,
      row: plan.rows.nominal[0],
    });
    expect(points.at(-1)?.row).toBe(plan.rows.nominal[359]);
  });

  it('is in order, starts with Period 0 and ends with the last payment', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 600 }),
        fc.integer({ min: 1, max: 12 }),
        (count, month) => {
          const startMonth = `2026-${String(month).padStart(2, '0')}`;
          const periods = debtPoints(rows(count), startMonth).map(({ period }) => period);

          expect(periods[0]).toBe(0);
          expect(periods.at(-1)).toBe(count - 1);
          expect(periods).toEqual([...new Set(periods)].sort((a, b) => a - b));
        },
      ),
    );
  });

  it('has no points without a payment', () => {
    expect(debtPoints([], '2026-12')).toEqual([]);
  });
});
