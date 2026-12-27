/** A YYYY-MM month as a count of months. Works on the digits: the engine never uses `Date`. */
function monthCount(month: string): number {
  return 12 * Number(month.slice(0, 4)) + Number(month.slice(5, 7));
}

/** Whole months from one YYYY-MM to another. Negative when `to` is earlier. */
export function monthsBetween(from: string, to: string): number {
  return monthCount(to) - monthCount(from);
}
