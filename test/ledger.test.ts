import { describe, expect, it } from './expect.ts';
import { parseTranscript, roleFromAgentType, ticketFromContext } from '../src/core/ledger.ts';

const msg = (id: string, model: string, ts: string, usage: object) =>
  JSON.stringify({ type: 'assistant', timestamp: ts, message: { id, model, usage } });

describe('parseTranscript', () => {
  // Mirrors the real figures from the spike run: Claude Code reported $0.4048752 for this Opus usage.
  const opus = { input_tokens: 6, output_tokens: 1325, cache_read_input_tokens: 85436, cache_creation_input_tokens: 45158, cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 45158 } };

  it('prices usage exactly like Claude Code', () => {
    const t = parseTranscript(msg('m1', 'claude-opus-5-5', '2026-12-07T16:10:00.000Z', opus));
    expect(t.byModel['claude-opus-5-5']!.costUsd).toBeCloseTo(0.4048752, 6);
  });

  it('deduplicates streamed copies of the same message', () => {
    const haiku = { input_tokens: 2, output_tokens: 318, cache_creation_input_tokens: 5175, cache_creation: { ephemeral_5m_input_tokens: 5175 } };
    const lines = [
      JSON.stringify({ type: 'user', timestamp: '2026-12-07T16:10:48.000Z' }),
      msg('a', 'claude-haiku-5-5', '2026-12-07T16:10:49.002Z', haiku),
      msg('a', 'claude-haiku-5-5', '2026-12-07T16:10:49.196Z', haiku),
      msg('a', 'claude-haiku-5-5', '2026-12-07T16:10:49.518Z', haiku),
      msg('b', 'claude-haiku-5-5', '2026-12-07T16:10:53.335Z', { input_tokens: 2, output_tokens: 449, cache_read_input_tokens: 5175 }),
      '{"truncated": ',
    ].join('\n');
    const t = parseTranscript(lines);
    expect(t.messages).toBe(2);
    expect(t.byModel['claude-haiku-5-5']!.output).toBe(767);
    expect(t.durationMs).toBe(5335);
  });

  it('marks unknown models as unpriced instead of guessing', () => {
    const t = parseTranscript(msg('x', 'mystery-1', '2026-12-07T00:00:00Z', { input_tokens: 10, output_tokens: 10 }));
    expect(t.byModel['mystery-1']!.priced).toBe(false);
    expect(t.totalCostUsd).toBe(0);
  });
});

describe('context helpers', () => {
  it('finds the ticket from worktree path or branch', () => {
    expect(ticketFromContext({ cwd: '/repo/.ksf/wt/12' })).toBe(12);
    expect(ticketFromContext({ cwd: '/repo/.ksf/wt/12/api' })).toBe(12);
    expect(ticketFromContext({ branch: 'ksf/7-login' })).toBe(7);
    expect(ticketFromContext({ cwd: '/repo', branch: 'develop' })).toBeUndefined();
  });
  it('maps agent types to roles', () => {
    expect(roleFromAgentType('ksf:backend')).toBe('backend');
    expect(roleFromAgentType('qa')).toBe('qa');
    expect(roleFromAgentType('')).toBe('main');
  });
});

describe('ticket marker', () => {
  it('reads the ticket from the first prompt', () => {
    const user = JSON.stringify({ type: 'user', timestamp: '2026-12-07T00:00:00Z', message: { role: 'user', content: '[ksf:ticket=42] Build the poll page' } });
    const userBlocks = JSON.stringify({ type: 'user', timestamp: '2026-12-07T00:00:00Z', message: { role: 'user', content: [{ type: 'text', text: '[ksf:ticket=9] x' }] } });
    expect(parseTranscript(user).ticket).toBe(42);
    expect(parseTranscript(userBlocks).ticket).toBe(9);
    expect(parseTranscript('').ticket).toBeUndefined();
  });
});
