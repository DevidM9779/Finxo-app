import { sankey, sankeyLeft } from 'd3-sankey';

import type { Flow, FlowGraph, FlowNode } from '@/schemas/flowGraph';

/**
 * Positions a FlowGraph for the diagram, in pixels (spec 005, ADRs 0006 and 0021). d3-sankey only
 * computes positions: `SankeyDiagram` draws them.
 */

/** The smallest height a finger can hit reliably. It is also the space between two Nodes. */
const TOUCH_SIZE = 44;
const NODE_WIDTH = 10;
/** The height shared by the Flows of the fullest column, on top of one touch area per Node. */
const FLOWS_HEIGHT = 240;
/** The room for names to the right of the last column. */
const LAST_COLUMN_NAMES = 108;
const THINNEST_FLOW = 1;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PositionedNode extends Box {
  node: FlowNode;
  /**
   * The area around the Node's name that reacts to a tap, next to the box itself. It is only as tall
   * as a finger needs, so that the Flows of a tall Node can still be tapped.
   */
  touchArea: Box;
}

/** The middle of a Flow at both ends, and how thick it is. */
interface Ribbon {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  thickness: number;
}

export interface PositionedFlow extends Ribbon {
  source: FlowNode;
  target: FlowNode;
}

export interface SankeyLayout {
  width: number;
  height: number;
  nodes: PositionedNode[];
  flows: PositionedFlow[];
}

/** A Node's column: 0 without incoming Flows, otherwise one after its rightmost source. */
function columnOf(id: string, flows: readonly Flow[]): number {
  const sources = flows.filter(({ target }) => target === id).map(({ source }) => source);
  return Math.max(0, ...sources.map((source) => columnOf(source, flows) + 1));
}

/** How many Nodes the fullest column has. */
function rowCount(nodes: readonly FlowNode[], flows: readonly Flow[]): number {
  const counts = new Map<number, number>();
  for (const { id } of nodes) {
    const column = columnOf(id, flows);
    counts.set(column, (counts.get(column) ?? 0) + 1);
  }
  return Math.max(...counts.values());
}

/**
 * Lays out the Nodes that have a Flow, in the FlowGraph's order, at most 3 columns wide. Every
 * Node's touch area is 44px tall and doesn't overlap another one.
 */
export function layoutFlowGraph(graph: FlowGraph, width: number): SankeyLayout {
  const { flows } = graph;
  const nodes = graph.nodes.filter(({ id }) =>
    flows.some(({ source, target }) => source === id || target === id),
  );
  if (nodes.length === 0) {
    return { width, height: 0, nodes: [], flows: [] };
  }

  const height = FLOWS_HEIGHT + TOUCH_SIZE * rowCount(nodes, flows);
  const arrange = sankey<{ node: FlowNode }, object>()
    .nodeId(({ node }) => node.id)
    .nodeAlign(sankeyLeft)
    // Keep the FlowGraph's order, so that Nodes don't jump when an amount changes.
    .nodeSort(null)
    .linkSort(null)
    .nodeWidth(NODE_WIDTH)
    .nodePadding(TOUCH_SIZE)
    .extent([
      [0, TOUCH_SIZE / 2],
      [width - LAST_COLUMN_NAMES, height - TOUCH_SIZE / 2],
    ]);
  // d3-sankey writes positions into the objects it is given, so it gets its own.
  const arranged = arrange({
    nodes: nodes.map((node) => ({ node })),
    links: flows.map(({ source, target, amount }) => ({ source, target, value: amount })),
  });

  const columns = [...new Set(arranged.nodes.map(({ x0 = 0 }) => x0))].sort((a, b) => a - b);
  return {
    width,
    height,
    nodes: arranged.nodes.map(({ node, x0 = 0, y0 = 0, y1 = 0 }) => {
      const nextColumn = columns.find((x) => x > x0) ?? width;
      return {
        node,
        x: x0,
        y: y0,
        width: NODE_WIDTH,
        height: y1 - y0,
        touchArea: {
          x: x0,
          y: (y0 + y1 - TOUCH_SIZE) / 2,
          width: nextColumn - x0,
          height: TOUCH_SIZE,
        },
      };
    }),
    flows: arranged.links.flatMap(({ source, target, y0 = 0, y1 = 0, width: thickness = 0 }) =>
      // After the layout, d3-sankey has replaced both ids with the Nodes themselves.
      typeof source === 'object' && typeof target === 'object'
        ? [
            {
              source: source.node,
              target: target.node,
              sourceX: source.x1 ?? 0,
              sourceY: y0,
              targetX: target.x0 ?? 0,
              targetY: y1,
              thickness: Math.max(THINNEST_FLOW, thickness),
            },
          ]
        : [],
    ),
  };
}

/**
 * The outline of a Flow as an SVG path: one curve along its top edge and one back along its bottom
 * edge. A thick stroked line would spill past the Nodes where a wide Flow bends sharply.
 */
export function flowRibbon({ sourceX, sourceY, targetX, targetY, thickness }: Ribbon): string {
  const half = thickness / 2;
  const middle = (sourceX + targetX) / 2;
  const point = (x: number, y: number) => `${String(x)},${String(y)}`;
  const curve = (fromY: number, toX: number, toY: number) =>
    `C${point(middle, fromY)} ${point(middle, toY)} ${point(toX, toY)}`;
  return [
    `M${point(sourceX, sourceY - half)}`,
    curve(sourceY - half, targetX, targetY - half),
    `L${point(targetX, targetY + half)}`,
    curve(targetY + half, sourceX, sourceY + half),
    'Z',
  ].join('');
}
