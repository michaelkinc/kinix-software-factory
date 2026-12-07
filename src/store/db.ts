/**
 * Local factory state: ~/.ksf/ksf.db (SQLite, built into Node). Holds what GitHub cannot:
 * loop counters, acceptance-criteria hashes, transition timestamps and the cost ledger.
 * Board status itself always comes from GitHub.
 */
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function ksfHome(): string {
  return process.env.KSF_HOME ?? join(homedir(), '.ksf');
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tickets (
  repo TEXT NOT NULL, number INTEGER NOT NULL,
  ac_hash TEXT, approved_at TEXT, claimed_at TEXT, worktree TEXT, branch TEXT, pr INTEGER, size TEXT,
  PRIMARY KEY (repo, number));
CREATE TABLE IF NOT EXISTS transitions (
  id INTEGER PRIMARY KEY, repo TEXT NOT NULL, number INTEGER NOT NULL,
  from_status TEXT, to_status TEXT NOT NULL, actor TEXT NOT NULL, reason TEXT, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS loop_attempts (
  id INTEGER PRIMARY KEY, repo TEXT NOT NULL, number INTEGER NOT NULL, loop TEXT NOT NULL,
  round INTEGER NOT NULL, signature TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY, repo TEXT NOT NULL, number INTEGER, role TEXT NOT NULL, agent_id TEXT,
  model TEXT NOT NULL, input INTEGER, output INTEGER, cache_read INTEGER, cache_write INTEGER,
  cost_usd REAL, priced INTEGER, started_at TEXT, ended_at TEXT, duration_ms INTEGER, at TEXT NOT NULL,
  UNIQUE (agent_id, model));
CREATE TABLE IF NOT EXISTS verdicts (
  id INTEGER PRIMARY KEY, repo TEXT NOT NULL, number INTEGER NOT NULL, kind TEXT NOT NULL,
  sha TEXT NOT NULL, passed INTEGER NOT NULL, summary TEXT, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ledger_ticket ON ledger(repo, number);
CREATE INDEX IF NOT EXISTS transitions_ticket ON transitions(repo, number);
`;

export class Store {
  readonly db: DatabaseSync;
  constructor(path = join(ksfHome(), 'ksf.db')) {
    if (path !== ':memory:') mkdirSync(join(path, '..'), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec(SCHEMA);
  }

  ticket(repo: string, number: number): Record<string, any> | undefined {
    return this.db.prepare('SELECT * FROM tickets WHERE repo = ? AND number = ?').get(repo, number) as any;
  }

  upsertTicket(repo: string, number: number, fields: Record<string, string | number | null>): void {
    const cols = Object.keys(fields);
    const sql = `INSERT INTO tickets (repo, number${cols.map((c) => `, ${c}`).join('')}) VALUES (?, ?${cols.map(() => ', ?').join('')})
      ON CONFLICT(repo, number) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(', ') || 'repo = repo'}`;
    this.db.prepare(sql).run(repo, number, ...cols.map((c) => fields[c] ?? null));
  }

  recordTransition(repo: string, number: number, from: string | undefined, to: string, actor: string, reason: string, at = new Date().toISOString()): void {
    this.db.prepare('INSERT INTO transitions (repo, number, from_status, to_status, actor, reason, at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(repo, number, from ?? null, to, actor, reason, at);
  }

  transitions(repo: string, number: number): { from_status: string | null; to_status: string; actor: string; reason: string; at: string }[] {
    return this.db.prepare('SELECT from_status, to_status, actor, reason, at FROM transitions WHERE repo = ? AND number = ? ORDER BY id').all(repo, number) as any;
  }

  recordAttempt(repo: string, number: number, loop: string, round: number, signature: string): void {
    this.db.prepare('INSERT INTO loop_attempts (repo, number, loop, round, signature, at) VALUES (?, ?, ?, ?, ?, ?)').run(repo, number, loop, round, signature, new Date().toISOString());
  }

  attempts(repo: string, number: number, loop: string): { round: number; signature: string }[] {
    return this.db.prepare('SELECT round, signature FROM loop_attempts WHERE repo = ? AND number = ? AND loop = ? ORDER BY id').all(repo, number, loop) as any;
  }

  resetAttempts(repo: string, number: number, loop?: string): void {
    if (loop) this.db.prepare('DELETE FROM loop_attempts WHERE repo = ? AND number = ? AND loop = ?').run(repo, number, loop);
    else this.db.prepare('DELETE FROM loop_attempts WHERE repo = ? AND number = ?').run(repo, number);
  }

  recordUsage(row: {
    repo: string; number?: number; role: string; agentId: string; model: string;
    input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number; priced: boolean;
    startedAt?: string; endedAt?: string; durationMs: number;
  }): void {
    this.db
      .prepare(
        `INSERT INTO ledger (repo, number, role, agent_id, model, input, output, cache_read, cache_write, cost_usd, priced, started_at, ended_at, duration_ms, at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(agent_id, model) DO UPDATE SET input = excluded.input, output = excluded.output, cache_read = excluded.cache_read,
           cache_write = excluded.cache_write, cost_usd = excluded.cost_usd, ended_at = excluded.ended_at, duration_ms = excluded.duration_ms`,
      )
      .run(row.repo, row.number ?? null, row.role, row.agentId, row.model, row.input, row.output, row.cacheRead, row.cacheWrite, row.costUsd, row.priced ? 1 : 0, row.startedAt ?? null, row.endedAt ?? null, row.durationMs, new Date().toISOString());
  }

  /** Per-role totals for one ticket (or the whole repo when number is undefined). */
  usageByRole(repo: string, number?: number): { role: string; model: string; agents: number; tokens: number; cost_usd: number; duration_ms: number }[] {
    const where = number === undefined ? 'repo = ?' : 'repo = ? AND number = ?';
    const args = number === undefined ? [repo] : [repo, number];
    return this.db
      .prepare(
        `SELECT role, model, COUNT(DISTINCT agent_id) agents, SUM(input + output + cache_read + cache_write) tokens,
                ROUND(SUM(cost_usd), 4) cost_usd, SUM(duration_ms) duration_ms
         FROM ledger WHERE ${where} GROUP BY role, model ORDER BY cost_usd DESC`,
      )
      .all(...args) as any;
  }

  recordVerdict(repo: string, number: number, kind: 'review' | 'qa', sha: string, passed: boolean, summary: string): void {
    this.db.prepare('INSERT INTO verdicts (repo, number, kind, sha, passed, summary, at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(repo, number, kind, sha, passed ? 1 : 0, summary, new Date().toISOString());
  }

  /** Latest verdict of a kind for a ticket. */
  verdict(repo: string, number: number, kind: 'review' | 'qa'): { sha: string; passed: boolean; summary: string } | undefined {
    const r = this.db.prepare('SELECT sha, passed, summary FROM verdicts WHERE repo = ? AND number = ? AND kind = ? ORDER BY id DESC LIMIT 1').get(repo, number, kind) as any;
    return r ? { sha: r.sha, passed: r.passed === 1, summary: r.summary } : undefined;
  }

  ticketCost(repo: string, number: number): number {
    const r = this.db.prepare('SELECT COALESCE(SUM(cost_usd), 0) c FROM ledger WHERE repo = ? AND number = ?').get(repo, number) as any;
    return r.c;
  }
}
