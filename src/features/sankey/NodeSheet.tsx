import { Link } from 'react-router';

import type { OpenSheet } from '@/features/items/itemsStore';
import { LINK_CLASS } from '@/features/projections/styles';
import { AmountsForm } from '@/features/sankey/AmountsForm';
import { editableAmounts } from '@/features/sankey/editableAmounts';
import { nodeBreakdown, type BreakdownRow } from '@/features/sankey/nodeBreakdown';
import { changeForm, nodeItems } from '@/features/sankey/nodeItems';
import { nodeName } from '@/features/sankey/nodeNames';
import { TaxForm } from '@/features/sankey/TaxForm';
import { minimumPaymentNote, nodeTip } from '@/features/sankey/tips';
import type { OpenChangeForm } from '@/features/scenarios/scenarioStore';
import { formatCents } from '@/lib/format';
import type { FlowGraph, FlowNode } from '@/schemas/flowGraph';
import type { FinancialProfile } from '@/schemas/profile';
import { Button } from '@/ui/button';
import { Sheet } from '@/ui/sheet';

/** Everything about one Node: its amount, how it is made up, a Tip, and what the user can edit. */
export function NodeSheet({
  node,
  graph,
  profile,
  onClose,
  onSaved,
  onOpenItem,
  onTryChange,
}: {
  node: FlowNode;
  graph: FlowGraph;
  profile: FinancialProfile;
  onClose: () => void;
  onSaved: () => void;
  /** Opens an item form in place of this sheet. */
  onOpenItem: (sheet: OpenSheet) => void;
  /** Opens the form of a Change in place of this sheet. */
  onTryChange: (form: OpenChangeForm) => void;
}) {
  const note = minimumPaymentNote(node, profile);
  const fields = editableAmounts(node, profile);
  const { shortcuts, limit } = nodeItems(node, profile);
  const change = changeForm(node, profile);
  return (
    <Sheet title={nodeName(node, profile)} onClose={onClose}>
      <p>
        <span className="text-3xl font-semibold tabular-nums">{formatCents(node.amount)}</span>{' '}
        <span className="text-sm text-muted-foreground">a month</span>
      </p>
      {nodeBreakdown(node, graph, profile).map(({ heading, rows }) => (
        <section key={heading ?? ''} className="flex flex-col gap-1">
          {heading ? <h3 className="text-sm font-medium">{heading}</h3> : null}
          <dl className="flex flex-col divide-y divide-border text-sm">
            {rows.map((row, index) => (
              // Names can repeat, and the rows of a Node never change places.
              <div key={index} className="flex items-baseline justify-between gap-4 py-2">
                <dt className="min-w-0 wrap-anywhere text-muted-foreground">{row.label}</dt>
                <dd className="shrink-0 tabular-nums">{rowValue(row)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {note ? <p className="text-sm">{note}</p> : null}
      <div className="flex flex-col gap-1 rounded-lg bg-muted p-3 text-sm">
        <p className="font-medium">Tip</p>
        <p>{nodeTip(node, profile)}</p>
      </div>
      {fields.length > 0 ? <AmountsForm fields={fields} onSaved={onSaved} /> : null}
      {node.kind === 'tax' ? (
        <TaxForm assumptions={profile.assumptions} component={node.component} onSaved={onSaved} />
      ) : null}
      {shortcuts.length > 0 ? (
        <div className="flex flex-col gap-2">
          {shortcuts.map(({ label, sheet }) => (
            <Button
              key={sheet.kind === 'edit' ? sheet.id : sheet.kind}
              variant="secondary"
              // An item's name can be longer than one line.
              className="py-2 wrap-anywhere whitespace-normal"
              onClick={() => {
                onOpenItem(sheet);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      ) : null}
      {limit ? <p className="text-sm text-muted-foreground">{limit}</p> : null}
      {change ? (
        <Button
          variant="secondary"
          onClick={() => {
            onTryChange(change);
          }}
        >
          Try a change
        </Button>
      ) : null}
      {node.kind === 'debt' ? (
        <Link to={`/debt/${node.debtId}`} className={`${LINK_CLASS} self-start`}>
          What this debt costs
        </Link>
      ) : null}
      {node.kind === 'unallocated' || node.kind === 'shortfall' ? (
        <Link
          to="/numbers"
          className="inline-flex min-h-11 items-center self-start rounded-md font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          Your numbers
        </Link>
      ) : null}
    </Sheet>
  );
}

function rowValue(row: BreakdownRow): string {
  return 'text' in row ? row.text : `${row.sign ?? ''}${formatCents(row.amount)}`;
}
