/**
 * Control-flow tests for workflows/run.js with fake agents and a fake ksf-mcp.
 * The script runs exactly as the Workflow runtime would run it: same globals (agent, parallel, phase, log, args).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from './expect.ts';

const SOURCE = readFileSync(new URL('../workflows/run.js', import.meta.url), 'utf8').replace(/^export const meta/m, 'const meta');
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

type Calls = { tool: string; input: any }[];
interface Scenario {
  plan?: any;
  holdout?: any;
  reviews?: any[]; // successive reviewer results
  qa?: any[]; // successive QA results
  verify?: boolean[]; // successive verify results
  loopBlockAfter?: number; // ksf_loop_failed returns blocked from this round on
  gate?: any;
  next?: number[];
  maxParallel?: number;
  failTool?: string;
}

async function runWorkflow(args: any, s: Scenario = {}) {
  const calls: Calls = [];
  const agents: string[] = [];
  const logs: string[] = [];
  const reviews = [...(s.reviews ?? [{ findings: [], risk_level: 'low', summary: 'clean' }])];
  const qas = [...(s.qa ?? [{ criteria: [{ id: 'AC1', passed: true, evidence: 'curl ok' }], bugs: [], summary: 'all good' }])];
  const verifies = [...(s.verify ?? [true])];
  const next = [...(s.next ?? [])];
  let loopRounds = 0;

  const mcp: Record<string, (i: any) => any> = {
    ksf_claim: (i) => ({ number: i.number, branch: `ksf/${i.number}-x`, worktree: `/repo/.ksf/wt/${i.number}`, root: '/repo', develop: 'develop', size: 'M', developer: { model: 'sonnet', effort: 'high' }, models: { architect: { model: 'opus', effort: 'high' }, reviewer: { model: 'opus', effort: 'high' }, qa: { model: 'sonnet', effort: 'medium' } }, areas: { backend: { paths: ['server/**'], agent: 'backend' }, frontend: { paths: ['web/**'], agent: 'frontend' } } }),
    ksf_verify: () => ({ passed: verifies.length > 1 ? verifies.shift() : verifies[0], results: [{ area: 'backend', command: 'npm test', exitCode: 1, passed: false, output: 'FAIL poll.test.ts expected 2 got 1' }] }),
    ksf_holdout_run: () => ({ passed: true }),
    ksf_loop_failed: () => {
      loopRounds++;
      return s.loopBlockAfter && loopRounds >= s.loopBlockAfter ? { action: 'blocked', reason: 'cap', ruling: 'x' } : { action: 'retry', round: loopRounds + 1, setting: { model: 'opus', effort: 'xhigh' } };
    },
    ksf_pr_open: () => ({ pr: 7, url: 'u', headSha: 'abc' }),
    ksf_verdict: () => ({ sha: 'abc' }),
    ksf_risk: () => ({ level: 'low', reasons: [], sha: 'abc' }),
    ksf_ticket_move: () => ({}),
    ksf_ticket_block: () => ({ status: 'Blocked' }),
    ksf_workpad: () => ({ ok: true }),
    ksf_ticket_create: () => ({ number: 99, url: 'u' }),
    ksf_merge_gate: () => s.gate ?? { merged: true, reason: 'merged (risk low)', sha: 'def' },
    ksf_preview: () => ({}),
    ksf_next: (i) =>
      (i.running?.length ?? 0) >= (s.maxParallel ?? 2)
        ? { reason: 'concurrency limit reached' }
        : next.length ? { ticket: next.shift(), reason: 'ok' } : { reason: 'no Todo tickets' },
  };

  const agent = async (prompt: string, opts: any) => {
    agents.push(opts.label);
    if (opts.agentType === 'ksf:ops') {
      const tool = /mcp__plugin_ksf_ksf__(\w+)/.exec(prompt)![1]!;
      const input = JSON.parse(prompt.split('\n')[1]!);
      calls.push({ tool, input });
      const handler = mcp[tool];
      if (!handler || tool === s.failTool) return { ok: false, output: `tool error from ${tool}` };
      return { ok: true, output: JSON.stringify(handler(input)) };
    }
    expect(prompt.startsWith('[ksf:ticket=')).toBe(true); // ledger attribution marker
    if (opts.agentType === 'ksf:architect') return s.plan ?? { verdict: 'ok', areas: ['backend', 'frontend'], plan: '1. do it' };
    if (opts.agentType === 'ksf:qa' && /holdout/.test(opts.label)) return s.holdout ?? { files: ['a'], red: true, manual: [] };
    if (opts.agentType === 'ksf:qa') return qas.length > 1 ? qas.shift() : qas[0];
    if (opts.agentType === 'ksf:reviewer') return reviews.length > 1 ? reviews.shift() : reviews[0];
    return { status: 'DONE', summary: `${opts.label} done` };
  };
  const parallel = async (thunks: (() => Promise<any>)[]) => Promise.all(thunks.map((t) => t().catch(() => null)));
  const fn = new AsyncFunction('agent', 'parallel', 'pipeline', 'phase', 'log', 'args', 'budget', SOURCE);
  const out = await fn(agent, parallel, null, () => {}, (m: string) => logs.push(m), args, { total: null });
  return { out, calls, agents, logs, tools: calls.map((c) => c.tool) };
}

describe('run workflow', () => {
  it('happy path: claim → plan ∥ holdout → build per area → verify → PR → review → risk → QA → merge', async () => {
    const r = await runWorkflow({ ticket: 5 });
    expect(r.out.results).toEqual([{ number: 5, outcome: 'merged', reason: 'merged (risk low)', sha: 'def', risk: 'low' }]);
    expect(r.tools).toEqual(['ksf_claim', 'ksf_verify', 'ksf_holdout_run', 'ksf_pr_open', 'ksf_verdict', 'ksf_risk', 'ksf_ticket_move', 'ksf_verdict', 'ksf_workpad', 'ksf_merge_gate', 'ksf_preview']);
    expect(r.agents.filter((l) => /^(backend|frontend) #5$/.test(l))).toEqual(['backend #5', 'frontend #5']);
  });

  it('intent gap blocks before any code is written', async () => {
    const r = await runWorkflow({ ticket: 3 }, { plan: { verdict: 'intent_gap', areas: [], plan: '', gap: 'AC2 contradicts AC1' } });
    expect(r.out.results[0]).toMatchObject({ outcome: 'blocked', reason: 'intent gap' });
    expect(r.tools).toEqual(['ksf_claim', 'ksf_ticket_block']);
    expect(r.calls[1]!.input.reason).toMatch(/AC2 contradicts AC1/);
  });

  it('verify failure → loop decision → escalated fix → verify again', async () => {
    const r = await runWorkflow({ ticket: 5 }, { verify: [false, true] });
    expect(r.out.results[0].outcome).toBe('merged');
    const lf = r.calls.find((c) => c.tool === 'ksf_loop_failed')!;
    expect(lf.input).toMatchObject({ loop: 'verify_fix' });
    expect(lf.input.signature).toMatch(/FAIL poll.test.ts/);
    expect(r.agents).toContain('fix Verify r2 #5');
  });

  it('exhausted loop ends as blocked (ksf-mcp already moved the ticket)', async () => {
    const r = await runWorkflow({ ticket: 5 }, { verify: [false], loopBlockAfter: 1 });
    expect(r.out.results[0]).toMatchObject({ outcome: 'blocked', reason: 'verify loop exhausted' });
    expect(r.tools.includes('ksf_pr_open')).toBe(false);
  });

  it('review findings → fix → verify → push → re-review with previous findings', async () => {
    const finding = { id: 'missing-validation', severity: 'medium', file: 'server/poll.ts', title: 'no input validation', fix: 'validate' };
    const r = await runWorkflow({ ticket: 5 }, { reviews: [{ findings: [finding], risk_level: 'low', summary: 'x' }, { findings: [], risk_level: 'low', summary: 'fixed' }] });
    expect(r.out.results[0].outcome).toBe('merged');
    const verdicts = r.calls.filter((c) => c.tool === 'ksf_verdict' && c.input.kind === 'review').map((c) => c.input.passed);
    expect(verdicts).toEqual([false, true]);
    expect(r.calls.filter((c) => c.tool === 'ksf_pr_open').length).toBe(2);
    expect(r.agents).toContain('fix Review r2 #5');
  });

  it('low-severity findings do not block the review', async () => {
    const r = await runWorkflow({ ticket: 5 }, { reviews: [{ findings: [{ id: 'naming', severity: 'low', file: 'a', title: 't', fix: 'f' }], risk_level: 'low', summary: 'ok' }] });
    expect(r.calls.find((c) => c.tool === 'ksf_verdict')!.input.passed).toBe(true);
  });

  it('QA failure goes back to In Progress, fix, verify, re-review, then QA again; out-of-scope bugs become tickets', async () => {
    const r = await runWorkflow(
      { ticket: 5 },
      {
        qa: [
          { criteria: [{ id: 'AC1', passed: false, evidence: '500 on empty name' }], bugs: [{ title: 'Footer overlaps', actual: 'a', expected: 'b', steps: 's', severity: 'low' }], summary: 'x' },
          { criteria: [{ id: 'AC1', passed: true, evidence: 'ok' }], bugs: [], summary: 'ok' },
        ],
      },
    );
    expect(r.out.results[0].outcome).toBe('merged');
    expect(r.calls.filter((c) => c.tool === 'ksf_ticket_move').map((c) => c.input.to)).toEqual(['In Test', 'In Progress', 'In Test']);
    const bug = r.calls.find((c) => c.tool === 'ksf_ticket_create')!;
    expect(bug.input.labels).toEqual(['type:bug', 'source:qa', 'priority:P2']);
    expect(r.calls.filter((c) => c.tool === 'ksf_verdict' && c.input.kind === 'review').length).toBe(2);
  });

  it('high risk ends as needs_human_merge without an extra block', async () => {
    const r = await runWorkflow({ ticket: 5 }, { gate: { merged: false, reason: 'risk high needs a human merge (policy low)' } });
    expect(r.out.results[0].outcome).toBe('needs_human_merge');
    expect(r.tools.includes('ksf_ticket_block')).toBe(false);
  });

  it('--all runs tickets from ksf_next until none are left', async () => {
    const r = await runWorkflow({ all: true }, { next: [4, 6] });
    expect(r.out.results.map((x: any) => [x.number, x.outcome])).toEqual([[4, 'merged'], [6, 'merged']]);
    expect(r.logs.some((l) => /nothing to run/.test(l))).toBe(true);
  });

  it('--all keeps up to max_parallel tickets in flight and refills a slot when one finishes', async () => {
    const r = await runWorkflow({ all: true }, { next: [4, 6, 8], maxParallel: 2 });
    expect(r.out.results.map((x: any) => x.number).sort()).toEqual([4, 6, 8]);
    expect(r.logs.some((l) => /running 2 tickets in parallel: #4, #6/.test(l))).toBe(true);
    // #6 was claimed before #4 finished, and nobody ever got the same ticket twice
    const claims = r.calls.filter((c) => c.tool === 'ksf_claim').map((c) => c.input.number);
    expect(claims).toEqual([4, 6, 8]);
    expect(r.calls.findIndex((c) => c.tool === 'ksf_claim' && c.input.number === 6) < r.calls.findIndex((c) => c.tool === 'ksf_merge_gate')).toBe(true);
    // the scheduler tells ksf_next what it is already running
    expect(r.calls.some((c) => c.tool === 'ksf_next' && JSON.stringify(c.input.running) === '[4]')).toBe(true);
  });

  it('unknown areas from the architect fall back to the first configured area', async () => {
    const r = await runWorkflow({ ticket: 5 }, { plan: { verdict: 'ok', areas: ['nope'], plan: 'p' } });
    expect(r.agents).toContain('backend #5');
  });

  it('a tool error blocks the ticket and stops --all', async () => {
    const r = await runWorkflow({ all: true }, { next: [4, 6], failTool: 'ksf_pr_open', maxParallel: 1 });
    expect(r.out.results).toEqual([{ number: 4, outcome: 'error', reason: 'ksf_pr_open: tool error from ksf_pr_open' }]);
    expect(r.tools.at(-1)).toBe('ksf_ticket_block');
  });
});
