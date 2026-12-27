import { describe, expect, it } from 'vitest';

import { ProjectionRowSchema } from '@/schemas/projection';

const band = (value: number) => ({ p10: value, p50: value, p90: value });

const row = {
  period: 0,
  netWorth: band(-5_000),
  accounts: band(0),
  uncoveredShortfall: band(0),
  assets: 0,
  debts: 5_000,
  cumulativeInterest: 0,
};

describe('ProjectionRowSchema (spec 007)', () => {
  it('accepts a negative Net worth (EC-7)', () => {
    expect(ProjectionRowSchema.parse(row)).toEqual(row);
  });

  it.each(['accounts', 'uncoveredShortfall'])('rejects a negative %s Band', (field) => {
    expect(ProjectionRowSchema.safeParse({ ...row, [field]: band(-1) }).success).toBe(false);
  });
});
