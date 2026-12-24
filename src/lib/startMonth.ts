/** The calendar month of a date as YYYY-MM, in the user's time zone. A new profile's Start month. */
export function startMonthOf(date: Date): string {
  return `${String(date.getFullYear())}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
