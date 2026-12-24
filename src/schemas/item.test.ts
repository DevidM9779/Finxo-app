import { describe, expect, it } from 'vitest';

import { ItemIdSchema, ItemNameSchema } from '@/schemas/item';

describe('ItemIdSchema', () => {
  it('accepts a UUID (AC-3)', () => {
    const id = '3f2b8c1e-5d47-4a9b-8e21-0c6d9f7a1b34';
    expect(ItemIdSchema.parse(id)).toBe(id);
    expect(ItemIdSchema.safeParse(crypto.randomUUID()).success).toBe(true);
  });

  it.each(['', '1', '3f2b8c1e5d474a9b8e210c6d9f7a1b34', 1, null])('rejects %j (AC-3)', (id) => {
    expect(ItemIdSchema.safeParse(id).success).toBe(false);
  });
});

describe('ItemNameSchema', () => {
  it('trims the name (EC-8)', () => {
    expect(ItemNameSchema.parse('  Car loan ')).toBe('Car loan');
  });

  it('accepts 1 to 60 characters after trimming (AC-3)', () => {
    expect(ItemNameSchema.parse('a')).toBe('a');
    expect(ItemNameSchema.parse(` ${'a'.repeat(60)} `)).toBe('a'.repeat(60));
  });

  it.each([
    ['an empty name', ''],
    ['a blank name', '   '],
    ['61 characters', 'a'.repeat(61)],
    ['a number', 5],
  ])('rejects %s (EC-8)', (_label, name) => {
    expect(ItemNameSchema.safeParse(name).success).toBe(false);
  });

  it('keeps markup as plain text (EC-8)', () => {
    expect(ItemNameSchema.parse('<b>Rent</b>')).toBe('<b>Rent</b>');
  });
});
