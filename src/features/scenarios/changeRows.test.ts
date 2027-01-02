import { describe, expect, it } from 'vitest';

import { changeRows } from '@/features/scenarios/changeRows';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

const withChanges = (changes: readonly unknown[], edit: Partial<FinancialProfile> = {}) =>
  FinancialProfileSchema.parse({
    ...sampleProfile,
    ...edit,
    scenarios: [{ id: sampleIds.scenario, name: 'My scenario', changes }],
  });

const extra = (n: number, debtId: string, extraPayment: unknown) => ({
  id: testId(n),
  kind: 'extra-payment',
  debtId,
  extraPayment,
});

const NO_EFFECT = 'This debt is paid off by then, so this has no effect.';
const AFTER_END = 'This starts after the end of the comparison.';

describe('changeRows', () => {
  it("writes the rows of sampleProfile's Scenario", () => {
    expect(changeRows(sampleProfile, 325)).toEqual([
      {
        id: sampleIds.extraPaymentChange,
        name: 'Home loan',
        detail: '$200.00 extra a month, from December 2026',
        note: null,
      },
      {
        id: sampleIds.expenseChange,
        name: 'Dining out',
        detail: '$450.00 → $300.00 a month, from January 2027',
        note: null,
      },
      {
        id: sampleIds.contributionChange,
        name: '401(k)',
        detail: '$500.00 → $650.00 a month, from December 2027',
        note: null,
      },
    ]);
  });

  it('writes a lump sum and a payment with a last month', () => {
    const profile = withChanges([
      extra(30, sampleIds.homeLoan, { kind: 'lump-sum', amount: 500_000, atPeriod: 3 }),
      extra(31, sampleIds.homeLoan, {
        kind: 'recurring',
        amount: 10_000,
        fromPeriod: 1,
        untilPeriod: 12,
      }),
    ]);
    expect(changeRows(profile, 325).map(({ detail }) => detail)).toEqual([
      '$5,000.00 extra once, in March 2027',
      '$100.00 extra a month, from January 2027 until December 2027',
    ]);
  });

  it('notes an ExtraPayment that starts after the Debt is paid off (EC-4)', () => {
    const lumpSum = (atPeriod: number) =>
      extra(32, sampleIds.creditCard, { kind: 'lump-sum', amount: 100, atPeriod });
    // The card is paid off after 234 Periods: Period 233 is the last payment.
    expect(changeRows(withChanges([lumpSum(233)]), 325)[0]?.note).toBeNull();
    expect(changeRows(withChanges([lumpSum(234)]), 325)[0]?.note).toBe(NO_EFFECT);
    const paid = withChanges([lumpSum(0)], {
      debts: sampleProfile.debts.map((debt) => ({ ...debt, balance: 0 as never })),
    });
    expect(changeRows(paid, 325)[0]?.note).toBe(NO_EFFECT);
  });

  it('notes a Change that starts after the Horizon (EC-5)', () => {
    expect(changeRows(sampleProfile, 12).map(({ note }) => note)).toEqual([null, null, AFTER_END]);
    // Without a Horizon there is no end to speak of.
    expect(changeRows(sampleProfile, undefined).map(({ note }) => note)).toEqual([
      null,
      null,
      null,
    ]);
  });
});

describe('changeRows: amounts that are too large (EC-21)', () => {
  const huge = { kind: 'recurring', amount: 5_000_000_000_000_000, fromPeriod: 0 };

  it('still lists the Changes, and says why on each', () => {
    const profile = withChanges([
      extra(40, sampleIds.creditCard, huge),
      extra(41, sampleIds.creditCard, huge),
    ]);
    expect(changeRows(profile, 325).map(({ note }) => note)).toEqual([
      'That amount is too large to estimate.',
      'That amount is too large to estimate.',
    ]);
  });
});
