import { cents, type Cents } from '@/engine/money';
import { AssumptionsSchema, type FinancialProfile } from '@/schemas/profile';
import type { Expense } from '@/schemas/profileItems';
import type { QuickStart } from '@/schemas/quickStart';

/** What a new profile needs from outside, so that these functions stay pure. */
interface QuickStartContext {
  /** The Start month of a new profile. An existing profile keeps its own. */
  startMonth: string;
  /** Creates the UUID of a new item. */
  newId: () => string;
}

const isHousing = ({ category }: Expense) => category === 'housing';

/** Sets the first housing Expense, or adds one when there is none. */
function withHousing(
  expenses: readonly Expense[],
  monthlyAmount: Cents,
  newId: () => string,
): Expense[] {
  const housing = expenses.find(isHousing);
  return housing
    ? expenses.map((expense) => (expense === housing ? { ...housing, monthlyAmount } : expense))
    : [...expenses, { id: newId(), name: 'Housing', category: 'housing', monthlyAmount }];
}

/**
 * Applies the quick-start answers: to a new profile when `current` is `null`, or to the first Earner
 * and the first housing Expense of the current one. Nothing else in the profile changes.
 */
export function applyQuickStart(
  current: FinancialProfile | null,
  { grossMonthlyIncome, monthlyHousingExpense }: QuickStart,
  { startMonth, newId }: QuickStartContext,
): FinancialProfile {
  if (current === null) {
    return {
      startMonth,
      earners: [{ id: newId(), name: 'You', grossMonthlyIncome, benefitPremiums: cents(0) }],
      otherIncomes: [],
      expenses: withHousing([], monthlyHousingExpense, newId),
      debts: [],
      accounts: [],
      assets: [],
      assumptions: AssumptionsSchema.parse({}),
      scenarios: [],
    };
  }
  return {
    ...current,
    earners: current.earners.map((earner, index) =>
      index === 0 ? { ...earner, grossMonthlyIncome } : earner,
    ),
    expenses: withHousing(current.expenses, monthlyHousingExpense, newId),
  };
}

/** The quick-start answers that a profile holds. Housing is 0 when it has no housing Expense. */
export function quickStartAnswers({ earners, expenses }: FinancialProfile): QuickStart {
  return {
    grossMonthlyIncome: earners[0]?.grossMonthlyIncome ?? cents(0),
    monthlyHousingExpense: expenses.find(isHousing)?.monthlyAmount ?? cents(0),
  };
}
