import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { projectionHorizon } from '@/engine/scenario/projectionHorizon';
import { isSpareCashType } from '@/engine/scenario/spareCashAccount';
import {
  applyAssumptions,
  assumptionsFormSchema,
  assumptionsFormValues,
  birthYearFormSchema,
  type AssumptionsFormValues,
} from '@/features/projections/assumptionsFormSchema';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

const schemaFor = ({ startMonth, accounts }: FinancialProfile) =>
  assumptionsFormSchema(
    startMonth,
    accounts.map(({ id }) => id),
  );

const values = assumptionsFormValues(sampleProfile);
const parse = (changes: Partial<AssumptionsFormValues>) =>
  schemaFor(sampleProfile).safeParse({ ...values, ...changes });

/** The messages of each field that was refused. */
const problems = (changes: Partial<AssumptionsFormValues>) =>
  (parse(changes).error?.issues ?? []).map(({ path, message }) => [path.join('.'), message]);

describe('assumptionsFormSchema: round trip', () => {
  const withTargetAhead = profileArbitrary().filter(
    ({ startMonth, birthYear, assumptions }) =>
      birthYear !== undefined &&
      projectionHorizon(startMonth, birthYear, assumptions.targetAge) !== null,
  );

  it('keeps the Assumptions and the birth year of every profile', () => {
    fc.assert(
      fc.property(withTargetAhead, (profile) => {
        const result = schemaFor(profile).parse(assumptionsFormValues(profile));
        const { targetAge, inflationBps, contributionGrowthBps, spareCashAccountId } =
          profile.assumptions;
        const chosen = profile.accounts.find(({ id }) => id === spareCashAccountId);
        expect(result).toEqual({
          birthYear: profile.birthYear,
          targetAge,
          inflationBps,
          contributionGrowthBps,
          // A choice of a type that can't receive SpareCash shows as "Automatic" (EC-10).
          spareCashAccountId:
            chosen && isSpareCashType(chosen.type) ? spareCashAccountId : undefined,
        });
      }),
    );
  });

  it('writes nothing for a field that did not change', () => {
    fc.assert(
      fc.property(withTargetAhead, (profile) => {
        const result = schemaFor(profile).parse(assumptionsFormValues(profile));
        expect(applyAssumptions(profile, result, {})).toEqual(profile);
      }),
    );
  });
});

describe('assumptionsFormSchema: values and messages', () => {
  const percentage = 'Enter a percentage from 0 to 20, like 3.';

  it.each(['0', '20', '2.55', ' 3 % '])('accepts inflation "%s" (EC-16)', (inflation) => {
    expect(problems({ inflation })).toEqual([]);
  });

  it.each(['', '-1', '20.01', '2.555', 'abc'])('refuses inflation "%s" (EC-16)', (rate) => {
    expect(problems({ inflation: rate })).toEqual([['inflation', percentage]]);
    expect(problems({ growthKind: 'own', growthRate: rate })).toEqual([['growthRate', percentage]]);
  });

  it.each(['', '86', '1899', 'abc', '2027', '1986.5'])(
    'refuses the birth year "%s" (EC-17)',
    (birthYear) => {
      expect(problems({ birthYear })).toEqual([
        ['birthYear', 'Enter a year from 1900 to 2026, like 1986.'],
      ]);
    },
  );

  it.each(['', '17', '101', '66.5', 'abc'])('refuses the target age "%s" (EC-17)', (targetAge) => {
    expect(problems({ targetAge })).toEqual([['targetAge', 'Enter an age from 18 to 100.']]);
  });

  it('refuses an age that is already reached, next to the target age (EC-1)', () => {
    const message = "Choose an age you haven't reached yet.";
    expect(problems({ birthYear: '1958', targetAge: '67' })).toEqual([['targetAge', message]]);
    expect(problems({ birthYear: '1959', targetAge: '67' })).toEqual([]);
    const birthYear = birthYearFormSchema('2026-12').safeParse({
      birthYear: '1958',
      targetAge: '67',
    });
    expect(birthYear.error?.issues.map(({ path }) => path)).toEqual([['targetAge']]);
  });

  it('stores no field for "Same as inflation" and "Automatic"', () => {
    const result = parse({ growthKind: 'inflation', growthRate: '9', spareCash: 'automatic' });
    expect(result.data?.contributionGrowthBps).toBeUndefined();
    expect(result.data?.spareCashAccountId).toBeUndefined();
  });

  it('writes only the changed fields, and drops a field that no longer applies', () => {
    const stored = FinancialProfileSchema.parse({
      ...sampleProfile,
      assumptions: {
        ...sampleProfile.assumptions,
        contributionGrowthBps: 500,
        spareCashAccountId: sampleIds.rothIra,
      },
    });
    const result = schemaFor(stored).parse({
      ...values,
      growthKind: 'inflation',
      spareCash: 'automatic',
      inflation: '4',
    });
    const edited = applyAssumptions(stored, result, {
      inflation: true,
      growthKind: true,
      spareCash: true,
    });
    expect(edited).toEqual({
      ...sampleProfile,
      assumptions: { ...sampleProfile.assumptions, inflationBps: 400 },
    });
    expect(edited.assumptions).not.toHaveProperty('contributionGrowthBps');
    expect(edited.assumptions).not.toHaveProperty('spareCashAccountId');
  });
});
