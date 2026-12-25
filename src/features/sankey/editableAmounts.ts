import type { Cents } from '@/engine/money';
import type { FlowNode } from '@/schemas/flowGraph';
import type { FinancialProfile } from '@/schemas/profile';
import type { ProfileDebt } from '@/schemas/profileItems';

/** An amount of the FinancialProfile that a Node's sheet can edit. */
export interface EditableAmount {
  /** The id of the item, unique within a sheet. */
  id: string;
  label: string;
  /** What is stored now. */
  amount: Cents;
  /**
   * Returns the profile with this amount replaced. It takes the profile that is stored at the time
   * of saving, so an edit made elsewhere survives. If the item is gone, nothing changes.
   */
  apply: (profile: FinancialProfile, amount: Cents) => FinancialProfile;
}

function changeItem<Item extends { id: string }>(
  items: readonly Item[],
  id: string,
  change: (item: Item) => Item,
): Item[] {
  return items.map((item) => (item.id === id ? change(item) : item));
}

/** The monthly payment stored with a Debt, or `null` when the engine derives it. */
function storedPayment(debt: ProfileDebt): Cents | null {
  const plan = debt.form === 'revolving' ? debt.paymentPlan : debt.paymentTerms;
  return 'monthlyPayment' in plan ? plan.monthlyPayment : null;
}

function withPayment(debt: ProfileDebt, monthlyPayment: Cents): ProfileDebt {
  if (storedPayment(debt) === null) {
    return debt;
  }
  return debt.form === 'revolving'
    ? { ...debt, paymentPlan: { kind: 'fixed', monthlyPayment } }
    : { ...debt, paymentTerms: { kind: 'payment', monthlyPayment } };
}

/** The amounts behind a Node that the user entered. Empty when all of it is derived (AC-24). */
export function editableAmounts(node: FlowNode, profile: FinancialProfile): EditableAmount[] {
  switch (node.kind) {
    case 'income':
      if (node.id === 'gross-pay') {
        return profile.earners.map(({ id, name, grossMonthlyIncome }) => ({
          id,
          label: name,
          amount: grossMonthlyIncome,
          apply: (current, amount) => ({
            ...current,
            earners: changeItem(current.earners, id, (earner) => ({
              ...earner,
              grossMonthlyIncome: amount,
            })),
          }),
        }));
      }
      if (node.id === 'other-income') {
        return profile.otherIncomes.map(({ id, name, monthlyAmount }) => ({
          id,
          label: name,
          amount: monthlyAmount,
          apply: (current, amount) => ({
            ...current,
            otherIncomes: changeItem(current.otherIncomes, id, (income) => ({
              ...income,
              monthlyAmount: amount,
            })),
          }),
        }));
      }
      return [];
    case 'expense':
      if (node.group === 'benefit-premiums') {
        return profile.earners.map(({ id, name, benefitPremiums }) => ({
          id,
          label: name,
          amount: benefitPremiums,
          apply: (current, amount) => ({
            ...current,
            earners: changeItem(current.earners, id, (earner) => ({
              ...earner,
              benefitPremiums: amount,
            })),
          }),
        }));
      }
      return profile.expenses
        .filter(({ category }) => category === node.group)
        .map(({ id, name, monthlyAmount }) => ({
          id,
          label: name,
          amount: monthlyAmount,
          apply: (current, amount) => ({
            ...current,
            expenses: changeItem(current.expenses, id, (expense) => ({
              ...expense,
              monthlyAmount: amount,
            })),
          }),
        }));
    case 'account':
      return [
        {
          id: node.accountId,
          label: 'Your contribution',
          amount: node.contribution,
          apply: (current, amount) => ({
            ...current,
            accounts: changeItem(current.accounts, node.accountId, (account) => ({
              ...account,
              monthlyContribution: amount,
            })),
          }),
        },
      ];
    case 'debt': {
      const debt = profile.debts.find(({ id }) => id === node.debtId);
      const payment = debt ? storedPayment(debt) : null;
      return payment === null
        ? []
        : [
            {
              id: node.debtId,
              label: 'Monthly payment',
              amount: payment,
              apply: (current, amount) => ({
                ...current,
                debts: changeItem(current.debts, node.debtId, (stored) =>
                  withPayment(stored, amount),
                ),
              }),
            },
          ];
    }
    case 'pool':
    case 'tax':
    case 'unallocated':
    case 'shortfall':
      return [];
  }
}
