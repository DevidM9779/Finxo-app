import { z } from 'zod';

/**
 * What every item in a FinancialProfile has (spec 004, ADR 0020): an id that links can point to,
 * and a name the user recognizes.
 */

/** An item's id: a UUID, unique within the FinancialProfile. */
export const ItemIdSchema = z.uuid({ error: 'Id must be a UUID.' });

/** An item's name: 1–60 characters after trimming. Always plain text, never markup. */
export const ItemNameSchema = z
  .string({ error: 'Name must be text.' })
  .trim()
  .min(1, { error: 'Enter a name.' })
  .max(60, { error: 'Name can be at most 60 characters.' });
