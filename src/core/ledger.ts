/**
 * Cost & time ledger. Parses a subagent transcript (JSONL) into usage per model and prices it.
 * Streaming writes the same assistant message several times, so usage is deduplicated by message id.
 */
import { priceFor, type KsfConfig } from './config.ts';

export interface ModelUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  costUsd: number;
  /** false when the model has no known price (cost then excludes it). */
  priced: boolean;
}

export interface TranscriptUsage {
  byModel: Record<string, ModelUsage>;
  totalCostUsd: number;
  totalTokens: number;
  messages: number;
  startedAt?: string;
  endedAt?: string;
  durationMs: number;
  /** Ticket from the `[ksf:ticket=N]` marker the pipeline puts at the start of every agent prompt. */
  ticket?: number;
}

/** Marker the run workflow prefixes to every agent prompt so the ledger can attribute cost. */
export const TICKET_MARKER = (n: number) => `[ksf:ticket=${n}]`;
const TICKET_MARKER_RE = /\[ksf:ticket=(\d+)\]/;

interface RawUsage {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number };
}

export function parseTranscript(jsonl: string, config?: Pick<KsfConfig, 'pricing'>): TranscriptUsage {
  const latest = new Map<string, { model: string; usage: RawUsage }>();
  let first: string | undefined;
  let last: string | undefined;
  let ticket: number | undefined;
  for (const line of jsonl.split('\n')) {
    if (!line.trim()) continue;
    let row: any;
    try {
      row = JSON.parse(line);
    } catch {
      continue; // a partially written trailing line must not break accounting
    }
    if (typeof row.timestamp === 'string') {
      if (!first || row.timestamp < first) first = row.timestamp;
      if (!last || row.timestamp > last) last = row.timestamp;
    }
    const msg = row.message;
    if (ticket === undefined && row.type === 'user') {
      const content = typeof msg?.content === 'string' ? msg.content : Array.isArray(msg?.content) ? msg.content.map((c: any) => c?.text ?? '').join('\n') : '';
      const m = TICKET_MARKER_RE.exec(content.slice(0, 2000));
      if (m) ticket = Number(m[1]);
    }
    if (row.type !== 'assistant' || !msg?.usage || !msg.model) continue;
    const id: string = msg.id ?? `${row.uuid ?? latest.size}`;
    const prev = latest.get(id);
    // keep the most complete copy of the message (largest output count)
    if (!prev || (msg.usage.output_tokens ?? 0) >= (prev.usage.output_tokens ?? 0)) latest.set(id, { model: msg.model, usage: msg.usage });
  }

  const byModel: Record<string, ModelUsage> = {};
  for (const { model, usage } of latest.values()) {
    const m = (byModel[model] ??= { input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, costUsd: 0, priced: true });
    const w1h = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
    const w5m = usage.cache_creation?.ephemeral_5m_input_tokens ?? Math.max(0, (usage.cache_creation_input_tokens ?? 0) - w1h);
    m.input += usage.input_tokens ?? 0;
    m.output += usage.output_tokens ?? 0;
    m.cacheRead += usage.cache_read_input_tokens ?? 0;
    m.cacheWrite5m += w5m;
    m.cacheWrite1h += w1h;
  }
  let totalCostUsd = 0;
  let totalTokens = 0;
  for (const [model, m] of Object.entries(byModel)) {
    const p = priceFor(config, model);
    if (p) {
      m.costUsd = (m.input * p.input + m.output * p.output + m.cacheRead * p.cache_read + m.cacheWrite5m * p.cache_write_5m + m.cacheWrite1h * p.cache_write_1h) / 1e6;
    } else {
      m.priced = false;
    }
    totalCostUsd += m.costUsd;
    totalTokens += m.input + m.output + m.cacheRead + m.cacheWrite5m + m.cacheWrite1h;
  }
  const durationMs = first && last ? Date.parse(last) - Date.parse(first) : 0;
  return { byModel, totalCostUsd, totalTokens, messages: latest.size, startedAt: first, endedAt: last, durationMs, ticket };
}

/**
 * Derive the ticket number from a worktree path (`…/.ksf/wt/12`) or a branch (`ksf/12-login`).
 * Returns undefined when the work is not tied to a ticket.
 */
export function ticketFromContext(ctx: { cwd?: string; branch?: string }): number | undefined {
  const fromPath = ctx.cwd && /[\\/]\.ksf[\\/]wt[\\/](\d+)(?:[\\/]|$)/.exec(ctx.cwd);
  if (fromPath) return Number(fromPath[1]);
  const fromBranch = ctx.branch && /^ksf\/(\d+)(?:-|$)/.exec(ctx.branch);
  if (fromBranch) return Number(fromBranch[1]);
  return undefined;
}

/** Map a Claude Code agent type (`ksf:backend`, `ksf:qa`, …) to a ledger role. */
export function roleFromAgentType(agentType: string): string {
  const name = agentType.includes(':') ? agentType.split(':').pop()! : agentType;
  return name || 'main';
}
