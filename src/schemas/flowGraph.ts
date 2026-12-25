import { z } from 'zod';

import { ItemIdSchema } from '@/schemas/item';
import { CentsSchema, NonNegativeCentsSchema, PositiveCentsSchema } from '@/schemas/money';
import { ExpenseCategorySchema } from '@/schemas/profileItems';
import { TaxComponentEstimateSchema, TaxComponentSchema } from '@/schemas/tax';

/**
 * The FlowGraph: every Node and Flow of one month, derived from the FinancialProfile (spec 005,
 * ADR 0021). It is never stored. Glossary terms: Node, NodeKind, Flow, FlowGraph, Unallocated,
 * Shortfall. Amounts are Cents per month.
 */

/** What an `expense` Node stands for: an ExpenseCategory, or the premiums taken from gross pay. */
export const ExpenseGroupSchema = z.enum([...ExpenseCategorySchema.options, 'benefit-premiums']);
export type ExpenseGroup = z.infer<typeof ExpenseGroupSchema>;

/**
 * One Node, by NodeKind. The type is called `FlowNode` because `Node` is also a DOM global.
 * A FlowGraph has no `asset` Nodes: an Asset has no monthly Flow.
 */
export const FlowNodeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('income'),
    id: z.enum(['gross-pay', 'other-income', 'employer-match']),
    amount: NonNegativeCentsSchema,
  }),
  z.object({
    kind: z.literal('pool'),
    id: z.literal('take-home-pay'),
    /** Negative when taxes and PreTaxDeductions are more than all income. */
    amount: CentsSchema,
  }),
  z.object({
    kind: z.literal('tax'),
    id: z.string(),
    component: TaxComponentSchema,
    source: TaxComponentEstimateSchema.shape.source,
    amount: NonNegativeCentsSchema,
  }),
  z.object({
    kind: z.literal('expense'),
    id: z.string(),
    group: ExpenseGroupSchema,
    amount: NonNegativeCentsSchema,
  }),
  z.object({
    kind: z.literal('debt'),
    id: z.string(),
    debtId: ItemIdSchema,
    /** The full regular payment of the month. */
    amount: NonNegativeCentsSchema,
    interest: NonNegativeCentsSchema,
    /** Only a `revolving` Debt has one. */
    minimumPayment: NonNegativeCentsSchema.optional(),
  }),
  z.object({
    kind: z.literal('account'),
    id: z.string(),
    accountId: ItemIdSchema,
    /** `contribution` + `employerMatch`. */
    amount: NonNegativeCentsSchema,
    contribution: NonNegativeCentsSchema,
    employerMatch: NonNegativeCentsSchema,
    /** True when the contribution leaves gross pay before tax. */
    preTax: z.boolean(),
  }),
  z.object({
    kind: z.literal('unallocated'),
    id: z.literal('unallocated'),
    amount: NonNegativeCentsSchema,
  }),
  z.object({
    kind: z.literal('shortfall'),
    id: z.literal('shortfall'),
    amount: NonNegativeCentsSchema,
  }),
]);
export type FlowNode = z.infer<typeof FlowNodeSchema>;

/** Money that moves from one Node to another every month. `source` and `target` are Node ids. */
export const FlowSchema = z.object({
  source: z.string(),
  target: z.string(),
  amount: PositiveCentsSchema,
});
export type Flow = z.infer<typeof FlowSchema>;

/** One month's Nodes and Flows, and the tax year of the estimate behind them. */
export const FlowGraphSchema = z.object({
  taxYear: z.int(),
  nodes: z.array(FlowNodeSchema),
  flows: z.array(FlowSchema),
});
export type FlowGraph = z.infer<typeof FlowGraphSchema>;
