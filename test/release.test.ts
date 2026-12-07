import { describe, expect, it } from './expect.ts';
import { nextVersion, parseVersion, releaseNotes, ticketsFromSubjects } from '../src/core/release.ts';

const f = (number: number) => ({ number, title: `t${number}`, type: 'feature' as const });
const b = (number: number) => ({ number, title: `t${number}`, type: 'bug' as const });

describe('release versions', () => {
  it('first release is v0.1.0 (the MVP)', () => {
    expect(nextVersion(undefined, [f(1)])).toBe('v0.1.0');
  });
  it('a feature bumps minor, only fixes bump patch, major only on request', () => {
    expect(nextVersion('v0.3.2', [b(1), f(2)])).toBe('v0.4.0');
    expect(nextVersion('v0.3.2', [b(1)])).toBe('v0.3.3');
    expect(nextVersion('v0.3.2', [f(1)], { major: true })).toBe('v1.0.0');
  });
  it('parses tags', () => {
    expect(parseVersion('v1.2.3')).toEqual({ major: 1, minor: 2, patch: 3 });
    expect(parseVersion('nightly')).toBeUndefined();
  });
});

describe('release notes', () => {
  it('reads ticket numbers from squash subjects', () => {
    expect(ticketsFromSubjects(['#12 Vote', 'Merge pull request #3 from x', 'Fix (#9)', '#12 Vote again'])).toEqual([12, 9]);
  });
  it('groups tickets by type', () => {
    const notes = releaseNotes('v0.2.0', [f(4), b(5), { number: 6, title: 'Bump node', type: 'technical' }]);
    expect(notes).toMatch(/### Features\n- t4 \(#4\)/);
    expect(notes).toMatch(/### Fixes\n- t5 \(#5\)/);
    expect(notes).toMatch(/### Technical\n- Bump node \(#6\)/);
  });
});
