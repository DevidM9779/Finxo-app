import { z } from 'zod';

import { GrowthAssumptionsSchema } from '@/schemas/growth';
import { ItemIdSchema } from '@/schemas/item';
import { StartMonthSchema } from '@/schemas/period';
import {
  AssetSchema,
  ExpenseSchema,
  OtherIncomeSchema,
  preTaxKind,
  ProfileAccountSchema,
  ProfileDebtSchema,
  ProfileEarnerSchema,
} from '@/schemas/profileItems';
import { changeTargetId, ScenarioSchema } from '@/schemas/scenario';
import { FilingStatusSchema, StateTaxRateBpsSchema, TaxOverridesSchema } from '@/schemas/tax';

/**
 * The FinancialProfile: everything the user enters, stored as one document (spec 004, ADR 0020).
 * Nodes and Flows are derived from it, never stored.
 */

/** The most items each list can hold. Imported backups are untrusted, so every list has a cap. */
export const LIST_CAPS = {
  earners: 2,
  otherIncomes: 20,
  expenses: 100,
  debts: 20,
  accounts: 20,
  assets: 20,
  scenarios: 1,
} as const;

/**
 * The visible, editable inputs behind every estimate. Everything has a default except
 * ContributionGrowth, where missing means "equal to inflation". The tax year isn't stored: it comes
 * from the engine's tax table (ADR 0017).
 */
export const AssumptionsSchema = GrowthAssumptionsSchema.extend({
  filingStatus: FilingStatusSchema.default('single'),
  stateTaxRateBps: StateTaxRateBpsSchema.default(0),
  taxOverrides: TaxOverridesSchema.default({}),
  targetAge: z
    .int({ error: 'Target age must be a whole number.' })
    .min(18, { error: 'Target age must be at least 18.' })
    .max(100, { error: 'Target age can be at most 100.' })
    .default(67),
  /** The Account that SpareCash goes to. Missing means automatic (ADR 0023). */
  spareCashAccountId: ItemIdSchema.optional(),
});
export type Assumptions = z.infer<typeof AssumptionsSchema>;

/** Every field on its own. `FinancialProfileSchema` adds the rules that span several items. */
const ProfileFieldsSchema = z.object({
  startMonth: StartMonthSchema,
  /** Missing until the user enters it: there is no honest default. */
  birthYear: z
    .int({ error: 'Birth year must be a whole number.' })
    .min(1900, { error: 'Birth year must be 1900 or later.' })
    .max(2100, { error: 'Birth year must be 2100 or earlier.' })
    .optional(),
  earners: z
    .array(ProfileEarnerSchema)
    .min(1, { error: 'At least one earner is needed.' })
    .max(LIST_CAPS.earners, { error: `At most ${String(LIST_CAPS.earners)} earners are allowed.` }),
  otherIncomes: z.array(OtherIncomeSchema).max(LIST_CAPS.otherIncomes, {
    error: `At most ${String(LIST_CAPS.otherIncomes)} other incomes are allowed.`,
  }),
  expenses: z.array(ExpenseSchema).max(LIST_CAPS.expenses, {
    error: `At most ${String(LIST_CAPS.expenses)} expenses are allowed.`,
  }),
  debts: z
    .array(ProfileDebtSchema)
    .max(LIST_CAPS.debts, { error: `At most ${String(LIST_CAPS.debts)} debts are allowed.` }),
  accounts: z.array(ProfileAccountSchema).max(LIST_CAPS.accounts, {
    error: `At most ${String(LIST_CAPS.accounts)} accounts are allowed.`,
  }),
  assets: z
    .array(AssetSchema)
    .max(LIST_CAPS.assets, { error: `At most ${String(LIST_CAPS.assets)} assets are allowed.` }),
  assumptions: AssumptionsSchema,
  scenarios: z.array(ScenarioSchema).max(LIST_CAPS.scenarios, {
    error: `At most ${String(LIST_CAPS.scenarios)} scenario is allowed.`,
  }),
});

/** Something wrong with a profile as a whole: what, and which item. */
interface ProfileProblem {
  message: string;
  path: (string | number)[];
}

type ProfileFields = z.infer<typeof ProfileFieldsSchema>;

/** Every id must be unique within the profile, so that a link can only mean one item. */
function findRepeatedIds(profile: ProfileFields): ProfileProblem[] {
  const lists = [
    'earners',
    'otherIncomes',
    'expenses',
    'debts',
    'accounts',
    'assets',
    'scenarios',
  ] as const;
  const ids = [
    ...lists.flatMap((list) =>
      profile[list].map(({ id }, index) => ({ id, path: [list, index, 'id'] })),
    ),
    ...profile.scenarios.flatMap(({ changes }, scenario) =>
      changes.map(({ id }, index) => ({
        id,
        path: ['scenarios', scenario, 'changes', index, 'id'],
      })),
    ),
  ];
  const seen = new Set<string>();
  return ids.flatMap(({ id, path }) => {
    const repeated = seen.has(id);
    seen.add(id);
    return repeated ? [{ message: 'Two items have the same id.', path }] : [];
  });
}

/** Every link must point to an existing item of the right kind (AC-6). */
function findBrokenLinks(profile: ProfileFields): ProfileProblem[] {
  const idsOf = (items: readonly { id: string }[]) => new Set(items.map(({ id }) => id));
  const earnerIds = idsOf(profile.earners);
  const debtIds = idsOf(profile.debts);
  const targets = {
    'extra-payment': { field: 'debtId', ids: debtIds },
    'expense-amount': { field: 'expenseId', ids: idsOf(profile.expenses) },
    'contribution-amount': { field: 'accountId', ids: idsOf(profile.accounts) },
  };

  const problems: ProfileProblem[] = [];
  profile.accounts.forEach(({ earnerId }, index) => {
    if (earnerId !== undefined && !earnerIds.has(earnerId)) {
      problems.push({
        message: 'This account is linked to an earner who does not exist.',
        path: ['accounts', index, 'earnerId'],
      });
    }
  });

  // Its AccountType isn't checked: a type that can't receive SpareCash means the default (EC-10).
  const { spareCashAccountId } = profile.assumptions;
  if (spareCashAccountId !== undefined && !idsOf(profile.accounts).has(spareCashAccountId)) {
    problems.push({
      message: 'Spare cash goes to an account that does not exist.',
      path: ['assumptions', 'spareCashAccountId'],
    });
  }

  const financedDebtIds = new Set<string>();
  profile.assets.forEach(({ debtId }, index) => {
    if (debtId === undefined) {
      return;
    }
    const path = ['assets', index, 'debtId'];
    if (!debtIds.has(debtId)) {
      problems.push({ message: 'This asset is linked to a debt that does not exist.', path });
    } else if (financedDebtIds.has(debtId)) {
      // Equity would subtract the same Debt twice (EC-9).
      problems.push({ message: 'Another asset is already linked to this debt.', path });
    }
    financedDebtIds.add(debtId);
  });

  profile.scenarios.forEach(({ changes }, scenario) => {
    changes.forEach((change, index) => {
      const { field, ids } = targets[change.kind];
      if (!ids.has(changeTargetId(change))) {
        problems.push({
          message: 'This change applies to something that does not exist.',
          path: ['scenarios', scenario, 'changes', index, field],
        });
      }
    });
  });
  return problems;
}

/**
 * The Earners whose PreTaxDeductions, derived from the Accounts, are more than their gross pay, with
 * that sum (AC-8), as in the tax engine's `EarnerSchema`. The one place this rule lives: the schema
 * and the Scenario check of the engine both use it. The sum is a plain number: `addCents` throws
 * outside the safe range, and validating a profile must never throw (EC-2).
 */
export function excessDeductions({
  earners,
  accounts,
}: Pick<ProfileFields, 'earners' | 'accounts'>): {
  earnerId: string;
  index: number;
  deductions: number;
}[] {
  return earners.flatMap(({ id, grossMonthlyIncome, benefitPremiums }, index) => {
    const deductions = accounts
      .filter((account) => account.earnerId === id && preTaxKind(account) !== null)
      .reduce<number>((sum, { monthlyContribution }) => sum + monthlyContribution, benefitPremiums);
    return deductions > grossMonthlyIncome ? [{ earnerId: id, index, deductions }] : [];
  });
}

function findExcessDeductions(profile: ProfileFields): ProfileProblem[] {
  return excessDeductions(profile).map(({ index }) => ({
    message: 'Pre-tax deductions cannot be more than gross pay.',
    path: ['earners', index],
  }));
}

/** Rules about the people in the household (EC-5, EC-6). */
function findPeopleProblems(profile: ProfileFields): ProfileProblem[] {
  const { startMonth, birthYear, earners, assumptions } = profile;
  const problems: ProfileProblem[] = [];
  if (earners.length > 1 && assumptions.filingStatus !== 'married-filing-jointly') {
    problems.push({
      message: 'Only married-filing-jointly can have two earners.',
      path: ['earners'],
    });
  }
  if (birthYear !== undefined && birthYear > Number(startMonth.slice(0, 4))) {
    problems.push({
      message: 'Birth year cannot be after the start month.',
      path: ['birthYear'],
    });
  }
  return problems;
}

/** The user's financial situation in the Start month, and their Scenarios. */
export const FinancialProfileSchema = ProfileFieldsSchema.superRefine((profile, ctx) => {
  const problems = [
    ...findRepeatedIds(profile),
    ...findBrokenLinks(profile),
    ...findExcessDeductions(profile),
    ...findPeopleProblems(profile),
  ];
  for (const { message, path } of problems) {
    ctx.addIssue({ code: 'custom', message, path });
  }
});
export type FinancialProfile = z.infer<typeof FinancialProfileSchema>;
