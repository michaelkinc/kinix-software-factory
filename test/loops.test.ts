import { describe, expect, it } from './expect.ts';
import { parseConfig } from '../src/core/config.ts';
import { nextAttempt } from '../src/core/loops.ts';

const config = parseConfig(`
version: 1
project: { name: x }
github: { owner: o, repo: r }
areas: { backend: { paths: ["**"], agent: "ksf:backend", verify: "true" } }
`);
const base = { model: 'sonnet', effort: 'medium' as const };

describe('nextAttempt', () => {
  it('first failure → retry with higher effort (ladder rung 1)', () => {
    const d = nextAttempt('review_fix', [{ round: 1, signature: 'A' }], base, config);
    expect(d).toMatchObject({ action: 'retry', round: 2, setting: { model: 'sonnet', effort: 'high' }, escalated: true });
  });

  it('second distinct failure → stronger model', () => {
    const d = nextAttempt('review_fix', [{ round: 1, signature: 'A' }, { round: 2, signature: 'B' }], base, config);
    expect(d).toMatchObject({ action: 'retry', round: 3, setting: { model: 'opus', effort: 'xhigh' } });
  });

  it('same failure twice jumps an extra rung', () => {
    const d = nextAttempt('qa_fix', [{ round: 1, signature: 'A' }], base, config);
    expect(d.action).toBe('retry');
    const stuck = nextAttempt('review_fix', [{ round: 1, signature: 'A' }, { round: 1, signature: 'A' }], base, config);
    expect(stuck).toMatchObject({ action: 'retry', setting: { model: 'opus', effort: 'xhigh' } });
    expect((stuck as { reason: string }).reason).toMatch(/same failure/);
  });

  it('cap reached → blocked with a ruling', () => {
    const d = nextAttempt('verify_fix', [{ round: 1, signature: 'A' }, { round: 2, signature: 'A' }], base, config);
    expect(d.action).toBe('blocked');
    expect((d as { ruling: string }).ruling).toMatch(/2 rounds with 1 distinct/);
  });

  it('caps are configurable', () => {
    const c = parseConfig(`
version: 1
project: { name: x }
github: { owner: o, repo: r }
areas: { backend: { paths: ["**"], agent: "ksf:backend", verify: "true" } }
loops: { verify_fix: { max_rounds: 4 } }
`);
    expect(nextAttempt('verify_fix', [{ round: 2, signature: 'A' }, { round: 3, signature: 'B' }], base, c).action).toBe('retry');
  });
});
