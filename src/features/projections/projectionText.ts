import { cents } from '@/engine/money';
import { addMonths } from '@/engine/startMonth/addMonths';
import type { DollarView } from '@/features/projections/chartPoints';
import { formatCents, formatWholeDollars } from '@/lib/format';
import { SIMULATED_POT_NAME } from '@/lib/itemNames';
import { formatMonth } from '@/lib/startMonth';
import type { FinancialProfile } from '@/schemas/profile';
import type { Projection } from '@/schemas/projection';

/** The sentences of the Projection screen that depend on data (spec 007, "Copy"). */

/** Where an amount is more than the engine can add up. */
export const TOO_LARGE_TEXT = 'That amount is too large to estimate.';

/** The name of the SpareCashAccount that a Projection used. */
export function spareCashName(profile: FinancialProfile, { spareCashAccountId }: Projection) {
  return profile.accounts.find(({ id }) => id === spareCashAccountId)?.name ?? SIMULATED_POT_NAME;
}

/** The month from which the UncoveredShortfall of a percentile is above 0, if it ever is. */
function emptyBy(
  { rows }: Projection,
  percentile: 'p50' | 'p90',
  startMonth: string,
): string | null {
  const row = rows.nominal.find(({ uncoveredShortfall }) => uncoveredShortfall[percentile] > 0);
  return row ? formatMonth(addMonths(startMonth, row.period)) : null;
}

/** When the SpareCashAccount runs out, in a Projection where it does. */
export function emptyAccountText(profile: FinancialProfile, projection: Projection): string | null {
  const account = spareCashName(profile, projection);
  const median = emptyBy(projection, 'p50', profile.startMonth);
  const weaker = emptyBy(projection, 'p90', profile.startMonth);
  const empty = median
    ? `In this simulation, ${account} is empty by ${median}.`
    : weaker && `In weaker markets, ${account} could be empty by ${weaker}.`;
  return (
    empty &&
    `${empty} What is missing after that counts as money owed and lowers your net worth. Real borrowing would also cost interest.`
  );
}

/** What happens to SpareCash, or where a Shortfall comes from. None at exactly 0 (EC-8). */
export function spareCashText(profile: FinancialProfile, projection: Projection): string[] {
  const { firstSpareCash } = projection;
  const account = spareCashName(profile, projection);
  if (firstSpareCash > 0) {
    return [
      `This assumes the ${formatCents(firstSpareCash)} a month you haven't assigned is saved in ${account}. If you spend it, add it as an expense.`,
    ];
  }
  if (firstSpareCash === 0) {
    return [];
  }
  const shortfall = `An estimated ${formatCents(cents(Math.abs(firstSpareCash)))} a month more goes out than comes in. This projection takes it from ${account}.`;
  const empty = emptyAccountText(profile, projection);
  return empty ? [shortfall, empty] : [shortfall];
}

/** When one Debt is paid off, and what it costs until then. */
export function payoffText(
  { periodsToPayoff, totalInterest }: Projection['debts'][number],
  view: DollarView,
  {
    startMonth,
    horizonPeriods,
    targetAge,
  }: { startMonth: string; horizonPeriods: number; targetAge: number },
): string[] {
  const interest = formatWholeDollars(totalInterest[view]);
  if (periodsToPayoff === 0) {
    return ['Paid off'];
  }
  if (periodsToPayoff === null) {
    return [`Not paid off within 50 years · Estimated interest in those 50 years: ${interest}`];
  }
  const month = formatMonth(addMonths(startMonth, periodsToPayoff - 1));
  return [
    `Paid off in ${month} · Estimated interest until then: ${interest}`,
    ...(periodsToPayoff > horizonPeriods
      ? [`That is after the year you turn ${String(targetAge)}.`]
      : []),
  ];
}

/** The month in which the last Debt is paid off, or `null` when there is no such month. */
export function allDebtsPaidText(debts: Projection['debts'], startMonth: string): string | null {
  const periods = debts.map(({ periodsToPayoff }) => periodsToPayoff);
  if (periods.includes(null)) {
    return null;
  }
  // A Debt that was already paid off has 0 Periods and doesn't count (EC-4).
  const last = Math.max(0, ...periods.filter((count) => count !== null));
  return last > 0 ? `All debts paid off in ${formatMonth(addMonths(startMonth, last - 1))}` : null;
}

/** How far the Projection goes: above the Band, and in the Assumptions. */
export function horizonText(
  startMonth: string,
  horizonPeriods: number,
  birthYear: number,
  targetAge: number,
): { heading: string; assumption: string } {
  const year = String(birthYear + targetAge);
  const lastMonth = addMonths(startMonth, horizonPeriods - 1);
  if (lastMonth < `${year}-12`) {
    const capped = `${formatMonth(lastMonth)}. Finxo projects at most 50 years.`;
    return { heading: `By ${capped}`, assumption: `Until ${capped}` };
  }
  const end = `the end of ${year}, the year you turn ${String(targetAge)}`;
  return { heading: `By ${end}`, assumption: `Until ${end}` };
}

/** When the Projection ends, to follow "by": "the end of 2053", or a month if it is capped. */
export function endText(startMonth: string, horizonPeriods: number): string {
  const lastMonth = addMonths(startMonth, horizonPeriods - 1);
  return lastMonth.endsWith('-12') ? `the end of ${lastMonth.slice(0, 4)}` : formatMonth(lastMonth);
}

export function assumptionSpareCashText(account: string): string {
  return `Spare cash, and payments freed up when a debt is paid off, go to ${account}`;
}
