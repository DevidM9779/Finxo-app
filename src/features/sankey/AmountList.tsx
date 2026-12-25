import { useId } from 'react';

import { groupNodes, nodeName } from '@/features/sankey/nodeNames';
import { formatCents } from '@/lib/format';
import type { FlowGraph } from '@/schemas/flowGraph';
import type { FinancialProfile } from '@/schemas/profile';

/**
 * Every Node of the FlowGraph as a list. It is the accessible version of the diagram, and the only
 * place to reach an item at $0.00, which has no Flow to draw.
 */
export function AmountList({
  graph,
  profile,
  onSelect,
}: {
  graph: FlowGraph;
  profile: FinancialProfile;
  onSelect: (nodeId: string) => void;
}) {
  const id = useId();
  return (
    <details className="rounded-lg border border-border">
      <summary className="min-h-11 cursor-pointer rounded-lg px-4 py-2.5 font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        All amounts as a list
      </summary>
      <div className="flex flex-col gap-4 px-4 pt-2 pb-4">
        {groupNodes(graph.nodes).map(({ heading, nodes }, index) => {
          const headingId = `${id}-${String(index)}`;
          return (
            <section key={heading}>
              <h3 id={headingId} className="text-sm font-medium text-muted-foreground">
                {heading}
              </h3>
              <ul aria-labelledby={headingId} className="divide-y divide-border">
                {nodes.map((node) => (
                  <li key={node.id}>
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center justify-between gap-4 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      onClick={() => {
                        onSelect(node.id);
                      }}
                    >
                      <span className="min-w-0 wrap-anywhere">{nodeName(node, profile)}</span>{' '}
                      <span className="shrink-0 tabular-nums">{formatCents(node.amount)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </details>
  );
}
