import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { scenarioGoldenCases } from '@/engine/__fixtures__/scenarios';
import { extraPaymentsOf, segmentAt, timeline } from '@/engine/scenario/timeline';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import type { Change } from '@/schemas/scenario';

const changesOf = (profile: FinancialProfile) => profile.scenarios[0]?.changes ?? [];

const amountsOf = ({ expenses, accounts }: FinancialProfile) => ({
  expenses: expenses.map(({ monthlyAmount }) => monthlyAmount),
  contributions: accounts.map(({ monthlyContribution }) => monthlyContribution),
});

type AmountChange = Exclude<Change, { kind: 'extra-payment' }>;
const isAmountChange = (change: Change): change is AmountChange => change.kind !== 'extra-payment';

/** The latest amount that has started by `period`, else `base`. */
function inForce(changes: readonly Change[], id: string, period: number, base: number): number {
  const started = changes
    .filter(isAmountChange)
    .filter(
      (change) =>
        (change.kind === 'expense-amount' ? change.expenseId : change.accountId) === id &&
        change.fromPeriod <= period,
    )
    .toSorted((a, b) => a.fromPeriod - b.fromPeriod)
    .at(-1);
  if (!started) {
    return base;
  }
  return started.kind === 'expense-amount' ? started.monthlyAmount : started.monthlyContribution;
}

describe('timeline: golden cases', () => {
  it.each(scenarioGoldenCases)(
    'golden $id: segments and ExtraPayments',
    ({ profile: raw, segments, extraPayments }) => {
      const profile = FinancialProfileSchema.parse(raw);
      const changes = changesOf(profile);
      expect(
        timeline(profile, changes).map(({ fromPeriod, profile: segment }) => ({
          fromPeriod,
          ...amountsOf(segment),
        })),
      ).toEqual(segments);
      for (const { id } of profile.debts) {
        expect(extraPaymentsOf(changes, id)).toEqual(
          extraPayments.find(({ debtId }) => debtId === id)?.payments ?? [],
        );
      }
    },
  );

  it('finds the segment in force in a Period', () => {
    const segments = timeline(sampleProfile, changesOf(sampleProfile));
    expect([0, 1, 11, 12, 599].map((period) => segmentAt(segments, period).fromPeriod)).toEqual([
      0, 1, 1, 12, 12,
    ]);
  });
});

describe('timeline: properties', () => {
  const arbitraryProfile = profileArbitrary({ maxRuns: 100 });

  it('starts at 0, rises, and has the latest started amount in every segment', () => {
    fc.assert(
      fc.property(arbitraryProfile, (profile) => {
        const changes = changesOf(profile);
        const segments = timeline(profile, changes);
        const starts = segments.map(({ fromPeriod }) => fromPeriod);
        const distinct = new Set([0, ...changes.filter(isAmountChange).map((c) => c.fromPeriod)]);
        expect(starts).toEqual([...distinct].toSorted((a, b) => a - b));

        for (const { fromPeriod, profile: segment } of segments) {
          expect(amountsOf(segment)).toEqual({
            expenses: profile.expenses.map(({ id, monthlyAmount }) =>
              inForce(changes, id, fromPeriod, monthlyAmount),
            ),
            contributions: profile.accounts.map(({ id, monthlyContribution }) =>
              inForce(changes, id, fromPeriod, monthlyContribution),
            ),
          });
        }
      }),
    );
  });

  it('is the profile itself without Changes, and mutates nothing', () => {
    fc.assert(
      fc.property(arbitraryProfile, (profile) => {
        const before = structuredClone(profile);
        expect(timeline(profile, [])).toEqual([{ fromPeriod: 0, profile }]);
        timeline(profile, changesOf(profile));
        expect(profile).toEqual(before);
      }),
    );
  });
});
