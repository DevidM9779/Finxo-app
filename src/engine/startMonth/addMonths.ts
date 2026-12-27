/** The month `months` (0 or more) after a YYYY-MM month. Works on the digits, like monthsBetween. */
export function addMonths(month: string, months: number): string {
  const count = 12 * Number(month.slice(0, 4)) + Number(month.slice(5, 7)) - 1 + months;
  return `${String(Math.floor(count / 12))}-${String((count % 12) + 1).padStart(2, '0')}`;
}
