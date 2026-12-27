import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { equityGoldenCases } from '@/engine/__fixtures__/profileEdits';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { AssetSchema, ProfileDebtSchema } from '@/schemas/profileItems';

import { equity } from './equity';

describe('equity (AC-14, EC-17)', () => {
  it.each(equityGoldenCases)(
    '$id: market value $marketValue, linked balance $linkedBalance',
    ({ marketValue, linkedBalance, equity: expected }) => {
      const debts = [
        { id: testId(1), name: 'Other loan', balance: 999 },
        { id: testId(2), name: 'Linked loan', balance: linkedBalance ?? 777 },
      ].map((debt) =>
        ProfileDebtSchema.parse({
          ...debt,
          form: 'revolving',
          aprBps: 0,
          paymentPlan: { kind: 'minimum' },
        }),
      );
      const asset = AssetSchema.parse({
        id: testId(3),
        name: 'Asset',
        marketValue,
        ...(linkedBalance !== null && { debtId: testId(2) }),
      });
      expect(equity(asset, debts)).toBe(expected);
    },
  );

  it('is 12,500,000 for the home of sampleProfile', () => {
    const home = sampleProfile.assets.find(({ id }) => id === sampleIds.home);
    expect(home && equity(home, sampleProfile.debts)).toBe(12_500_000);
  });

  it('plus the linked balance is the market value', () => {
    fc.assert(
      fc.property(profileArbitrary(), ({ assets, debts }) => {
        for (const asset of assets) {
          const linked = debts.find(({ id }) => id === asset.debtId)?.balance ?? 0;
          expect(equity(asset, debts) + linked).toBe(asset.marketValue);
        }
      }),
    );
  });
});
