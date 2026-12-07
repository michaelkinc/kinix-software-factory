/**
 * Retro analysis: find RECURRING problems in the factory's own records and price them.
 * Input rows come from the store; output is what the chief turns into one proposed action per problem.
 */

export interface RetroRows {
  attempts: { number: number; loop: string; round: number; signature: string; at: string }[];
  transitions: { number: number; from_status: string | null; to_status: string; actor: string; reason: string | null; at: string }[];
  verdicts: { number: number; kind: string; passed: number; summary: string | null; at: string }[];
  usage: { number: number | null; role: string; model: string; cost_usd: number; duration_ms: number; agents: number }[];
}

export interface Problem {
  kind: 'review_finding' | 'qa_failure' | 'verify_failure' | 'block_reason' | 'escalation';
  key: string;
  tickets: number[];
  occurrences: number;
  /** cost of the fix rounds on the affected tickets — an upper bound of what the problem cost */
  roundsCostUsd: number;
}

export interface RetroReport {
  since: string;
  tickets: number;
  done: number;
  blocked: number;
  firstTimeRight: number;
  totalCostUsd: number;
  costByRole: Record<string, number>;
  mostExpensive: { number: number; costUsd: number }[];
  problems: Problem[];
}

/** Review verdict summaries look like "2 finding(s): missing-validation, sql-injection". */
function findingIds(summary: string | null): string[] {
  const m = summary && /finding\(s\):\s*(.+)$/.exec(summary);
  return m ? m[1]!.split(',').map((s) => s.trim()).filter(Boolean) : [];
}

function qaFailures(summary: string | null): string[] {
  const m = summary && /^failed:\s*(.+)$/.exec(summary);
  return m ? m[1]!.split(',').map((s) => s.trim()).filter(Boolean) : [];
}

/** Normalize a block reason to its first line without numbers, so equal causes group together. */
function reasonKey(reason: string | null): string {
  return (reason ?? 'no reason').split('\n')[0]!.replace(/\*\*/g, '').replace(/#\d+/g, '#N').replace(/\$?\d+(\.\d+)?/g, 'N').slice(0, 120).trim();
}

export function analyseRetro(rows: RetroRows, since: string): RetroReport {
  const tickets = new Set<number>();
  rows.transitions.forEach((t) => tickets.add(t.number));
  rows.usage.forEach((u) => u.number != null && tickets.add(u.number));

  const costOf = new Map<number, number>();
  const costByRole: Record<string, number> = {};
  let totalCostUsd = 0;
  for (const u of rows.usage) {
    totalCostUsd += u.cost_usd;
    costByRole[u.role] = (costByRole[u.role] ?? 0) + u.cost_usd;
    if (u.number != null) costOf.set(u.number, (costOf.get(u.number) ?? 0) + u.cost_usd);
  }
  const rounds = new Map<number, number>();
  rows.attempts.forEach((a) => rounds.set(a.number, (rounds.get(a.number) ?? 0) + 1));
  // share of a ticket's cost that went into fix rounds: rounds / (rounds + 1)
  const roundsCost = (n: number) => ((costOf.get(n) ?? 0) * (rounds.get(n) ?? 0)) / ((rounds.get(n) ?? 0) + 1);

  const groups = new Map<string, Problem>();
  const add = (kind: Problem['kind'], key: string, n: number) => {
    const id = `${kind}:${key}`;
    const p = groups.get(id) ?? { kind, key, tickets: [], occurrences: 0, roundsCostUsd: 0 };
    p.occurrences++;
    if (!p.tickets.includes(n)) p.tickets.push(n);
    groups.set(id, p);
  };
  for (const v of rows.verdicts) {
    if (v.passed) continue;
    if (v.kind === 'review') findingIds(v.summary).forEach((id) => add('review_finding', id, v.number));
    if (v.kind === 'qa') qaFailures(v.summary).forEach(() => add('qa_failure', 'acceptance criterion failed on preview', v.number));
  }
  for (const a of rows.attempts) {
    if (a.loop === 'verify_fix') add('verify_failure', a.signature.split(' | ')[0]!.slice(0, 120), a.number);
    if (a.round >= 2) add('escalation', a.loop, a.number);
  }
  for (const t of rows.transitions) if (t.to_status === 'Blocked') add('block_reason', reasonKey(t.reason), t.number);

  const problems = [...groups.values()]
    .map((p) => ({ ...p, roundsCostUsd: Math.round(p.tickets.reduce((s, n) => s + roundsCost(n), 0) * 100) / 100 }))
    // recurring = seen on 2+ tickets, or blocking at all (a block always cost the human time)
    .filter((p) => p.tickets.length >= 2 || p.kind === 'block_reason')
    .sort((a, b) => b.tickets.length - a.tickets.length || b.roundsCostUsd - a.roundsCostUsd);

  const lastStatus = new Map<number, string>();
  rows.transitions.forEach((t) => lastStatus.set(t.number, t.to_status));
  const done = [...lastStatus.values()].filter((s) => s === 'Done').length;
  const everBlocked = new Set(rows.transitions.filter((t) => t.to_status === 'Blocked').map((t) => t.number));
  const firstTimeRight = [...lastStatus.entries()].filter(([n, s]) => s === 'Done' && !rounds.get(n) && !everBlocked.has(n)).length;

  return {
    since,
    tickets: tickets.size,
    done,
    blocked: [...lastStatus.values()].filter((s) => s === 'Blocked').length,
    firstTimeRight,
    totalCostUsd: Math.round(totalCostUsd * 100) / 100,
    costByRole: Object.fromEntries(Object.entries(costByRole).map(([k, v]) => [k, Math.round(v * 100) / 100])),
    mostExpensive: [...costOf.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([number, c]) => ({ number, costUsd: Math.round(c * 100) / 100 })),
    problems,
  };
}
