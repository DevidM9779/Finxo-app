import { describe, expect, it } from 'vitest';

import { percentInput } from '@/lib/percentInput';
import { AprBpsSchema } from '@/schemas/debt';

const MESSAGE = 'Enter an APR from 0 to 99.99, like 24.99.';
const apr = percentInput(AprBpsSchema, MESSAGE);

describe('percentInput, with the range of an APR (EC-2)', () => {
  it.each([
    ['0', 0],
    ['24.99', 2_499],
    ['99.99', 9_999],
    [' 6 % ', 600],
  ])('reads "%s" as %d bps', (typed, bps) => {
    expect(apr.parse(typed)).toBe(bps);
  });

  it.each(['', '-1', '100', '5.125', 'abc'])('refuses "%s" with the message', (typed) => {
    const result = apr.safeParse(typed);
    expect(result.error?.issues.map(({ message }) => message)).toEqual([MESSAGE]);
  });
});
