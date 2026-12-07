/** Minimal expect() on top of node:assert, so tests run on the built-in `node --test` runner. */
import assert from 'node:assert/strict';
export { describe, it } from 'node:test';

const isSubset = (actual: any, expected: any): boolean => {
  if (expected === null || typeof expected !== 'object') return Object.is(actual, expected);
  if (actual === null || typeof actual !== 'object') return false;
  return Object.keys(expected).every((k) => isSubset(actual[k], expected[k]));
};

const matchThrow = (fn: () => unknown, matcher?: RegExp | (new (...a: any[]) => Error)) => {
  try {
    fn();
  } catch (e) {
    if (matcher instanceof RegExp) assert.match((e as Error).message, matcher);
    else if (matcher) assert.ok(e instanceof matcher, `expected ${matcher.name}, got ${(e as Error)?.name}`);
    return;
  }
  assert.fail('expected function to throw');
};

export function expect(actual: any) {
  return {
    toBe: (v: unknown) => assert.equal(actual, v),
    toEqual: (v: unknown) => assert.deepEqual(actual, v),
    toContain: (v: unknown) => assert.ok(actual.includes(v), `expected ${JSON.stringify(actual)} to contain ${JSON.stringify(v)}`),
    toMatch: (re: RegExp) => assert.match(actual, re),
    toThrow: (m?: RegExp | (new (...a: any[]) => Error)) => matchThrow(actual, m),
    toBeInstanceOf: (c: new (...a: any[]) => unknown) => assert.ok(actual instanceof c),
    toBeUndefined: () => assert.equal(actual, undefined),
    toBeCloseTo: (v: number, digits = 2) => assert.ok(Math.abs(actual - v) < 10 ** -digits / 2, `${actual} ≉ ${v}`),
    toHaveLength: (n: number) => assert.equal(actual.length, n),
    toMatchObject: (v: object) => assert.ok(isSubset(actual, v), `expected ${JSON.stringify(actual)} to match ${JSON.stringify(v)}`),
    not: {
      toThrow: () => assert.doesNotThrow(actual),
      toContain: (v: unknown) => assert.ok(!actual.includes(v), `expected not to contain ${JSON.stringify(v)}`),
    },
  };
}
expect.unreachable = () => assert.fail('should not be reached');
