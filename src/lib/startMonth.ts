/** The calendar month of a date as YYYY-MM, in the user's time zone. A new profile's Start month. */
export function startMonthOf(date: Date): string {
  return `${String(date.getFullYear())}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** In UTC, like the dates it is given below, so that the user's time zone can't shift the month. */
const monthAndYear = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Writes a YYYY-MM month in words: `2026-12` → "December 2026". */
export function formatMonth(month: string): string {
  return monthAndYear.format(new Date(`${month}-01T00:00:00Z`));
}
