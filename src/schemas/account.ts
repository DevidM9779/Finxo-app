import { z } from 'zod';

import { NonNegativeCentsSchema } from '@/schemas/money';
import { BasisPointsSchema } from '@/schemas/rates';

/**
 * Schemas for Accounts (spec 003, ADR 0019).
 * Glossary terms: Account, AccountType, allocation, EmployerMatch.
 * Amounts are Cents, rates are bps.
 */

/** 100% in basis points. */
const FULL_SHARE_BPS = 10_000;

/** The kind of an Account. In v1 it is a label: growth math is the same for all of them. */
export const AccountTypeSchema = z.enum([
  '401k',
  'roth-401k',
  'ira',
  'roth-ira',
  'hsa',
  'brokerage',
  'savings',
]);
export type AccountType = z.infer<typeof AccountTypeSchema>;

/** How an Account is split across the three asset classes, in bps that sum to 10,000. */
export const AllocationSchema = z
  .object({
    stocksBps: BasisPointsSchema,
    bondsBps: BasisPointsSchema,
    cashBps: BasisPointsSchema,
  })
  .refine(({ stocksBps, bondsBps, cashBps }) => stocksBps + bondsBps + cashBps === FULL_SHARE_BPS, {
    error: 'Allocation must add up to 100%.',
  });
export type Allocation = z.infer<typeof AllocationSchema>;

/**
 * One tier of an EmployerMatch: the employer adds `matchRateBps` of the contributions that fall
 * within this tier's slice of pay. `payShareBps` is the slice's width, so tiers can't overlap.
 */
export const EmployerMatchTierSchema = z.object({
  matchRateBps: BasisPointsSchema.min(1, { error: 'Match rate must be more than 0%.' }).max(
    20_000,
    { error: 'Match rate can be at most 200%.' },
  ),
  payShareBps: BasisPointsSchema.min(1, { error: 'Share of pay must be more than 0%.' }).max(
    FULL_SHARE_BPS,
    { error: 'Share of pay can be at most 100%.' },
  ),
});
export type EmployerMatchTier = z.infer<typeof EmployerMatchTierSchema>;

/**
 * An EmployerMatch: 1 to 3 tiers, applied in order from the first cent of pay.
 * "100% of the first 3% of pay, then 50% of the next 2%" is
 * `[{ matchRateBps: 10_000, payShareBps: 300 }, { matchRateBps: 5_000, payShareBps: 200 }]`.
 */
export const EmployerMatchSchema = z
  .object({
    tiers: z
      .array(EmployerMatchTierSchema)
      .min(1, { error: 'An employer match needs at least one tier.' })
      .max(3, { error: 'An employer match can have at most 3 tiers.' }),
  })
  .refine(
    ({ tiers }) => tiers.reduce((sum, { payShareBps }) => sum + payShareBps, 0) <= FULL_SHARE_BPS,
    { error: "Match tiers can't cover more than 100% of pay.", path: ['tiers'] },
  );
export type EmployerMatch = z.infer<typeof EmployerMatchSchema>;

/** A savings or investment account. Only the two 401(k) types may have an `employerMatch`. */
export const AccountSchema = z
  .object({
    type: AccountTypeSchema,
    balance: NonNegativeCentsSchema,
    monthlyContribution: NonNegativeCentsSchema,
    allocation: AllocationSchema,
    employerMatch: EmployerMatchSchema.optional(),
  })
  .refine(
    ({ type, employerMatch }) =>
      employerMatch === undefined || type === '401k' || type === 'roth-401k',
    { error: 'Only 401(k) accounts can have an employer match.', path: ['employerMatch'] },
  );
export type Account = z.infer<typeof AccountSchema>;
