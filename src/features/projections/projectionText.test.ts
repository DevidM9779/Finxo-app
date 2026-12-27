import { describe, expect, it } from 'vitest';

import { projectionGoldenCases } from '@/engine/__fixtures__/projections';
import { cents } from '@/engine/money';
import {
  allDebtsPaidText,
  assumptionSpareCashText,
  horizonText,
  payoffText,
  spareCashText,
} from '@/features/projections/projectionText';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import type { Projection } from '@/schemas/projection';
import { runProjection } from '@/workers/runProjection';
import { growthDatasets } from '@/engine/__fixtures__/growth';
import { projectBaseline } from '@/engine/scenario/projectBaseline';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { HistoricalReturnsSchema } from '@/schemas/returns';

function golden(id: 'P2' | 'P5'): { profile: FinancialProfile; projection: Projection } {
  const found = projectionGoldenCases.find((c) => c.id === id);
  if (!found || found.dataset === 'bundled') {
    throw new Error(`No synthetic golden case ${id}`);
  }
  const profile = FinancialProfileSchema.parse(found.profile);
  const { horizonPeriods, seed } = found;
  return {
    profile,
    projection: projectBaseline(
      { profile, horizonPeriods, seed },
      taxYear2026,
      HistoricalReturnsSchema.parse(growthDatasets[found.dataset]),
    ),
  };
}

function p1(): { profile: FinancialProfile; projection: Projection } {
  const result = runProjection({ profile: sampleProfile, horizonPeriods: 325, seed: 1 });
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return { profile: sampleProfile, projection: result.projection };
}

const UNCOVERED =
  'What is missing after that counts as money owed and lowers your net worth. Real borrowing would also cost interest.';

describe('spareCashText (AC-24)', () => {
  it('names the amount and where it goes when SpareCash is above 0', () => {
    const { profile, projection } = p1();
    expect(spareCashText(profile, projection)).toEqual([
      "This assumes the $3,234.03 a month you haven't assigned is saved in Cash savings (simulated). If you spend it, add it as an expense.",
    ]);
    const second = golden('P2');
    expect(spareCashText(second.profile, second.projection)).toEqual([
      "This assumes the $2,698.67 a month you haven't assigned is saved in Cash savings (simulated). If you spend it, add it as an expense.",
    ]);
  });

  it('gives both Shortfall lines for P5, with the month of the median', () => {
    const { profile, projection } = golden('P5');
    expect(spareCashText(profile, projection)).toEqual([
      'An estimated $299.93 a month more goes out than comes in. This projection takes it from Brokerage.',
      `In this simulation, Brokerage is empty by September 2027. ${UNCOVERED}`,
    ]);
  });

  it('says "could be empty by" when only weaker markets run out', () => {
    const { profile, projection } = golden('P5');
    const nominal = projection.rows.nominal.map((row) => ({
      ...row,
      uncoveredShortfall: { ...row.uncoveredShortfall, p50: cents(0) },
    }));
    const weaker = { ...projection, rows: { ...projection.rows, nominal } };
    expect(spareCashText(profile, weaker)[1]).toBe(
      `In weaker markets, Brokerage could be empty by August 2027. ${UNCOVERED}`,
    );
  });

  it('says nothing more when the Account never runs out', () => {
    const { profile, projection } = golden('P5');
    const nominal = projection.rows.nominal.map((row) => ({
      ...row,
      uncoveredShortfall: { p10: cents(0), p50: cents(0), p90: cents(0) },
    }));
    expect(
      spareCashText(profile, { ...projection, rows: { ...projection.rows, nominal } }),
    ).toHaveLength(1);
  });

  it('says nothing at exactly 0 (EC-8)', () => {
    const { profile, projection } = p1();
    expect(spareCashText(profile, { ...projection, firstSpareCash: cents(0) })).toEqual([]);
  });
});

describe('payoffText (AC-20)', () => {
  const debt = (periodsToPayoff: number | null) => ({
    debtId: testId(1),
    periodsToPayoff,
    totalInterest: { todaysDollars: cents(16_949_776), nominal: cents(23_167_704) },
  });
  const span = { startMonth: '2026-12', horizonPeriods: 325, targetAge: 67 };

  it('gives the month and the interest, in the chosen view', () => {
    expect(payoffText(debt(325), 'todaysDollars', span)).toEqual([
      'Paid off in December 2053 · Estimated interest until then: $169,498',
    ]);
    expect(payoffText(debt(2), 'nominal', span)).toEqual([
      'Paid off in January 2027 · Estimated interest until then: $231,677',
    ]);
  });

  it('says when the payoff is after the Horizon', () => {
    expect(payoffText(debt(360), 'todaysDollars', span)).toEqual([
      'Paid off in November 2056 · Estimated interest until then: $169,498',
      'That is after the year you turn 67.',
    ]);
  });

  it('gives no interest for a Debt that is already paid off (EC-4)', () => {
    expect(payoffText(debt(0), 'todaysDollars', span)).toEqual(['Paid off']);
  });

  it('says that a Debt is not paid off within 50 years (EC-5)', () => {
    expect(payoffText(debt(null), 'todaysDollars', span)).toEqual([
      'Not paid off within 50 years · Estimated interest in those 50 years: $169,498',
    ]);
  });
});

describe('allDebtsPaidText (AC-20)', () => {
  const debts = (...periods: (number | null)[]) =>
    periods.map((periodsToPayoff) => ({
      debtId: testId(1),
      periodsToPayoff,
      totalInterest: { todaysDollars: cents(0), nominal: cents(0) },
    }));

  it('names the latest month', () => {
    expect(allDebtsPaidText(debts(360, 234, 0), '2026-12')).toBe(
      'All debts paid off in November 2056',
    );
  });

  it.each([
    ['one is never paid off', debts(12, null)],
    ['all are already paid off', debts(0, 0)],
    ['there are none', debts()],
  ])('gives no month when %s (EC-4, EC-5)', (_label, list) => {
    expect(allDebtsPaidText(list, '2026-12')).toBeNull();
  });
});

describe('horizonText', () => {
  it('names the year and the age', () => {
    expect(horizonText('2026-12', 325, 1986, 67)).toEqual({
      heading: 'By the end of 2053, the year you turn 67',
      assumption: 'Until the end of 2053, the year you turn 67',
    });
  });

  it('says that a capped Horizon ends after 50 years (EC-2)', () => {
    expect(horizonText('2026-12', 600, 2009, 67)).toEqual({
      heading: 'By November 2076. Finxo projects at most 50 years.',
      assumption: 'Until November 2076. Finxo projects at most 50 years.',
    });
  });
});

describe('assumptionSpareCashText', () => {
  it('names where SpareCash goes', () => {
    expect(assumptionSpareCashText('Savings')).toBe(
      'Spare cash, and payments freed up when a debt is paid off, go to Savings',
    );
  });
});

describe('copy (AC-18)', () => {
  it('never says "will" or "guaranteed"', () => {
    const first = p1();
    const fifth = golden('P5');
    const sentences = [
      ...spareCashText(first.profile, first.projection),
      ...spareCashText(fifth.profile, fifth.projection),
      ...[0, 12, 600, null].flatMap((periods) =>
        payoffText(
          {
            debtId: testId(1),
            periodsToPayoff: periods,
            totalInterest: { todaysDollars: cents(1), nominal: cents(1) },
          },
          'nominal',
          { startMonth: '2026-12', horizonPeriods: 325, targetAge: 67 },
        ),
      ),
      allDebtsPaidText(first.projection.debts, '2026-12') ?? '',
      ...Object.values(horizonText('2026-12', 600, 2009, 67)),
      assumptionSpareCashText('Savings'),
    ];
    for (const sentence of sentences) {
      expect(sentence).not.toMatch(/\bwill\b|guaranteed/i);
    }
  });
});
