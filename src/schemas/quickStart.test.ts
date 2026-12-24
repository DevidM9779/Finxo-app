import { describe, expect, it } from 'vitest';

import { QuickStartSchema } from '@/schemas/quickStart';

describe('QuickStartSchema', () => {
  it('accepts whole, non-negative cents', () => {
    const input = { grossMonthlyIncome: 500_000, monthlyHousingExpense: 0 };
    expect(QuickStartSchema.parse(input)).toEqual(input);
  });

  it('drops unknown keys', () => {
    const parsed = QuickStartSchema.parse({
      grossMonthlyIncome: 1,
      monthlyHousingExpense: 2,
      extra: true,
    });
    expect(parsed).toEqual({ grossMonthlyIncome: 1, monthlyHousingExpense: 2 });
  });

  it.each([
    ['fractional cents', { grossMonthlyIncome: 100.5, monthlyHousingExpense: 0 }],
    ['negative amounts', { grossMonthlyIncome: 100, monthlyHousingExpense: -1 }],
    ['strings', { grossMonthlyIncome: '100', monthlyHousingExpense: 0 }],
    ['unsafe integers', { grossMonthlyIncome: 2 ** 53, monthlyHousingExpense: 0 }],
    ['NaN', { grossMonthlyIncome: Number.NaN, monthlyHousingExpense: 0 }],
    ['a missing field', { grossMonthlyIncome: 100 }],
    ['null', null],
  ])('rejects %s', (_label, input) => {
    expect(QuickStartSchema.safeParse(input).success).toBe(false);
  });
});
