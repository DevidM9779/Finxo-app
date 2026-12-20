import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { debtGoldenCases } from '@/engine/__fixtures__/debts';
import { cents } from '@/engine/money';
import { ExtraPaymentSchema, type ExtraPayment } from '@/schemas/debt';

import { extraPaymentsDue } from './extraPayments';

/** A valid ExtraPayment of either kind, Periods within 0–599. */
const arbitraryExtraPayment: fc.Arbitrary<ExtraPayment> = fc.oneof(
  fc
    .record({
      amount: fc.integer({ min: 1, max: 100_000_000 }),
      fromPeriod: fc.integer({ min: 0, max: 599 }),
      span: fc.option(fc.integer({ min: 0, max: 599 }), { nil: undefined }),
    })
    .map(({ amount, fromPeriod, span }): ExtraPayment => ({
      kind: 'recurring',
      amount: cents(amount),
      fromPeriod,
      ...(span === undefined ? {} : { untilPeriod: Math.min(599, fromPeriod + span) }),
    })),
  fc
    .record({
      amount: fc.integer({ min: 1, max: 100_000_000 }),
      atPeriod: fc.integer({ min: 0, max: 599 }),
    })
    .map(({ amount, atPeriod }): ExtraPayment => ({
      kind: 'lump-sum',
      amount: cents(amount),
      atPeriod,
    })),
);

/** Independent reference: is this ExtraPayment active in the Period? */
function isActive(extra: ExtraPayment, period: number): boolean {
  if (extra.kind === 'lump-sum') {
    return extra.atPeriod === period;
  }
  return period >= extra.fromPeriod && (extra.untilPeriod ?? Infinity) >= period;
}

function goldenExtraPayments(id: string): ExtraPayment[] {
  const golden = debtGoldenCases.find((c) => c.id === id);
  if (!golden) {
    throw new Error(`Missing golden case ${id}`);
  }
  return golden.input.extraPayments.map((extra) => ExtraPaymentSchema.parse(extra));
}

describe('extraPaymentsDue', () => {
  it('sums exactly the ExtraPayments active in the Period (property)', () => {
    fc.assert(
      fc.property(
        fc.array(arbitraryExtraPayment, { maxLength: 5 }),
        fc.integer({ min: 0, max: 599 }),
        (extras, period) => {
          const expected = extras
            .filter((extra) => isActive(extra, period))
            .reduce((total, extra) => total + extra.amount, 0);
          expect(extraPaymentsDue(period, extras)).toBe(expected);
        },
      ),
    );
  });

  it('is 0 when no ExtraPayment covers the Period (property, EC-13)', () => {
    fc.assert(
      fc.property(fc.array(arbitraryExtraPayment, { maxLength: 5 }), (extras) => {
        const latest = Math.max(
          -1,
          ...extras.map((e) =>
            e.kind === 'lump-sum' ? e.atPeriod : (e.untilPeriod ?? Number.POSITIVE_INFINITY),
          ),
        );
        if (Number.isFinite(latest) && latest < 599) {
          expect(extraPaymentsDue(latest + 1, extras)).toBe(0);
        }
        expect(extraPaymentsDue(0, [])).toBe(0);
      }),
    );
  });

  it.each([
    [11, 0],
    [12, 20_000],
    [23, 20_000],
    [24, 0],
  ])('golden G9: recurring for Periods 12–23 gives %d → %d (AC-11)', (period, expected) => {
    expect(extraPaymentsDue(period, goldenExtraPayments('G9'))).toBe(expected);
  });

  it.each([
    [11, 0],
    [12, 1_000_000],
    [13, 0],
  ])('golden G8: lump-sum at Period 12 gives %d → %d (AC-11)', (period, expected) => {
    expect(extraPaymentsDue(period, goldenExtraPayments('G8'))).toBe(expected);
  });

  it('golden G8 + G9: ExtraPayments active in the same Period add up (AC-11)', () => {
    const extras = [...goldenExtraPayments('G8'), ...goldenExtraPayments('G9')];
    expect(extraPaymentsDue(12, extras)).toBe(1_020_000);
  });

  it('applies a recurring ExtraPayment with untilPeriod = fromPeriod exactly once (EC-15)', () => {
    const extras = [
      ExtraPaymentSchema.parse({ kind: 'recurring', amount: 500, fromPeriod: 7, untilPeriod: 7 }),
    ];
    expect([6, 7, 8].map((p) => extraPaymentsDue(p, extras))).toEqual([0, 500, 0]);
  });
});
