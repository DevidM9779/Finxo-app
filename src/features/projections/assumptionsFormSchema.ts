import { z } from 'zod';

import { projectionHorizon } from '@/engine/scenario/projectionHorizon';
import { isSpareCashType } from '@/engine/scenario/spareCashAccount';
import { fieldReader } from '@/features/items/inputs';
import { bpsToPercentString } from '@/lib/percent';
import { percentInput } from '@/lib/percentInput';
import {
  AssumptionsSchema,
  FinancialProfileSchema,
  type FinancialProfile,
} from '@/schemas/profile';

/**
 * The forms of the birth year and the Assumptions. Each turns the typed strings into checked values;
 * every range comes from the domain schemas.
 */

/** The choice "Automatic" of the SpareCashAccount. It stores no field. */
export const AUTOMATIC = 'automatic';

const percentageMessage = 'Enter a percentage from 0 to 20, like 3.';
const inflationInput = percentInput(AssumptionsSchema.shape.inflationBps, percentageMessage);
const growthInput = percentInput(
  AssumptionsSchema.shape.contributionGrowthBps.unwrap(),
  percentageMessage,
);

/** Digits that `schema` accepts, or `message`. */
function wholeNumberInput(pattern: RegExp, schema: z.ZodType<number | undefined>, message: string) {
  return z.string().transform((value, ctx) => {
    const text = value.trim();
    const number = pattern.test(text) ? schema.safeParse(Number(text)) : null;
    if (!number?.success || number.data === undefined) {
      ctx.addIssue({ code: 'custom', message });
      return z.NEVER;
    }
    return number.data;
  });
}

const targetAgeInput = wholeNumberInput(
  /^\d+$/,
  AssumptionsSchema.shape.targetAge,
  'Enter an age from 18 to 100.',
);

/** A birth year can't be after the Start month. */
function birthYearInput(startMonth: string) {
  const latest = Number(startMonth.slice(0, 4));
  return wholeNumberInput(
    /^\d{4}$/,
    FinancialProfileSchema.shape.birthYear.unwrap().max(latest),
    `Enter a year from 1900 to ${String(latest)}, like 1986.`,
  );
}

type Reader = ReturnType<typeof fieldReader>;

/** Both ages, or `undefined` after reporting what is wrong, also a target age already reached. */
function readAges(
  startMonth: string,
  values: { birthYear: string; targetAge: string },
  { read }: Reader,
  ctx: z.RefinementCtx,
) {
  const birthYear = read('birthYear', values.birthYear, birthYearInput(startMonth));
  const targetAge = read('targetAge', values.targetAge, targetAgeInput);
  if (birthYear === undefined || targetAge === undefined) {
    return undefined;
  }
  if (projectionHorizon(startMonth, birthYear, targetAge) === null) {
    ctx.addIssue({
      code: 'custom',
      message: "Choose an age you haven't reached yet.",
      path: ['targetAge'],
    });
    return undefined;
  }
  return { birthYear, targetAge };
}

const AgeFieldsSchema = z.object({ birthYear: z.string(), targetAge: z.string() });
export type BirthYearFormValues = z.infer<typeof AgeFieldsSchema>;

export const birthYearFormSchema = (startMonth: string) =>
  AgeFieldsSchema.transform(
    (values, ctx) => readAges(startMonth, values, fieldReader(ctx), ctx) ?? z.NEVER,
  );

const AssumptionsFieldsSchema = AgeFieldsSchema.extend({
  inflation: z.string(),
  /** `inflation` ("Same as inflation") or `own`, with `growthRate`. */
  growthKind: z.string(),
  growthRate: z.string(),
  /** `AUTOMATIC` or an Account's id. */
  spareCash: z.string(),
});
export type AssumptionsFormValues = z.infer<typeof AssumptionsFieldsSchema>;

export const assumptionsFormSchema = (startMonth: string, accountIds: readonly string[]) =>
  AssumptionsFieldsSchema.transform((values, ctx) => {
    const reader = fieldReader(ctx);
    const ages = readAges(startMonth, values, reader, ctx);
    const inflationBps = reader.read('inflation', values.inflation, inflationInput);
    const contributionGrowthBps =
      values.growthKind === 'own'
        ? reader.read('growthRate', values.growthRate, growthInput)
        : undefined;
    if (!ages || inflationBps === undefined || reader.hasProblems()) {
      return z.NEVER;
    }
    return {
      ...ages,
      inflationBps,
      contributionGrowthBps,
      // An Account that was removed in the meantime counts as "Automatic".
      spareCashAccountId: accountIds.includes(values.spareCash) ? values.spareCash : undefined,
    };
  });
export type AssumptionsFormResult = z.output<ReturnType<typeof assumptionsFormSchema>>;

export function assumptionsFormValues({
  birthYear,
  accounts,
  assumptions,
}: FinancialProfile): AssumptionsFormValues {
  const { targetAge, inflationBps, contributionGrowthBps, spareCashAccountId } = assumptions;
  const chosen = accounts.find(({ id }) => id === spareCashAccountId);
  return {
    birthYear: birthYear === undefined ? '' : String(birthYear),
    targetAge: String(targetAge),
    inflation: bpsToPercentString(inflationBps),
    growthKind: contributionGrowthBps === undefined ? 'inflation' : 'own',
    growthRate:
      contributionGrowthBps === undefined ? '' : bpsToPercentString(contributionGrowthBps),
    // A choice of another type doesn't apply (EC-10). It stays stored until the user changes it.
    spareCash: chosen && isSpareCashType(chosen.type) ? chosen.id : AUTOMATIC,
  };
}

/** `profile` with the fields the user changed. Everything else stays as it is stored now. */
export function applyAssumptions(
  profile: FinancialProfile,
  result: AssumptionsFormResult,
  changed: Partial<Record<keyof AssumptionsFormValues, boolean>>,
): FinancialProfile {
  const assumptions = { ...profile.assumptions };
  if (changed.targetAge) {
    assumptions.targetAge = result.targetAge;
  }
  if (changed.inflation) {
    assumptions.inflationBps = result.inflationBps;
  }
  if (changed.growthKind || changed.growthRate) {
    delete assumptions.contributionGrowthBps;
    if (result.contributionGrowthBps !== undefined) {
      assumptions.contributionGrowthBps = result.contributionGrowthBps;
    }
  }
  if (changed.spareCash) {
    delete assumptions.spareCashAccountId;
    if (result.spareCashAccountId !== undefined) {
      assumptions.spareCashAccountId = result.spareCashAccountId;
    }
  }
  return {
    ...profile,
    ...(changed.birthYear && { birthYear: result.birthYear }),
    assumptions,
  };
}
