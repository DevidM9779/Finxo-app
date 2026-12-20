import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { debtGoldenCases } from '@/engine/__fixtures__/debts';
import { cents } from '@/engine/money';

import { periodInterest } from './interest';
import { MINIMUM_PAYMENT_FLOOR, minimumPayment } from './minimumPayment';

describe('minimumPayment', () => {
  it('stays between the interest and balance + interest, with a $25 floor (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000_000 }),
        fc.integer({ min: 0, max: 9_999 }),
        (balance, aprBps) => {
          const interest = periodInterest(cents(balance), aprBps);
          const owed = balance + interest;
          const minimum = minimumPayment(cents(balance), interest);
          expect(minimum).toBeGreaterThanOrEqual(interest);
          expect(minimum).toBeLessThanOrEqual(owed);
          if (owed < MINIMUM_PAYMENT_FLOOR) {
            expect(minimum).toBe(owed); // EC-5
          } else {
            expect(minimum).toBeGreaterThanOrEqual(MINIMUM_PAYMENT_FLOOR);
          }
        },
      ),
    );
  });

  it('is interest + 1% of the balance when that is above the floor (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 250_000, max: 1_000_000_000 }).map((b) => b - (b % 100)),
        fc.integer({ min: 0, max: 9_999 }),
        (balance, aprBps) => {
          const interest = periodInterest(cents(balance), aprBps);
          expect(minimumPayment(cents(balance), interest)).toBe(interest + balance / 100);
        },
      ),
    );
  });

  it.each([
    ['G10', 0, 15_000], // 10,000 interest + 5,000 (1% of 500,000) (AC-7)
    ['G10', 1, 14_850], // 9,900 interest + 4,950
    ['G13', 0, 2_040], // balance + interest under the $25 floor (EC-5)
    ['G14', 0, 152], // ties 1.5 → 2 twice; capped at balance + interest (EC-4)
    ['G17', 0, 2_500], // 0 bps: max($25, 1% of 100,000) (EC-7)
  ])('golden %s Period %d: MinimumPayment %d', (id, period, expected) => {
    const row = debtGoldenCases
      .find((c) => c.id === id)
      ?.expected.rows.find((r) => r.period === period);
    if (!row) {
      throw new Error(`Missing golden row ${id} Period ${String(period)}`);
    }
    expect(row.payment).toBe(expected);
    expect(minimumPayment(cents(row.startBalance), cents(row.interest))).toBe(expected);
  });
});
