import { describe, expect, it } from 'vitest';

import { debtGoldenCases, scheduledPaymentBenchmarks } from '@/engine/__fixtures__/debts';
import { DebtScheduleRowSchema, DebtSimulationInputSchema } from '@/schemas/debt';

describe('debt golden fixture', () => {
  it('has unique IDs G1–G25', () => {
    const ids = debtGoldenCases.map((c) => c.id);
    expect(ids).toEqual(Array.from({ length: 25 }, (_, i) => `G${String(i + 1)}`));
  });

  it.each(debtGoldenCases.map((c) => [c.id, c] as const))(
    '%s: its input parses with DebtSimulationInputSchema',
    (_id, golden) => {
      expect(DebtSimulationInputSchema.safeParse(golden.input).success).toBe(true);
    },
  );

  it.each(debtGoldenCases.map((c) => [c.id, c] as const))(
    '%s: its totals are self-consistent',
    (_id, { input, expected }) => {
      for (const row of expected.rows) {
        expect(DebtScheduleRowSchema.safeParse(row).success).toBe(true);
        expect(row.period).toBeLessThan(expected.rowCount);
      }
      if (expected.periodsToPayoff !== null) {
        // A Debt paid off within the Horizon: everything owed was paid (AC-15).
        expect(expected.totalPaid).toBe(input.debt.balance + expected.totalInterest);
        expect(expected.periodsToPayoff).toBe(expected.rowCount);
      }
    },
  );

  it.each(scheduledPaymentBenchmarks)(
    'benchmark $balance at $aprBps bps over $termMonths months has positive integers',
    ({ balance, aprBps, termMonths, payment }) => {
      for (const value of [balance, termMonths, payment]) {
        expect(Number.isSafeInteger(value) && value > 0).toBe(true);
      }
      expect(Number.isSafeInteger(aprBps) && aprBps > 0).toBe(true);
    },
  );
});
