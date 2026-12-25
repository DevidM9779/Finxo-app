import { flowGraphGoldenCases } from '@/engine/__fixtures__/flowGraphs';
import { buildFlowGraph } from '@/engine/cashflow/buildFlowGraph';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import type { FlowGraph, FlowNode } from '@/schemas/flowGraph';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

/** The profile of a golden case of the engine, F1 to F9. F1 is `sampleProfile`. */
export function goldenProfile(id: string): FinancialProfile {
  return FinancialProfileSchema.parse(flowGraphGoldenCases.find((c) => c.id === id)?.profile);
}

export const graphOf = (profile: FinancialProfile): FlowGraph =>
  buildFlowGraph(profile, taxYear2026);

/** The Node with this id. Throws when there is none, so that a typo can't make a test pass. */
export function nodeIn(graph: FlowGraph, id: string): FlowNode {
  const node = graph.nodes.find((candidate) => candidate.id === id);
  if (!node) {
    throw new Error(`No Node ${id}`);
  }
  return node;
}
