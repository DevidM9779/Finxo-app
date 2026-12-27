import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import { testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { ScenarioSchema, type Change } from '@/schemas/scenario';

import { moveChanges } from './moveChanges';

const debtId = testId(1);
const amount = cents(10_000);

const lumpSum = (id: number, atPeriod: number): Change => ({
  id: testId(id),
  kind: 'extra-payment',
  debtId,
  extraPayment: { kind: 'lump-sum', amount, atPeriod },
});
const recurring = (id: number, fromPeriod: number, untilPeriod?: number): Change => ({
  id: testId(id),
  kind: 'extra-payment',
  debtId,
  extraPayment: {
    kind: 'recurring',
    amount,
    fromPeriod,
    ...(untilPeriod !== undefined && { untilPeriod }),
  },
});
const expenseAmount = (id: number, expense: number, fromPeriod: number): Change => ({
  id: testId(id),
  kind: 'expense-amount',
  expenseId: testId(expense),
  fromPeriod,
  monthlyAmount: amount,
});
const contribution = (id: number, account: number, fromPeriod: number): Change => ({
  id: testId(id),
  kind: 'contribution-amount',
  accountId: testId(account),
  fromPeriod,
  monthlyContribution: amount,
});

describe('moveChanges (AC-22)', () => {
  it('moves what starts later, and starts what still applies at Period 0', () => {
    expect(
      moveChanges(
        [
          expenseAmount(10, 2, 5),
          contribution(11, 3, 2),
          recurring(12, 6),
          recurring(13, 1),
          recurring(14, 2, 9),
        ],
        4,
      ),
    ).toStrictEqual([
      expenseAmount(10, 2, 1),
      contribution(11, 3, 0),
      recurring(12, 2),
      recurring(13, 0),
      recurring(14, 0, 5),
    ]);
  });

  it('removes a lump sum in the past, and keeps one in the new Start month', () => {
    expect(moveChanges([lumpSum(10, 3), lumpSum(11, 4)], 4)).toEqual([lumpSum(11, 0)]);
  });

  it('removes a recurring ExtraPayment that has ended, and keeps one for its last month (EC-26)', () => {
    expect(moveChanges([recurring(10, 0, 3), recurring(11, 0, 4)], 4)).toEqual([
      recurring(11, 0, 0),
    ]);
  });

  it('keeps only the later of two started Changes that set the same amount (EC-26)', () => {
    const changes = [
      expenseAmount(10, 2, 3),
      expenseAmount(11, 2, 1),
      expenseAmount(12, 5, 1), // another Expense
      contribution(13, 3, 0),
      contribution(14, 3, 4),
    ];
    expect(moveChanges(changes, 4)).toEqual([
      expenseAmount(10, 2, 0),
      expenseAmount(12, 5, 0),
      contribution(14, 3, 0),
    ]);
  });

  it('keeps a started Change next to one that starts later', () => {
    expect(moveChanges([expenseAmount(10, 2, 1), expenseAmount(11, 2, 9)], 4)).toEqual([
      expenseAmount(10, 2, 0),
      expenseAmount(11, 2, 5),
    ]);
  });

  it('keeps every started ExtraPayment, because they add up', () => {
    expect(moveChanges([recurring(10, 0), recurring(11, 1)], 4)).toEqual([
      recurring(10, 0),
      recurring(11, 0),
    ]);
  });

  const arbitraryScenario = profileArbitrary().map(({ scenarios }) => scenarios[0]);
  const arbitraryPeriods = fc.integer({ min: 0, max: 700 });

  it('gives a valid Scenario, and changes no argument', () => {
    fc.assert(
      fc.property(arbitraryScenario, arbitraryPeriods, (scenario, periods) => {
        fc.pre(scenario !== undefined);
        const before = structuredClone(scenario);
        const moved = { ...scenario, changes: moveChanges(scenario.changes, periods) };
        expect(ScenarioSchema.parse(moved)).toEqual(moved);
        expect(scenario).toEqual(before);
      }),
    );
  });

  it('moving by a and then by b is moving by a + b', () => {
    fc.assert(
      fc.property(arbitraryScenario, arbitraryPeriods, arbitraryPeriods, (scenario, a, b) => {
        const changes = scenario?.changes ?? [];
        expect(moveChanges(moveChanges(changes, a), b)).toEqual(moveChanges(changes, a + b));
      }),
    );
  });
});
