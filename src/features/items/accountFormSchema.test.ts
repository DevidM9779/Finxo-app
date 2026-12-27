import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  accountFormSchema,
  accountFormValues,
  allocationTotalBps,
  type AccountFormValues,
} from '@/features/items/accountFormSchema';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { ProfileAccountSchema } from '@/schemas/profileItems';

const id = testId(50);
const you = sampleIds.you;
const sam = testId(51);

/** The 401(k) of AC-8, as typed. */
const account401k: AccountFormValues = {
  ...accountFormValues(),
  type: '401k',
  balance: '0',
  monthlyContribution: '300',
  allocation: 'mostly-stocks',
  employerMatch: 'tiers',
  tiers: [{ matchRate: '50', payShare: '6' }],
};
const savings: AccountFormValues = {
  ...accountFormValues(),
  type: 'savings',
  balance: '1000',
  monthlyContribution: '50',
  allocation: 'all-cash',
};

const parse = (values: AccountFormValues, earnerIds = [you]) =>
  accountFormSchema(id, earnerIds).parse(values);

/** Every problem as "field: message", or `[]` when the values are accepted. */
const problems = (values: AccountFormValues, earnerIds = [you]) =>
  accountFormSchema(id, earnerIds)
    .safeParse(values)
    .error?.issues.map(({ path, message }) => `${path.join('.')}: ${message}`) ?? [];

describe('Account → form → Account (AC-6)', () => {
  it('gives back every Account unchanged', () => {
    fc.assert(
      fc.property(profileArbitrary(), ({ accounts, earners }) => {
        const earnerIds = earners.map((earner) => earner.id);
        // Parsed, like every stored Account: fast-check's own objects have no prototype.
        for (const account of accounts.map((item) => ProfileAccountSchema.parse(item))) {
          const schema = accountFormSchema(account.id, earnerIds);
          expect(schema.parse(accountFormValues(account))).toStrictEqual(account);
        }
      }),
    );
  });
});

describe('a new Account', () => {
  it('has nothing selected, and says what is missing (AC-4, AC-9)', () => {
    const values = accountFormValues();
    expect(values).toMatchObject({ type: '', hsaFunding: '', earnerId: '', allocation: '' });
    const missing = [
      'balance: Enter an amount (it can be 0).',
      'monthlyContribution: Enter an amount (it can be 0).',
      'allocation: Choose how it is invested now.',
    ];
    expect(problems(values)).toEqual(['type: Choose one.', ...missing]);
    expect(problems({ ...values, type: 'hsa' })).toEqual(['hsaFunding: Choose one.', ...missing]);
  });

  it('stores the 401(k) of AC-8', () => {
    expect(parse(account401k)).toStrictEqual({
      id,
      name: '401(k)',
      type: '401k',
      balance: 0,
      monthlyContribution: 30_000,
      allocation: { stocksBps: 8_000, bondsBps: 2_000, cashBps: 0 },
      employerMatch: { tiers: [{ matchRateBps: 5_000, payShareBps: 600 }] },
      earnerId: you,
    });
  });

  it.each([
    ['401k', '401(k)'],
    ['roth-401k', 'Roth 401(k)'],
    ['ira', 'Traditional IRA'],
    ['roth-ira', 'Roth IRA'],
    ['hsa', 'HSA'],
    ['brokerage', 'Brokerage'],
    ['savings', 'Savings'],
  ])('an empty name of a %s is stored as "%s" (AC-7)', (type, name) => {
    const values = { ...savings, type, hsaFunding: 'own' };
    expect(parse(values).name).toBe(name);
    expect(parse({ ...values, name: ' Rainy day ' }).name).toBe('Rainy day');
  });
});

describe('the allocation (AC-9, EC-6)', () => {
  it.each([
    ['all-stocks', [10_000, 0, 0]],
    ['mostly-stocks', [8_000, 2_000, 0]],
    ['half', [5_000, 5_000, 0]],
    ['all-cash', [0, 0, 10_000]],
  ])('%s is %j', (allocation, [stocksBps, bondsBps, cashBps]) => {
    expect(parse({ ...savings, allocation }).allocation).toEqual({ stocksBps, bondsBps, cashBps });
  });

  const stored = (stocksBps: number, bondsBps: number, cashBps: number) =>
    accountFormValues(
      ProfileAccountSchema.parse({
        ...sampleProfile.accounts[2],
        allocation: { stocksBps, bondsBps, cashBps },
      }),
    );

  it('shows a stored mix as its choice, or as percentages', () => {
    expect(stored(8_000, 2_000, 0)).toMatchObject({ allocation: 'mostly-stocks' });
    expect(stored(7_000, 2_000, 1_000)).toMatchObject({
      allocation: 'percentages',
      stocks: '70',
      bonds: '20',
      cash: '10',
    });
  });

  const percentages = { ...savings, allocation: 'percentages', stocks: '60', bonds: '30' };

  it('accepts percentages that add up to 100%', () => {
    expect(parse({ ...percentages, cash: '10' }).allocation).toEqual({
      stocksBps: 6_000,
      bondsBps: 3_000,
      cashBps: 1_000,
    });
  });

  it('refuses percentages that add up to something else, and says to what', () => {
    expect(problems({ ...percentages, cash: '0' })).toEqual([
      'allocation: Allocation must add up to 100%. Yours adds up to 90%.',
    ]);
    expect(problems({ ...percentages, cash: '10.25' })).toEqual([
      'allocation: Allocation must add up to 100%. Yours adds up to 100.25%.',
    ]);
  });

  it.each(['', '-1', '101', '5.125', 'abc'])('refuses "%s" as a percentage', (cash) => {
    expect(problems({ ...percentages, cash })).toEqual([
      'cash: Enter a percentage from 0 to 100, like 60.',
    ]);
  });

  it('adds up what is typed so far', () => {
    expect(allocationTotalBps({ stocks: '60', bonds: '', cash: '' })).toBe(6_000);
    expect(allocationTotalBps({ stocks: '60', bonds: '30', cash: '10.5' })).toBe(10_050);
    expect(allocationTotalBps({ stocks: 'abc', bonds: '30', cash: '' })).toBe(3_000);
  });
});

describe('who funds it (AC-10)', () => {
  it('fills in the only Earner', () => {
    expect(parse(account401k).earnerId).toBe(you);
    expect(parse({ ...savings, type: 'hsa', hsaFunding: 'paycheck' }).earnerId).toBe(you);
  });

  it('needs a choice between two Earners', () => {
    const both = [you, sam];
    for (const values of [account401k, { ...savings, type: 'hsa', hsaFunding: 'paycheck' }]) {
      expect(problems(values, both)).toEqual(['earnerId: Choose one.']);
      expect(problems({ ...values, earnerId: testId(52) }, both)).toEqual([
        'earnerId: Choose one.',
      ]);
      expect(parse({ ...values, earnerId: sam }, both).earnerId).toBe(sam);
    }
  });

  it("stores no Earner for an HSA paid from the user's own money, or for other types", () => {
    const own = { ...savings, type: 'hsa', hsaFunding: 'own', earnerId: you };
    expect(parse(own)).not.toHaveProperty('earnerId');
    expect(parse({ ...savings, earnerId: you }, [you, sam])).not.toHaveProperty('earnerId');
  });
});

describe('the EmployerMatch (EC-7)', () => {
  const withTiers = (...tiers: [matchRate: string, payShare: string][]) => ({
    ...account401k,
    tiers: tiers.map(([matchRate, payShare]) => ({ matchRate, payShare })),
  });

  it('stores up to three tiers', () => {
    expect(
      parse(withTiers(['100', '3'], ['50', '2'], ['0.01', '95'])).employerMatch?.tiers,
    ).toEqual([
      { matchRateBps: 10_000, payShareBps: 300 },
      { matchRateBps: 5_000, payShareBps: 200 },
      { matchRateBps: 1, payShareBps: 9_500 },
    ]);
  });

  it.each(['', '0', '200.01', 'abc'])('refuses a match rate of "%s"', (matchRate) => {
    expect(problems(withTiers(['50', '6'], [matchRate, '2']))).toEqual([
      'tiers.1.matchRate: Enter a percentage from 0.01 to 200, like 50.',
    ]);
  });

  it.each(['', '0', '100.01', 'abc'])('refuses a share of pay of "%s"', (payShare) => {
    expect(problems(withTiers(['200', payShare]))).toEqual([
      'tiers.0.payShare: Enter a percentage from 0.01 to 100, like 6.',
    ]);
  });

  it('refuses shares that add up to more than 100% of pay', () => {
    expect(problems(withTiers(['50', '60'], ['50', '40']))).toEqual([]);
    expect(problems(withTiers(['50', '60'], ['50', '40.01']))).toEqual([
      "tiers: Match tiers can't cover more than 100% of pay.",
    ]);
  });

  it('stores no rule for "No match"', () => {
    expect(parse({ ...account401k, employerMatch: 'none' })).not.toHaveProperty('employerMatch');
  });
});

describe('changing the type (EC-15)', () => {
  it('drops the EmployerMatch and the Earner of a 401(k) that becomes an IRA', () => {
    const [stored] = sampleProfile.accounts;
    expect(parse({ ...accountFormValues(stored), type: 'ira' })).toStrictEqual({
      id,
      name: '401(k)',
      type: 'ira',
      balance: 2_500_000,
      monthlyContribution: 50_000,
      allocation: { stocksBps: 8_000, bondsBps: 2_000, cashBps: 0 },
    });
  });

  it('ignores what was typed into fields that no longer apply', () => {
    const tiers = [{ matchRate: 'abc', payShare: '' }];
    expect(problems({ ...account401k, type: 'brokerage', tiers })).toEqual([]);
    expect(problems({ ...savings, stocks: 'abc' })).toEqual([]);
  });
});
