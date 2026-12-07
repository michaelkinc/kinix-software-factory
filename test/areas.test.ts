import { test } from 'node:test';
import { expect } from './expect.ts';
import { areasForFiles, tail } from '../src/core/areas.ts';

const areas = {
  backend: { paths: ['server/**', 'shared/**'], agent: 'backend', verify: 'npm test' },
  frontend: { paths: ['web/**', 'shared/**'], agent: 'frontend', verify: 'npm run check' },
};

test('maps files to areas in config order, shared paths hit both', () => {
  expect(areasForFiles(['web/a.svelte'], areas)).toEqual({ areas: ['frontend'], unmatched: [] });
  expect(areasForFiles(['shared/x.ts', 'README.md'], areas)).toEqual({ areas: ['backend', 'frontend'], unmatched: ['README.md'] });
});

test('tail keeps the end of long output', () => {
  const t = tail(Array.from({ length: 100 }, (_, i) => `l${i}`).join('\n'), 3);
  expect(t).toBe('… 97 lines omitted\nl97\nl98\nl99');
});
