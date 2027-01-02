import { addMonths } from '@/engine/startMonth/addMonths';
import type { DebtInsightRow } from '@/schemas/debtInsight';

export interface DebtPoint {
  period: number;
  /** YYYY-MM */
  month: string;
  year: number;
  row: DebtInsightRow;
}

/** The first payment, each December and the last payment of one plan (AC-29). */
export function debtPoints(rows: readonly DebtInsightRow[], startMonth: string): DebtPoint[] {
  return rows
    .map((row) => {
      const month = addMonths(startMonth, row.period);
      return { period: row.period, month, year: Number(month.slice(0, 4)), row };
    })
    .filter(
      ({ month }, index) => index === 0 || index === rows.length - 1 || month.endsWith('-12'),
    );
}
