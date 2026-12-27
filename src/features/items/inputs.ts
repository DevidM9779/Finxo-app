import { z } from 'zod';

import { ItemNameSchema } from '@/schemas/item';

/** Form inputs that several item forms share. Each one turns a string into a checked value. */

/** A choice that can start empty. `options` is the domain schema that knows the values. */
export function choiceInput<Choice extends string>(options: z.ZodType<Choice>) {
  return z.string().transform((value, ctx) => {
    const choice = options.safeParse(value);
    if (!choice.success) {
      ctx.addIssue({ code: 'custom', message: 'Choose one.' });
      return z.NEVER;
    }
    return choice.data;
  });
}

/** A name the user may leave empty. The item is then named after its category or type (AC-7). */
export const optionalNameInput = z.string().transform((value, ctx) => {
  if (value.trim() === '') {
    return '';
  }
  const name = ItemNameSchema.safeParse(value);
  if (!name.success) {
    for (const { message } of name.error.issues) {
      ctx.addIssue({ code: 'custom', message });
    }
    return z.NEVER;
  }
  return name.data;
});

/**
 * Reads single fields of a form where only some of them apply. Each problem is reported next to its
 * field, and the value is then `undefined`.
 */
export function fieldReader(ctx: z.RefinementCtx) {
  let found = false;
  /** `field` is the field's name in React Hook Form, for example `tiers.0.payShare`. */
  const read = <Output>(field: string, value: string, input: z.ZodType<Output, string>) => {
    const result = input.safeParse(value);
    if (result.success) {
      return result.data;
    }
    found = true;
    for (const { message } of result.error.issues) {
      ctx.addIssue({ code: 'custom', message, path: field.split('.') });
    }
    return undefined;
  };
  return { read, hasProblems: () => found };
}
