import { AmountsForm } from '@/features/sankey/AmountsForm';
import { editableAmounts } from '@/features/sankey/editableAmounts';
import { nodeBreakdown, type BreakdownRow } from '@/features/sankey/nodeBreakdown';
import { nodeName } from '@/features/sankey/nodeNames';
import { TaxForm } from '@/features/sankey/TaxForm';
import { minimumPaymentNote, nodeTip } from '@/features/sankey/tips';
import { formatCents } from '@/lib/format';
import type { FlowGraph, FlowNode } from '@/schemas/flowGraph';
import type { FinancialProfile } from '@/schemas/profile';
import { Sheet } from '@/ui/sheet';

/** Everything about one Node: its amount, how it is made up, a Tip, and what the user can edit. */
export function NodeSheet({
  node,
  graph,
  profile,
  onClose,
  onSaved,
}: {
  node: FlowNode;
  graph: FlowGraph;
  profile: FinancialProfile;
  onClose: () => void;
  onSaved: () => void;
}) {
  const note = minimumPaymentNote(node, profile);
  const fields = editableAmounts(node, profile);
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
    </Sheet>
  );
}

function rowValue(row: BreakdownRow): string {
  return 'text' in row ? row.text : `${row.sign ?? ''}${formatCents(row.amount)}`;
}
