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
CREATE TABLE IF NOT EXISTS projects (
  repo TEXT PRIMARY KEY, name TEXT, root TEXT, staging_url TEXT, production_url TEXT, board_url TEXT, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, repo TEXT NOT NULL, number INTEGER, kind TEXT NOT NULL, message TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS agents (
  agent_id TEXT PRIMARY KEY, repo TEXT NOT NULL, number INTEGER, role TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT, hint TEXT);
CREATE INDEX IF NOT EXISTS events_repo ON events(repo, id);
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
    // v0.1 migration: loop attempts are archived on re-claim instead of deleted (retro needs the history)
    const cols = (this.db.prepare('PRAGMA table_info(loop_attempts)').all() as { name: string }[]).map((c) => c.name);
    if (!cols.includes('archived')) this.db.exec('ALTER TABLE loop_attempts ADD COLUMN archived INTEGER NOT NULL DEFAULT 0');
    const tcols = (this.db.prepare('PRAGMA table_info(tickets)').all() as { name: string }[]).map((c) => c.name);
    if (!tcols.includes('title')) this.db.exec('ALTER TABLE tickets ADD COLUMN title TEXT');
  }

  /** A subagent started (SubagentStart hook). The ticket is often unknown yet — see setAgentTicket. */
  agentStarted(a: { agentId: string; repo: string; role: string; number?: number; hint?: string }): void {
    this.db
      .prepare('INSERT INTO agents (agent_id, repo, number, role, started_at, hint) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(agent_id) DO NOTHING')
      .run(a.agentId, a.repo, a.number ?? null, a.role, new Date().toISOString(), a.hint ?? null);
  }

  agentFinished(agentId: string, number?: number): void {
    this.db.prepare('UPDATE agents SET ended_at = ?, number = COALESCE(number, ?) WHERE agent_id = ? AND ended_at IS NULL').run(new Date().toISOString(), number ?? null, agentId);
  }

  setAgentTicket(agentId: string, number: number): void {
    this.db.prepare('UPDATE agents SET number = ? WHERE agent_id = ? AND number IS NULL').run(number, agentId);
  }

  /** Agents working right now (started, not finished, and not older than maxAgeMs — a crashed agent never reports back). */
  runningAgents(maxAgeMs = 3 * 3600_000): { agent_id: string; repo: string; number: number | null; role: string; started_at: string; hint: string | null }[] {
    return this.db
      .prepare('SELECT agent_id, repo, number, role, started_at, hint FROM agents WHERE ended_at IS NULL AND started_at > ? ORDER BY started_at')
      .all(new Date(Date.now() - maxAgeMs).toISOString()) as any;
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
    return this.db.prepare('SELECT round, signature FROM loop_attempts WHERE repo = ? AND number = ? AND loop = ? AND archived = 0 ORDER BY id').all(repo, number, loop) as any;
  }

  resetAttempts(repo: string, number: number, loop?: string): void {
    if (loop) this.db.prepare('UPDATE loop_attempts SET archived = 1 WHERE repo = ? AND number = ? AND loop = ?').run(repo, number, loop);
    else this.db.prepare('UPDATE loop_attempts SET archived = 1 WHERE repo = ? AND number = ?').run(repo, number);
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

  /** Everything the retro analyses, for one repo since a timestamp (ISO). */
  retroRows(repo: string, since: string) {
    const q = (sql: string) => this.db.prepare(sql).all(repo, since) as any[];
    return {
      attempts: q('SELECT number, loop, round, signature, at FROM loop_attempts WHERE repo = ? AND at >= ? ORDER BY id'),
      transitions: q('SELECT number, from_status, to_status, actor, reason, at FROM transitions WHERE repo = ? AND at >= ? ORDER BY id'),
      verdicts: q('SELECT number, kind, passed, summary, at FROM verdicts WHERE repo = ? AND at >= ? ORDER BY id'),
      usage: q(`SELECT number, role, model, ROUND(SUM(cost_usd), 4) cost_usd, SUM(duration_ms) duration_ms, COUNT(DISTINCT agent_id) agents
                FROM ledger WHERE repo = ? AND at >= ? GROUP BY number, role, model`),
    };
  }

  upsertProject(p: { repo: string; name: string; root: string; staging_url: string | null; production_url: string | null; board_url?: string | null }): void {
    this.db
      .prepare(`INSERT INTO projects (repo, name, root, staging_url, production_url, board_url, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(repo) DO UPDATE SET name = excluded.name, root = excluded.root, staging_url = excluded.staging_url,
          production_url = excluded.production_url, board_url = COALESCE(excluded.board_url, projects.board_url), updated_at = excluded.updated_at`)
      .run(p.repo, p.name, p.root, p.staging_url, p.production_url, p.board_url ?? null, new Date().toISOString());
  }

  /** Every registered KSF project on this machine (for deploy suggestions in /ksf:new). */
  projects(): { repo: string; name: string; root: string; staging_url: string | null; production_url: string | null }[] {
    return this.db.prepare('SELECT repo, name, root, staging_url, production_url FROM projects ORDER BY updated_at DESC').all() as any;
  }

  /** Activity feed line (workpad log, agent finished, …) — what KSF Control streams live. */
  recordEvent(repo: string, number: number | undefined, kind: string, message: string): void {
    this.db.prepare('INSERT INTO events (repo, number, kind, message, at) VALUES (?, ?, ?, ?, ?)').run(repo, number ?? null, kind, message, new Date().toISOString());
  }

  /** Cheap change detector for live updates: changes whenever any table KSF Control reads changes. */
  version(): string {
    const r = this.db.prepare(`SELECT (SELECT COALESCE(MAX(id), 0) FROM transitions) t, (SELECT COALESCE(MAX(id), 0) FROM events) e,
      (SELECT COALESCE(MAX(at), '') FROM ledger) l, (SELECT COALESCE(MAX(id), 0) FROM loop_attempts) a, (SELECT COALESCE(MAX(updated_at), '') FROM projects) p,
      (SELECT COUNT(*) || ':' || COALESCE(MAX(started_at), '') || ':' || COALESCE(MAX(ended_at), '') || ':' || COUNT(number) FROM agents) g`).get() as any;
    return `${r.t}.${r.e}.${r.l}.${r.a}.${r.p}.${r.g}`;
  }

  /** Everything KSF Control shows, across all projects on this machine. */
  dashboard() {
    const all = (sql: string, ...a: any[]) => this.db.prepare(sql).all(...a) as any[];
    const repos = all('SELECT repo FROM transitions UNION SELECT repo FROM ledger UNION SELECT repo FROM projects ORDER BY repo').map((r) => r.repo as string);
    const projects = all('SELECT repo, name, staging_url, production_url, board_url, updated_at FROM projects');
    const events = all(`SELECT repo, number, kind, message, at FROM (SELECT * FROM events ORDER BY id DESC LIMIT 400) ORDER BY id`);
    const transitionsFeed = all(`SELECT repo, number, from_status, to_status, actor, reason, at FROM (SELECT * FROM transitions ORDER BY id DESC LIMIT 400) ORDER BY id`);
    const tickets = all(`
      WITH last AS (SELECT repo, number, to_status, MAX(id) id FROM transitions GROUP BY repo, number),
           first AS (SELECT repo, number, MIN(at) created FROM transitions GROUP BY repo, number),
           done AS (SELECT repo, number, MIN(at) done_at FROM transitions WHERE to_status = 'Done' GROUP BY repo, number),
           blocked AS (SELECT repo, number, COUNT(*) n FROM transitions WHERE to_status = 'Blocked' GROUP BY repo, number),
           cost AS (SELECT repo, number, SUM(cost_usd) cost, SUM(duration_ms) ms FROM ledger WHERE number IS NOT NULL GROUP BY repo, number),
           loops AS (SELECT repo, number, COUNT(*) n FROM loop_attempts GROUP BY repo, number)
      SELECT f.repo, f.number, t.title, s.status, f.created, d.done_at,
             COALESCE(c.cost, 0) cost_usd, COALESCE(c.ms, 0) agent_ms, COALESCE(l.n, 0) fix_rounds, COALESCE(b.n, 0) blocks
      FROM first f
      JOIN (SELECT l.repo, l.number, tr.to_status status FROM last l JOIN transitions tr ON tr.id = l.id) s ON s.repo = f.repo AND s.number = f.number
      LEFT JOIN tickets t ON t.repo = f.repo AND t.number = f.number
      LEFT JOIN done d ON d.repo = f.repo AND d.number = f.number
      LEFT JOIN blocked b ON b.repo = f.repo AND b.number = f.number
      LEFT JOIN cost c ON c.repo = f.repo AND c.number = f.number
      LEFT JOIN loops l ON l.repo = f.repo AND l.number = f.number
      ORDER BY f.created DESC`);
    const usage = all(`SELECT repo, role, model, ROUND(SUM(cost_usd), 4) cost_usd, SUM(duration_ms) agent_ms,
                              SUM(input + output + cache_read + cache_write) tokens, COUNT(DISTINCT agent_id) agents
                       FROM ledger GROUP BY repo, role, model`);
    const daily = all(`SELECT repo, substr(at, 1, 10) day, ROUND(SUM(cost_usd), 4) cost_usd FROM ledger GROUP BY repo, day ORDER BY day`);
    const agents = this.runningAgents().map(({ hint: _hint, ...a }) => a);
    return { repos, projects, tickets, usage, daily, events, transitions: transitionsFeed, agents };
  }

  ticketCost(repo: string, number: number): number {
    const r = this.db.prepare('SELECT COALESCE(SUM(cost_usd), 0) c FROM ledger WHERE repo = ? AND number = ?').get(repo, number) as any;
    return r.c;
  }
}
