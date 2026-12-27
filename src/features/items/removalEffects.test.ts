import { describe, expect, it } from 'vitest';

import { removalEffects } from '@/features/items/removalEffects';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

const samId = testId(50);
const STATUS_LINE =
  'Your filing status stays Married filing jointly. You can change it in the tax settings.';

/** `sampleProfile` with Sam, who has no Accounts of their own. */
const couple: FinancialProfile = FinancialProfileSchema.parse({
  ...sampleProfile,
  earners: [
    ...sampleProfile.earners,
    { id: samId, name: 'Sam', grossMonthlyIncome: 300_000, benefitPremiums: 0 },
  ],
  assumptions: { ...sampleProfile.assumptions, filingStatus: 'married-filing-jointly' },
});

describe('removalEffects (AC-16)', () => {
  it('names the Asset that loses its link, and the Change that goes too', () => {
    expect(removalEffects(sampleProfile, 'debts', sampleIds.homeLoan)).toEqual([
      'Home stays, without a linked debt.',
      '1 change in your scenario is removed too.',
    ]);
  });

  it('counts several Changes', () => {
    const changes = sampleProfile.scenarios.flatMap((scenario) => scenario.changes);
    const expenseChange = changes.find(({ id }) => id === sampleIds.expenseChange);
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      scenarios: sampleProfile.scenarios.map((scenario) => ({
        ...scenario,
        changes: [...changes, { ...expenseChange, id: testId(90), fromPeriod: 20 }],
      })),
    });
    expect(removalEffects(profile, 'expenses', sampleIds.diningOut)).toEqual([
      '2 changes in your scenario are removed too.',
    ]);
  });

  it.each([
    ['expenses', sampleIds.diningOut],
    ['accounts', sampleIds.account401k],
  ] as const)('names the Change of one of the %s', (list, id) => {
    expect(removalEffects(sampleProfile, list, id)).toEqual([
      '1 change in your scenario is removed too.',
    ]);
  });

  it.each([
    ['otherIncomes', sampleIds.rentalIncome],
    ['expenses', sampleIds.groceries],
    ['debts', sampleIds.creditCard],
    ['accounts', sampleIds.rothIra],
    ['assets', sampleIds.home],
  ] as const)('has no line when nothing else changes (%s)', (list, id) => {
    expect(removalEffects(sampleProfile, list, id)).toEqual([]);
  });

  it('says that the FilingStatus stays when an Earner is removed (AC-17)', () => {
    expect(removalEffects(couple, 'earners', samId)).toEqual([STATUS_LINE]);
  });

  it('names the Changes of the Accounts that go with an Earner, not of those that move', () => {
    expect(removalEffects(couple, 'earners', sampleIds.you, 'remove')).toEqual([
      STATUS_LINE,
      '1 change in your scenario is removed too.',
    ]);
    expect(removalEffects(couple, 'earners', sampleIds.you, 'move')).toEqual([STATUS_LINE]);
  });
});

describe('removalEffects and the SpareCashAccount (spec 007, AC-27)', () => {
  const account = (n: number, type: 'savings' | 'brokerage', name: string) => ({
    id: testId(n),
    name,
    type,
    balance: 0,
    monthlyContribution: 0,
    allocation: { stocksBps: 0, bondsBps: 0, cashBps: 10_000 },
  });
  const profile = (spareCashAccountId?: string) =>
    FinancialProfileSchema.parse({
      ...sampleProfile,
      accounts: [
        account(60, 'savings', 'Emergency fund'),
        account(61, 'savings', 'Holiday fund'),
        account(62, 'brokerage', 'Brokerage'),
      ],
      assumptions: {
        ...sampleProfile.assumptions,
        ...(spareCashAccountId !== undefined && { spareCashAccountId }),
      },
      scenarios: [],
    });

  it('names the Account that SpareCash goes to next', () => {
    expect(removalEffects(profile(), 'accounts', testId(60))).toEqual([
      'Spare cash in your projection then goes to Holiday fund.',
    ]);
    expect(removalEffects(profile(testId(62)), 'accounts', testId(62))).toEqual([
      'Spare cash in your projection then goes to Emergency fund.',
    ]);
  });

  it('names the simulated pot when no savings Account is left', () => {
    const onlyOne = FinancialProfileSchema.parse({
      ...profile(),
      accounts: [account(62, 'brokerage', 'Brokerage')],
      assumptions: { ...sampleProfile.assumptions, spareCashAccountId: testId(62) },
    });
    expect(removalEffects(onlyOne, 'accounts', testId(62))).toEqual([
      'Spare cash in your projection then goes to Cash savings (simulated).',
    ]);
  });

  it('says nothing about other Accounts', () => {
    expect(removalEffects(profile(), 'accounts', testId(61))).toEqual([]);
    expect(removalEffects(profile(), 'accounts', testId(62))).toEqual([]);
    expect(removalEffects(profile(testId(62)), 'accounts', testId(60))).toEqual([]);
  });
});
