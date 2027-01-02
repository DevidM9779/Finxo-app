import { z } from 'zod';

import { centsToDollarString } from '@/engine/money';
import { choiceInput, fieldReader, optionalNameInput } from '@/features/items/inputs';
import { dollarInput, positiveDollarInput } from '@/lib/dollarInput';
import { ACCOUNT_TYPE_NAMES } from '@/lib/itemNames';
import { bpsToPercentString, parsePercent } from '@/lib/percent';
import { percentInput } from '@/lib/percentInput';
import {
  AccountTypeSchema,
  EmployerMatchTierSchema,
  type AccountType,
  type Allocation,
} from '@/schemas/account';
import { ProfileAccountSchema, type ProfileAccount } from '@/schemas/profileItems';
import { BasisPointsSchema } from '@/schemas/rates';

/**
 * The Account form. As in the Debt form, a field that doesn't apply to the chosen type keeps what
 * was typed, but is neither checked nor stored (EC-15).
 */
const AccountFieldsSchema = z.object({
  type: z.string(),
  name: z.string(),
  /** Of an HSA: `paycheck` (before tax) or `own` (from the user's own money). */
  hsaFunding: z.string(),
  /** The Earner whose paycheck funds it. Only asked when there are two. */
  earnerId: z.string(),
  balance: z.string(),
  monthlyContribution: z.string(),
  /** One of the `ALLOCATION_CHOICES`, or `percentages` with the three fields below. */
  allocation: z.string(),
  stocks: z.string(),
  bonds: z.string(),
  cash: z.string(),
  /** Of a 401(k): `none`, or `tiers` with the list below. */
  employerMatch: z.string(),
  tiers: z.array(z.object({ matchRate: z.string(), payShare: z.string() })),
});
export type AccountFormValues = z.infer<typeof AccountFieldsSchema>;

/** Plain descriptions of common mixes. They describe what the user has, and recommend nothing. */
export const ALLOCATION_CHOICES: readonly {
  value: string;
  label: string;
  allocation: Allocation;
}[] = [
  {
    value: 'all-stocks',
    label: 'All stocks',
    allocation: { stocksBps: 10_000, bondsBps: 0, cashBps: 0 },
  },
  {
    value: 'mostly-stocks',
    label: 'Mostly stocks',
    allocation: { stocksBps: 8_000, bondsBps: 2_000, cashBps: 0 },
  },
  {
    value: 'half',
    label: 'Half stocks, half bonds',
    allocation: { stocksBps: 5_000, bondsBps: 5_000, cashBps: 0 },
  },
  {
    value: 'all-cash',
    label: 'All cash',
    allocation: { stocksBps: 0, bondsBps: 0, cashBps: 10_000 },
  },
];
/** The allocation that a new savings Account starts with (AC-9). */
export const ALL_CASH = 'all-cash';
/** The choice "Enter percentages". */
export const PERCENTAGES = 'percentages';

export const isEmployerPlan = (type: string) => type === '401k' || type === 'roth-401k';

/** True when a paycheck funds the Account, so that it needs an Earner. */
export const isFundedFromPaycheck = ({
  type,
  hsaFunding,
}: Pick<AccountFormValues, 'type' | 'hsaFunding'>) =>
  isEmployerPlan(type) || (type === 'hsa' && hsaFunding === 'paycheck');

const FULL_SHARE_BPS = 10_000;
const shareInput = percentInput(
  BasisPointsSchema.max(FULL_SHARE_BPS),
  'Enter a percentage from 0 to 100, like 60.',
);
const matchRateInput = percentInput(
  EmployerMatchTierSchema.shape.matchRateBps,
  'Enter a percentage from 0.01 to 200, like 50.',
);
const payShareInput = percentInput(
  EmployerMatchTierSchema.shape.payShareBps,
  'Enter a percentage from 0.01 to 100, like 6.',
);
const HsaFundingSchema = z.enum(['paycheck', 'own']);

/** What the three percentages add up to so far. A field that can't be read counts as 0. */
export function allocationTotalBps({
  stocks,
  bonds,
  cash,
}: Pick<AccountFormValues, 'stocks' | 'bonds' | 'cash'>): number {
  return [stocks, bonds, cash].reduce((total, share) => total + (parsePercent(share) ?? 0), 0);
}

type Reader = ReturnType<typeof fieldReader>;

/** The chosen mix, or `undefined` after reporting what is wrong with it. */
function readAllocation(
  values: AccountFormValues,
  { read }: Reader,
  ctx: z.RefinementCtx,
): Allocation | undefined {
  if (values.allocation !== PERCENTAGES) {
    const choice = ALLOCATION_CHOICES.find(({ value }) => value === values.allocation);
    if (!choice) {
      ctx.addIssue({
        code: 'custom',
        message: 'Choose how it is invested now.',
        path: ['allocation'],
      });
    }
    return choice?.allocation;
  }
  const stocksBps = read('stocks', values.stocks, shareInput);
  const bondsBps = read('bonds', values.bonds, shareInput);
  const cashBps = read('cash', values.cash, shareInput);
  if (stocksBps === undefined || bondsBps === undefined || cashBps === undefined) {
    return undefined;
  }
  const total = stocksBps + bondsBps + cashBps;
  if (total !== FULL_SHARE_BPS) {
    ctx.addIssue({
      code: 'custom',
      message: `Allocation must add up to 100%. Yours adds up to ${bpsToPercentString(total)}%.`,
      path: ['allocation'],
    });
    return undefined;
  }
  return { stocksBps, bondsBps, cashBps };
}

/** Where the form shows a problem that `ProfileAccountSchema` finds. */
const FIELD_OF_PATH: Record<string, keyof AccountFormValues> = {
  name: 'name',
  balance: 'balance',
  monthlyContribution: 'monthlyContribution',
  'employerMatch.tiers': 'tiers',
};

/**
 * Turns the typed strings into a valid Account with the given id. `earnerIds` are the Earners of the
 * profile: the only one is filled in, and between two the user must choose (AC-10).
 *
 * `forScenario` is the form of "Add an account" (spec 008, AC-16): it asks for no balance, the
 * contribution must be above 0, and a savings Account is all cash, like the simulated pot.
 */
export const accountFormSchema = (
  id: string,
  earnerIds: readonly string[],
  { forScenario = false }: { forScenario?: boolean } = {},
) =>
  AccountFieldsSchema.transform((values, ctx): ProfileAccount => {
    const reader = fieldReader(ctx);
    const { read, hasProblems } = reader;
    const type = read('type', values.type, choiceInput(AccountTypeSchema));
    const name = read('name', values.name, optionalNameInput);
    if (type === 'hsa') {
      read('hsaFunding', values.hsaFunding, choiceInput(HsaFundingSchema));
    }
    const [firstEarnerId, ...otherEarnerIds] = earnerIds;
    const earnerId = !isFundedFromPaycheck(values)
      ? undefined
      : otherEarnerIds.length === 0
        ? firstEarnerId
        : read('earnerId', values.earnerId, choiceInput(z.enum(earnerIds)));
    const balance = forScenario ? 0 : read('balance', values.balance, dollarInput);
    const monthlyContribution = read(
      'monthlyContribution',
      values.monthlyContribution,
      forScenario ? positiveDollarInput : dollarInput,
    );
    const isFixedMix = forScenario && type === 'savings';
    const allocation = readAllocation(
      isFixedMix ? { ...values, allocation: ALL_CASH } : values,
      reader,
      ctx,
    );
    const tiers =
      isEmployerPlan(values.type) && values.employerMatch === 'tiers'
        ? values.tiers.map(({ matchRate, payShare }, index) => ({
            matchRateBps: read(`tiers.${String(index)}.matchRate`, matchRate, matchRateInput),
            payShareBps: read(`tiers.${String(index)}.payShare`, payShare, payShareInput),
          }))
        : null;
    if (hasProblems() || type === undefined || allocation === undefined) {
      return z.NEVER;
    }

    const parsed = ProfileAccountSchema.safeParse({
      id,
      name: name === '' ? ACCOUNT_TYPE_NAMES[type] : name,
      type,
      balance,
      monthlyContribution,
      allocation,
      ...(tiers && { employerMatch: { tiers } }),
      ...(earnerId !== undefined && { earnerId }),
    });
    if (!parsed.success) {
      for (const { path, message } of parsed.error.issues) {
        const field = FIELD_OF_PATH[path.join('.')] ?? 'type';
        ctx.addIssue({ code: 'custom', message, path: [field] });
      }
      return z.NEVER;
    }
    return parsed.data;
  });

const EMPTY_TIER = { matchRate: '', payShare: '' };

const isSameMix = (a: Allocation, b: Allocation) =>
  a.stocksBps === b.stocksBps && a.bondsBps === b.bondsBps && a.cashBps === b.cashBps;

/** The form values of a stored Account, or an empty form. */
export function accountFormValues(account?: ProfileAccount): AccountFormValues {
  if (!account) {
    return {
      type: '',
      name: '',
      hsaFunding: '',
      earnerId: '',
      balance: '',
      monthlyContribution: '',
      allocation: '',
      stocks: '',
      bonds: '',
      cash: '',
      employerMatch: 'none',
      tiers: [EMPTY_TIER],
    };
  }
  const { type, allocation, employerMatch, earnerId } = account;
  const choice = ALLOCATION_CHOICES.find((option) => isSameMix(option.allocation, allocation));
  return {
    type,
    name: account.name,
    hsaFunding: hsaFundingOf(type, earnerId),
    earnerId: earnerId ?? '',
    balance: centsToDollarString(account.balance),
    monthlyContribution: centsToDollarString(account.monthlyContribution),
    allocation: choice?.value ?? PERCENTAGES,
    stocks: bpsToPercentString(allocation.stocksBps),
    bonds: bpsToPercentString(allocation.bondsBps),
    cash: bpsToPercentString(allocation.cashBps),
    employerMatch: employerMatch ? 'tiers' : 'none',
    tiers: employerMatch?.tiers.map(({ matchRateBps, payShareBps }) => ({
      matchRate: bpsToPercentString(matchRateBps),
      payShare: bpsToPercentString(payShareBps),
    })) ?? [EMPTY_TIER],
  };
}

function hsaFundingOf(type: AccountType, earnerId: string | undefined): string {
  if (type !== 'hsa') {
    return '';
  }
  return earnerId === undefined ? 'own' : 'paycheck';
}
