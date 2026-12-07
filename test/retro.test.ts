import { describe, expect, it } from './expect.ts';
import { analyseRetro, type RetroRows } from '../src/core/retro.ts';

const at = '2026-12-08T10:00:00Z';
const rows: RetroRows = {
  attempts: [
    { number: 1, loop: 'review_fix', round: 1, signature: 'missing-validation', at },
    { number: 2, loop: 'review_fix', round: 1, signature: 'missing-validation', at },
    { number: 2, loop: 'review_fix', round: 2, signature: 'missing-validation', at },
  ],
  transitions: [
    { number: 1, from_status: 'In Test', to_status: 'Done', actor: 'gate', reason: 'merged', at },
    { number: 2, from_status: 'In Review', to_status: 'Done', actor: 'gate', reason: 'merged', at },
    { number: 3, from_status: 'In Progress', to_status: 'Blocked', actor: 'pipeline', reason: '**budget exhausted ($12.40 ≥ $10)**\nmore', at },
    { number: 4, from_status: 'In Test', to_status: 'Done', actor: 'gate', reason: 'merged', at },
  ],
  verdicts: [
    { number: 1, kind: 'review', passed: 0, summary: '1 finding(s): missing-validation', at },
    { number: 2, kind: 'review', passed: 0, summary: '2 finding(s): missing-validation, n-plus-one', at },
    { number: 2, kind: 'qa', passed: 0, summary: 'failed: AC2', at },
  ],
  usage: [
    { number: 1, role: 'backend', model: 'sonnet', cost_usd: 2, duration_ms: 1, agents: 1 },
    { number: 2, role: 'backend', model: 'sonnet', cost_usd: 3, duration_ms: 1, agents: 2 },
    { number: 4, role: 'qa', model: 'sonnet', cost_usd: 1, duration_ms: 1, agents: 1 },
  ],
};

describe('retro analysis', () => {
  const r = analyseRetro(rows, '2026-12-01');
  it('finds recurring problems across tickets and prices their fix rounds', () => {
    const v = r.problems.find((p) => p.key === 'missing-validation')!;
    expect(v).toMatchObject({ kind: 'review_finding', tickets: [1, 2], occurrences: 2 });
    expect(v.roundsCostUsd).toBe(3); // 2 * 1/2 + 3 * 2/3
    expect(r.problems.some((p) => p.key === 'n-plus-one')).toBe(false); // one-off, not recurring
  });
  it('always reports block reasons, normalized', () => {
    expect(r.problems.find((p) => p.kind === 'block_reason')!.key).toBe('budget exhausted (N ≥ N)');
  });
  it('computes the headline numbers', () => {
    expect(r).toMatchObject({ tickets: 4, done: 3, blocked: 1, firstTimeRight: 1, totalCostUsd: 6 });
    expect(r.mostExpensive[0]).toEqual({ number: 2, costUsd: 3 });
  });
});
