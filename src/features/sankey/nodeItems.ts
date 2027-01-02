import type { ItemList } from '@/db/putInProfile';
import { ADD_LABELS, hasRoom, limitLine } from '@/features/items/itemLists';
import type { OpenSheet } from '@/features/items/itemsStore';
import type { OpenChangeForm } from '@/features/scenarios/scenarioStore';
import type { FlowNode } from '@/schemas/flowGraph';
import type { FinancialProfile } from '@/schemas/profile';
import type { ExpenseCategory } from '@/schemas/profileItems';

/** A button of a Node sheet that opens an item form. */
export interface ItemShortcut {
  label: string;
  sheet: OpenSheet;
}

export interface NodeItems {
  shortcuts: ItemShortcut[];
  /** Why there is no Add button, if its list is full (EC-1). */
  limit: string | null;
}

/** The buttons for the items behind a Node (AC-25). */
export function nodeItems(node: FlowNode, profile: FinancialProfile): NodeItems {
  switch (node.kind) {
    case 'income':
      return incomeItems(node.id, profile);
    case 'expense': {
      const { group } = node;
      return group === 'benefit-premiums'
        ? editOnly('earners', profile.earners)
        : editAndAdd(
            profile,
            'expenses',
            profile.expenses.filter(({ category }) => category === group),
            group,
          );
    }
    case 'debt':
      return editDetails('debts', node.debtId);
    case 'account':
      return editDetails('accounts', node.accountId);
    case 'pool':
    case 'tax':
    case 'unallocated':
    case 'shortfall':
      return { shortcuts: [], limit: null };
  }
}

/** The form that "Try a change" on a Node opens, if there is anything to change (spec 008, AC-30). */
export function changeForm(node: FlowNode, profile: FinancialProfile): OpenChangeForm | null {
  switch (node.kind) {
    case 'debt':
      // Nothing is owed on a Debt with a balance of 0 (EC-9).
      return profile.debts.some(({ id, balance }) => id === node.debtId && balance > 0)
        ? { kind: 'add', change: 'extra-payment', targetId: node.debtId }
        : null;
    case 'account':
      return { kind: 'add', change: 'contribution-amount', targetId: node.accountId };
    case 'expense': {
      // Benefit premiums aren't Expenses, so no category matches them.
      const ids = profile.expenses
        .filter(({ category }) => category === node.group)
        .map(({ id }) => id);
      const [first, ...rest] = ids;
      if (first === undefined) {
        return null;
      }
      return {
        kind: 'add',
        change: 'expense-amount',
        ...(rest.length === 0 ? { targetId: first } : { first: ids }),
      };
    }
    case 'income':
    case 'pool':
    case 'tax':
    case 'unallocated':
    case 'shortfall':
      return null;
  }
}

function incomeItems(
  id: Extract<FlowNode, { kind: 'income' }>['id'],
  profile: FinancialProfile,
): NodeItems {
  switch (id) {
    case 'gross-pay':
      return editAndAdd(profile, 'earners', profile.earners);
    case 'other-income':
      return editAndAdd(profile, 'otherIncomes', profile.otherIncomes);
    case 'employer-match':
      return editOnly(
        'accounts',
        profile.accounts.filter(({ employerMatch }) => employerMatch !== undefined),
      );
  }
}

type Named = readonly { id: string; name: string }[];

const editOnly = (list: ItemList, items: Named): NodeItems => ({
  shortcuts: items.map(({ id, name }) => ({
    label: `Edit ${name}`,
    sheet: { kind: 'edit', list, id },
  })),
  limit: null,
});

const editDetails = (list: ItemList, id: string): NodeItems => ({
  shortcuts: [{ label: 'Edit details', sheet: { kind: 'edit', list, id } }],
  limit: null,
});

/** Edits the given items of a list, and adds another one if there is room. */
function editAndAdd(
  profile: FinancialProfile,
  list: ItemList,
  items: Named,
  category?: ExpenseCategory,
): NodeItems {
  const { shortcuts } = editOnly(list, items);
  if (hasRoom(profile, list)) {
    shortcuts.push({
      label: ADD_LABELS[list],
      sheet: { kind: 'add', list, ...(category && { category }) },
    });
  }
  return { shortcuts, limit: limitLine(profile, list) };
}
