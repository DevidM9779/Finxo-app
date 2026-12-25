import { useMemo, type KeyboardEvent } from 'react';

import {
  flowRibbon,
  layoutFlowGraph,
  type PositionedFlow,
  type PositionedNode,
} from '@/features/sankey/layout';
import { fitName, nodeName } from '@/features/sankey/nodeNames';
import { formatCents } from '@/lib/format';
import { useElementWidth } from '@/lib/useElementWidth';
import type { FlowGraph, FlowNode } from '@/schemas/flowGraph';
import type { FinancialProfile } from '@/schemas/profile';

/** Color tokens from index.css, by NodeKind. */
const NODE_FILL: Record<FlowNode['kind'], string> = {
  income: 'fill-node-income',
  pool: 'fill-node-pool',
  tax: 'fill-node-tax',
  expense: 'fill-node-expense',
  debt: 'fill-node-debt',
  account: 'fill-node-account',
  unallocated: 'fill-node-unallocated',
  shortfall: 'fill-node-shortfall',
};

/** The space between a Node's box and its name, and between the name and the next column. */
const NAME_GAP = 6;

/**
 * The FlowGraph as an interactive diagram (ADR 0006). Every Node is a button. Flows react to a tap
 * only: they are a shortcut to a Node, so nothing is out of reach for a keyboard or screen reader.
 */
export function SankeyDiagram({
  graph,
  profile,
  onSelect,
}: {
  graph: FlowGraph;
  profile: FinancialProfile;
  onSelect: (nodeId: string) => void;
}) {
  const [ref, width] = useElementWidth();
  const layout = useMemo(() => layoutFlowGraph(graph, width), [graph, width]);

  return (
    // The diagram never makes its container wider, so the container can still shrink.
    <div ref={ref} className="w-full overflow-hidden">
      <svg
        role="group"
        aria-label="Diagram of your month"
        width={layout.width}
        height={layout.height}
        className="block"
      >
        {layout.flows.map((flow) => (
          <FlowShape key={`${flow.source.id} ${flow.target.id}`} flow={flow} onSelect={onSelect} />
        ))}
        {layout.nodes.map((positioned) => (
          <NodeShape
            key={positioned.node.id}
            positioned={positioned}
            name={nodeName(positioned.node, profile)}
            onSelect={onSelect}
          />
        ))}
      </svg>
    </div>
  );
}

function FlowShape({
  flow,
  onSelect,
}: {
  flow: PositionedFlow;
  onSelect: (nodeId: string) => void;
}) {
  const { source, target } = flow;
  // What flows into Take-home pay looks like where it comes from. The rest looks like its target.
  const colored = target.kind === 'pool' ? source : target;
  // Gross pay has its own Node to tap. Other income and Shortfall can be small, so their Flow helps.
  const selected = target.kind === 'pool' && source.id !== 'gross-pay' ? source : target;
  return (
    <path
      aria-hidden="true"
      d={flowRibbon(flow)}
      className={`${NODE_FILL[colored.kind]} cursor-pointer opacity-28 hover:opacity-45`}
      onClick={() => {
        onSelect(selected.id);
      }}
    />
  );
}

function NodeShape({
  positioned: { node, x, y, width, height, touchArea },
  name,
  onSelect,
}: {
  positioned: PositionedNode;
  name: string;
  onSelect: (nodeId: string) => void;
}) {
  const amount = formatCents(node.amount);
  const nameX = x + width + NAME_GAP;
  const middle = touchArea.y + touchArea.height / 2;

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      // Space would scroll the page.
      event.preventDefault();
      onSelect(node.id);
    }
  };

  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`${name}, ${amount} a month`}
      className="group cursor-pointer outline-none"
      onClick={() => {
        onSelect(node.id);
      }}
      onKeyDown={onKeyDown}
    >
      <rect
        {...touchArea}
        rx={6}
        className="fill-transparent stroke-transparent stroke-2 group-focus-visible:stroke-ring"
      />
      <rect
        x={x}
        y={y}
        width={width}
        height={Math.max(1, height)}
        rx={Math.min(2, height / 2)}
        className={NODE_FILL[node.kind]}
      />
      {/* The outline in the background color keeps the text readable on top of a Flow. */}
      <g
        aria-hidden="true"
        className="fill-foreground stroke-background stroke-3 text-xs [paint-order:stroke] [stroke-linejoin:round]"
      >
        <text x={nameX} y={middle - 4} className="font-medium">
          {fitName(name, touchArea.width - width - 2 * NAME_GAP)}
        </text>
        <text x={nameX} y={middle + 12} className="tabular-nums">
          {amount}
        </text>
      </g>
    </g>
  );
}
