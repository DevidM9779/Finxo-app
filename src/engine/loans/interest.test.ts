import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { debtGoldenCases } from '@/engine/__fixtures__/debts';
import { cents } from '@/engine/money';

import { periodInterest } from './interest';

/** Balances up to $10M (EC-11) and APRs over the whole schema range. */
const arbitraryBalance = fc.integer({ min: 0, max: 1_000_000_000 });
const arbitraryApr = fc.integer({ min: 0, max: 9_999 });

/** Independent reference: B × a / 120,000 rounded half away from zero, in BigInt. */
function referenceInterest(balance: number, aprBps: number): number {
  const numerator = BigInt(balance) * BigInt(aprBps);
  const quotient = numerator / 120_000n;
  return Number(2n * (numerator % 120_000n) >= 120_000n ? quotient + 1n : quotient);
}

function goldenRow(id: string, period: number) {
  const golden = debtGoldenCases.find((c) => c.id === id);
  const row = golden?.expected.rows.find((r) => r.period === period);
  if (!golden || !row) {
    throw new Error(`Missing golden row ${id} Period ${String(period)}`);
  }
  return { aprBps: golden.input.debt.aprBps, row };
}

describe('periodInterest', () => {
  it('equals the exact rounded B × aprBps / 120,000 (property)', () => {
    fc.assert(
      fc.property(arbitraryBalance, arbitraryApr, (balance, aprBps) => {
        const interest = periodInterest(cents(balance), aprBps);
        expect(interest).toBe(referenceInterest(balance, aprBps));
        expect(interest).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('never decreases when the balance or the APR goes up (property)', () => {
    fc.assert(
      fc.property(
        arbitraryBalance,
        arbitraryApr,
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 0, max: 9_999 }),
        (balance, aprBps, extraBalance, extraApr) => {
          const higherApr = Math.min(9_999, aprBps + extraApr);
          const base = periodInterest(cents(balance), aprBps);
          expect(periodInterest(cents(balance + extraBalance), aprBps)).toBeGreaterThanOrEqual(
            base,
          );
          expect(periodInterest(cents(balance), higherApr)).toBeGreaterThanOrEqual(base);
        },
      ),
    );
  });

  it('is 0 at 0 bps or for a zero balance (property)', () => {
    fc.assert(
      fc.property(arbitraryBalance, arbitraryApr, (balance, aprBps) => {
        expect(periodInterest(cents(balance), 0)).toBe(0);
        expect(periodInterest(cents(0), aprBps)).toBe(0);
      }),
    );
  });

  it.each([
    ['G1', 0, 100_000],
    ['G1', 1, 99_900],
    ['G2', 0, 10_417],
    ['G3', 0, 13_750],
    ['G14', 0, 2], // 150 × 1,200 / 120,000 = 1.5 → 2 (EC-4)
    ['G23', 0, 83_325_000], // $10M at 99.99% (EC-11)
  ])('golden %s Period %d: interest %d', (id, period, expected) => {
    const { aprBps, row } = goldenRow(id, period);
    expect(row.interest).toBe(expected);
    expect(periodInterest(cents(row.startBalance), aprBps)).toBe(expected);
  });
});
