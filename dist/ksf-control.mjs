#!/usr/bin/env node
import { createRequire as __ksfCreateRequire } from 'node:module'; const require = __ksfCreateRequire(import.meta.url);
import{execFile as C}from"node:child_process";import{randomBytes as D,timingSafeEqual as U}from"node:crypto";import{chmodSync as M,existsSync as v,mkdirSync as F,readdirSync as X,readFileSync as y,writeFileSync as j}from"node:fs";import{homedir as B}from"node:os";import{createServer as P}from"node:http";import{join as c}from"node:path";import{promisify as Y}from"node:util";import{mkdirSync as L}from"node:fs";import{homedir as _}from"node:os";import{join as h}from"node:path";import{DatabaseSync as w}from"node:sqlite";function I(){return process.env.KSF_HOME??h(_(),".ksf")}var A=`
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
`,p=class{db;constructor(e=h(I(),"ksf.db")){e!==":memory:"&&L(h(e,".."),{recursive:!0}),this.db=new w(e),this.db.exec("PRAGMA journal_mode = WAL;"),this.db.exec(A),this.db.prepare("PRAGMA table_info(loop_attempts)").all().map(s=>s.name).includes("archived")||this.db.exec("ALTER TABLE loop_attempts ADD COLUMN archived INTEGER NOT NULL DEFAULT 0"),this.db.prepare("PRAGMA table_info(tickets)").all().map(s=>s.name).includes("title")||this.db.exec("ALTER TABLE tickets ADD COLUMN title TEXT")}agentStarted(e){this.db.prepare("INSERT INTO agents (agent_id, repo, number, role, started_at, hint) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(agent_id) DO NOTHING").run(e.agentId,e.repo,e.number??null,e.role,new Date().toISOString(),e.hint??null)}agentFinished(e,t){this.db.prepare("UPDATE agents SET ended_at = ?, number = COALESCE(number, ?) WHERE agent_id = ? AND ended_at IS NULL").run(new Date().toISOString(),t??null,e)}setAgentTicket(e,t){this.db.prepare("UPDATE agents SET number = ? WHERE agent_id = ? AND number IS NULL").run(t,e)}runningAgents(e=3*36e5){return this.db.prepare("SELECT agent_id, repo, number, role, started_at, hint FROM agents WHERE ended_at IS NULL AND started_at > ? ORDER BY started_at").all(new Date(Date.now()-e).toISOString())}ticket(e,t){return this.db.prepare("SELECT * FROM tickets WHERE repo = ? AND number = ?").get(e,t)}upsertTicket(e,t,n){let s=Object.keys(n),a=`INSERT INTO tickets (repo, number${s.map(o=>`, ${o}`).join("")}) VALUES (?, ?${s.map(()=>", ?").join("")})
      ON CONFLICT(repo, number) DO UPDATE SET ${s.map(o=>`${o} = excluded.${o}`).join(", ")||"repo = repo"}`;this.db.prepare(a).run(e,t,...s.map(o=>n[o]??null))}recordTransition(e,t,n,s,a,o,g=new Date().toISOString()){this.db.prepare("INSERT INTO transitions (repo, number, from_status, to_status, actor, reason, at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(e,t,n??null,s,a,o,g)}transitions(e,t){return this.db.prepare("SELECT from_status, to_status, actor, reason, at FROM transitions WHERE repo = ? AND number = ? ORDER BY id").all(e,t)}recordAttempt(e,t,n,s,a){this.db.prepare("INSERT INTO loop_attempts (repo, number, loop, round, signature, at) VALUES (?, ?, ?, ?, ?, ?)").run(e,t,n,s,a,new Date().toISOString())}attempts(e,t,n){return this.db.prepare("SELECT round, signature FROM loop_attempts WHERE repo = ? AND number = ? AND loop = ? AND archived = 0 ORDER BY id").all(e,t,n)}resetAttempts(e,t,n){n?this.db.prepare("UPDATE loop_attempts SET archived = 1 WHERE repo = ? AND number = ? AND loop = ?").run(e,t,n):this.db.prepare("UPDATE loop_attempts SET archived = 1 WHERE repo = ? AND number = ?").run(e,t)}recordUsage(e){this.db.prepare(`INSERT INTO ledger (repo, number, role, agent_id, model, input, output, cache_read, cache_write, cost_usd, priced, started_at, ended_at, duration_ms, at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(agent_id, model) DO UPDATE SET input = excluded.input, output = excluded.output, cache_read = excluded.cache_read,
           cache_write = excluded.cache_write, cost_usd = excluded.cost_usd, ended_at = excluded.ended_at, duration_ms = excluded.duration_ms`).run(e.repo,e.number??null,e.role,e.agentId,e.model,e.input,e.output,e.cacheRead,e.cacheWrite,e.costUsd,e.priced?1:0,e.startedAt??null,e.endedAt??null,e.durationMs,new Date().toISOString())}usageByRole(e,t){let n=t===void 0?"repo = ?":"repo = ? AND number = ?",s=t===void 0?[e]:[e,t];return this.db.prepare(`SELECT role, model, COUNT(DISTINCT agent_id) agents, SUM(input + output + cache_read + cache_write) tokens,
                ROUND(SUM(cost_usd), 4) cost_usd, SUM(duration_ms) duration_ms
         FROM ledger WHERE ${n} GROUP BY role, model ORDER BY cost_usd DESC`).all(...s)}recordVerdict(e,t,n,s,a,o){this.db.prepare("INSERT INTO verdicts (repo, number, kind, sha, passed, summary, at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(e,t,n,s,a?1:0,o,new Date().toISOString())}verdict(e,t,n){let s=this.db.prepare("SELECT sha, passed, summary FROM verdicts WHERE repo = ? AND number = ? AND kind = ? ORDER BY id DESC LIMIT 1").get(e,t,n);return s?{sha:s.sha,passed:s.passed===1,summary:s.summary}:void 0}retroRows(e,t){let n=s=>this.db.prepare(s).all(e,t);return{attempts:n("SELECT number, loop, round, signature, at FROM loop_attempts WHERE repo = ? AND at >= ? ORDER BY id"),transitions:n("SELECT number, from_status, to_status, actor, reason, at FROM transitions WHERE repo = ? AND at >= ? ORDER BY id"),verdicts:n("SELECT number, kind, passed, summary, at FROM verdicts WHERE repo = ? AND at >= ? ORDER BY id"),usage:n(`SELECT number, role, model, ROUND(SUM(cost_usd), 4) cost_usd, SUM(duration_ms) duration_ms, COUNT(DISTINCT agent_id) agents
                FROM ledger WHERE repo = ? AND at >= ? GROUP BY number, role, model`)}}upsertProject(e){this.db.prepare(`INSERT INTO projects (repo, name, root, staging_url, production_url, board_url, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(repo) DO UPDATE SET name = excluded.name, root = excluded.root, staging_url = excluded.staging_url,
          production_url = excluded.production_url, board_url = COALESCE(excluded.board_url, projects.board_url), updated_at = excluded.updated_at`).run(e.repo,e.name,e.root,e.staging_url,e.production_url,e.board_url??null,new Date().toISOString())}projects(){return this.db.prepare("SELECT repo, name, root, staging_url, production_url FROM projects ORDER BY updated_at DESC").all()}recordEvent(e,t,n,s){this.db.prepare("INSERT INTO events (repo, number, kind, message, at) VALUES (?, ?, ?, ?, ?)").run(e,t??null,n,s,new Date().toISOString())}version(){let e=this.db.prepare(`SELECT (SELECT COALESCE(MAX(id), 0) FROM transitions) t, (SELECT COALESCE(MAX(id), 0) FROM events) e,
      (SELECT COALESCE(MAX(at), '') FROM ledger) l, (SELECT COALESCE(MAX(id), 0) FROM loop_attempts) a, (SELECT COALESCE(MAX(updated_at), '') FROM projects) p,
      (SELECT COUNT(*) || ':' || COALESCE(MAX(started_at), '') || ':' || COALESCE(MAX(ended_at), '') || ':' || COUNT(number) FROM agents) g`).get();return`${e.t}.${e.e}.${e.l}.${e.a}.${e.p}.${e.g}`}dashboard(){let e=(l,...m)=>this.db.prepare(l).all(...m),t=e("SELECT repo FROM transitions UNION SELECT repo FROM ledger UNION SELECT repo FROM projects ORDER BY repo").map(l=>l.repo),n=e("SELECT repo, name, staging_url, production_url, board_url, updated_at FROM projects"),s=e("SELECT repo, number, kind, message, at FROM (SELECT * FROM events ORDER BY id DESC LIMIT 400) ORDER BY id"),a=e("SELECT repo, number, from_status, to_status, actor, reason, at FROM (SELECT * FROM transitions ORDER BY id DESC LIMIT 400) ORDER BY id"),o=e(`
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
      ORDER BY f.created DESC`),g=e(`SELECT repo, role, model, ROUND(SUM(cost_usd), 4) cost_usd, SUM(duration_ms) agent_ms,
                              SUM(input + output + cache_read + cache_write) tokens, COUNT(DISTINCT agent_id) agents
                       FROM ledger GROUP BY repo, role, model`),O=e("SELECT repo, substr(at, 1, 10) day, ROUND(SUM(cost_usd), 4) cost_usd FROM ledger GROUP BY repo, day ORDER BY day"),R=this.runningAgents().map(({hint:l,...m})=>m);return{repos:t,projects:n,tickets:o,usage:g,daily:O,events:s,transitions:a,agents:R}}ticketCost(e,t){return this.db.prepare("SELECT COALESCE(SUM(cost_usd), 0) c FROM ledger WHERE repo = ? AND number = ?").get(e,t).c}};var x=`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>KSF Control</title>
<style>
:root {
  color-scheme: light;
  --surface-0: #f6f6f4; --surface-1: #ffffff; --border: #e3e3e0;
  --text-primary: #191919; --text-secondary: #666666; --grid: #ececea;
  --series-1: #257de0; --series-1-hover: #1b64be;
  --good: #008a17; --warning: #b77900; --critical: #d03b3c;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --surface-0: #111111; --surface-1: #191919; --border: #2c2c2c;
    --text-primary: #efefef; --text-secondary: #9c9c9c; --grid: #262626;
    --series-1: #338ced; --series-1-hover: #6aabf1;
    --good: #0aac23; --warning: #d28e05; --critical: #eb6263;
  }
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --surface-0: #111111; --surface-1: #191919; --border: #2c2c2c;
  --text-primary: #efefef; --text-secondary: #9c9c9c; --grid: #262626;
  --series-1: #338ced; --series-1-hover: #6aabf1;
  --good: #0aac23; --warning: #d28e05; --critical: #eb6263;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--surface-0); color: var(--text-primary); font: 14px/1.45 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
header { display: flex; align-items: center; gap: 16px; padding: 16px 24px; border-bottom: 1px solid var(--border); background: var(--surface-1); flex-wrap: wrap; }
header h1 { font-size: 17px; margin: 0; letter-spacing: -0.01em; }
header .sub { color: var(--text-secondary); font-size: 13px; }
header .spacer { flex: 1; }
select, button { font: inherit; color: var(--text-primary); background: var(--surface-1); border: 1px solid var(--border); border-radius: 8px; padding: 6px 10px; }
main { max-width: 1180px; margin: 0 auto; padding: 20px 16px 48px; display: grid; gap: 16px; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
.tile, .card { background: var(--surface-1); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
.tile .label { color: var(--text-secondary); font-size: 12px; }
.tile .value { font-size: 26px; font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; margin-top: 2px; }
.tile .note { color: var(--text-secondary); font-size: 12px; }
.row { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
.card h2 { font-size: 14px; margin: 0 0 2px; }
.card .desc { color: var(--text-secondary); font-size: 12px; margin: 0 0 12px; }
.hbar { display: grid; grid-template-columns: 96px 1fr 72px; align-items: center; gap: 8px; padding: 3px 0; }
.hbar .name { color: var(--text-secondary); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hbar .track { height: 14px; position: relative; }
.hbar .bar { height: 100%; background: var(--series-1); border-radius: 0 4px 4px 0; min-width: 2px; }
.hbar:hover .bar { background: var(--series-1-hover); }
.hbar .val { font-size: 12px; text-align: right; font-variant-numeric: tabular-nums; }
.vbars { display: flex; align-items: flex-end; gap: 2px; height: 160px; border-bottom: 1px solid var(--grid); padding-top: 8px; }
.vbars .col { flex: 0 1 40px; display: flex; flex-direction: column; justify-content: flex-end; height: 100%; min-width: 4px; cursor: default; }
.vbars .bar { background: var(--series-1); border-radius: 4px 4px 0 0; min-height: 2px; }
.vbars .col:hover .bar { background: var(--series-1-hover); }
.axis { display: flex; justify-content: space-between; color: var(--text-secondary); font-size: 11px; margin-top: 4px; }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { text-align: left; padding: 7px 8px; border-bottom: 1px solid var(--border); font-size: 13px; }
th { color: var(--text-secondary); font-weight: 500; font-size: 12px; }
td.num, th.num { text-align: right; }
.pill { display: inline-flex; align-items: center; gap: 5px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--border); font-size: 12px; white-space: nowrap; }
.pill::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--text-secondary); }
.pill.Done::before { background: var(--good); } .pill.Blocked::before { background: var(--critical); }
.pill.In-Progress::before, .pill.In-Review::before, .pill.In-Test::before { background: var(--series-1); }
.check { display: grid; grid-template-columns: 22px 180px 1fr; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--border); align-items: start; }
.check pre { margin: 0; white-space: pre-wrap; color: var(--text-secondary); font-size: 12px; }
.ok { color: var(--good); } .bad { color: var(--critical); }
.empty { color: var(--text-secondary); padding: 20px 0; text-align: center; }
#tip { position: fixed; pointer-events: none; background: var(--surface-1); color: var(--text-primary); border: 1px solid var(--border); border-radius: 8px; padding: 6px 9px; font-size: 12px; box-shadow: 0 4px 16px rgb(0 0 0 / 0.12); display: none; z-index: 10; }
.tablewrap { overflow-x: auto; }
.live { display: inline-flex; align-items: center; gap: 6px; color: var(--text-secondary); font-size: 12px; }
.live::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--text-secondary); }
.live.on::before { background: var(--good); box-shadow: 0 0 0 3px color-mix(in srgb, var(--good) 25%, transparent); }
.apps { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; }
.app { text-align: left; cursor: pointer; display: grid; gap: 10px; background: var(--surface-1); border: 1px solid var(--border); border-radius: 14px; padding: 16px; color: inherit; font: inherit; transition: border-color .15s, transform .15s; }
.app:hover, .app:focus-visible { border-color: var(--series-1); transform: translateY(-1px); outline: none; }
.app .top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.app .name { font-size: 16px; font-weight: 600; }
.app .repo { color: var(--text-secondary); font-size: 12px; }
.state { font-size: 12px; padding: 2px 9px; border-radius: 999px; border: 1px solid var(--border); white-space: nowrap; }
.state.running { color: var(--series-1); border-color: var(--series-1); }
.state.blocked { color: var(--critical); border-color: var(--critical); }
.now { display: grid; gap: 6px; min-height: 44px; }
.now .t { font-size: 13px; }
.now .m { font-size: 12px; color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cols { display: flex; gap: 2px; height: 8px; border-radius: 4px; overflow: hidden; background: var(--grid); }
.cols span { display: block; height: 100%; }
.legend { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 11px; color: var(--text-secondary); }
.legend i { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
.envs { display: flex; gap: 8px; flex-wrap: wrap; }
.env { font-size: 12px; display: inline-flex; gap: 6px; align-items: center; padding: 2px 8px; border: 1px solid var(--border); border-radius: 8px; }
.env b { font-weight: 500; } .env code { color: var(--text-secondary); }
.dot { width: 7px; height: 7px; border-radius: 50%; background: var(--text-secondary); display: inline-block; }
.dot.up { background: var(--good); } .dot.down { background: var(--critical); }
.foot { display: flex; justify-content: space-between; font-size: 12px; color: var(--text-secondary); border-top: 1px solid var(--border); padding-top: 8px; }
.back { color: var(--text-secondary); text-decoration: none; font-size: 13px; }
.back:hover { color: var(--text-primary); }
.titlebar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.titlebar h2 { margin: 0; font-size: 20px; }
.links a { color: var(--series-1); font-size: 13px; margin-right: 12px; text-decoration: none; }
.feed { display: grid; max-height: 360px; overflow: auto; }
.feed .ev { display: grid; grid-template-columns: 112px 40px 1fr; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--border); font-size: 13px; }
.feed .ev .when { color: var(--text-secondary); font-variant-numeric: tabular-nums; font-size: 12px; }
.feed .ev .k { color: var(--text-secondary); font-size: 12px; }
.feed .ev.new { animation: flash 1.6s ease-out; }
@keyframes flash { from { background: color-mix(in srgb, var(--series-1) 18%, transparent); } to { background: transparent; } }
.running-list { display: grid; gap: 8px; margin-bottom: 12px; }
.running-list .r { display: flex; gap: 10px; align-items: center; font-size: 14px; }
.running-list .r { flex-wrap: wrap; }
.agents { display: inline-flex; flex-wrap: wrap; gap: 6px; }
.agent { display: inline-flex; align-items: center; gap: 6px; padding: 1px 8px; border-radius: 999px; font-size: 12px; color: var(--series-1); border: 1px solid var(--series-1); white-space: nowrap; }
.agent i { width: 7px; height: 7px; border-radius: 50%; background: var(--series-1); animation: pulse 1.6s ease-in-out infinite; }
.agent small { color: var(--text-secondary); font-size: 11px; }
.now .agents { margin-top: 3px; }
.par { font-size: 12px; color: var(--series-1); }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: .25; } }
@media (prefers-reduced-motion: reduce) { .agent i { animation: none; } }
@media (max-width: 520px) { header { padding: 12px 16px; } .hbar { grid-template-columns: 76px 1fr 60px; } .check { grid-template-columns: 22px 1fr; } .check pre { grid-column: 2; } }
</style>
</head>
<body>
<header>
  <h1>\u{1F3ED} KSF Control</h1>
  <span class="sub">Kinix Software Factory</span>
  <span class="spacer"></span>
  <span class="live" id="live" title="Live updates (Server-Sent Events)">connecting\u2026</span>
  <button id="theme" title="Toggle light/dark">\u25D0</button>
</header>
<main id="view"></main>
<div id="tip"></div>
<script>
const token = new URLSearchParams(location.search).get('token');
const q = (p) => p + (p.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(token);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const usd = (v) => '$' + (v >= 100 ? v.toFixed(0) : v.toFixed(2));
const mins = (ms) => ms < 60000 ? Math.round(ms / 1000) + ' s' : ms < 3600000 ? (ms / 60000).toFixed(1) + ' min' : (ms / 3600000).toFixed(1) + ' h';
const ago = (iso) => { if (!iso) return '\u2014'; const d = Date.now() - Date.parse(iso); return d < 60000 ? 'just now' : d < 3600000 ? Math.round(d / 60000) + ' min ago' : d < 86400000 ? Math.round(d / 3600000) + ' h ago' : Math.round(d / 86400000) + ' d ago'; };
const hhmm = (iso) => {
  const d = new Date(iso), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const same = (a, b) => a.toDateString() === b.toDateString();
  const rel = new Intl.RelativeTimeFormat([], { numeric: 'auto' }); // "today"/"dnes" in the viewer's language
  if (same(d, now)) return rel.format(0, 'day') + ' ' + time;
  if (same(d, y)) return rel.format(-1, 'day') + ' ' + time;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) }) + ' ' + time;
};
const shortModel = (m) => m.replace(/^claude-/, '').replace(/-(\\d+)-(\\d+)$/, ' $1.$2');
const ACTIVE = ['In Progress', 'In Review', 'In Test'];
const COLS = [['Backlog', 'var(--grid)'], ['Todo', 'var(--text-secondary)'], ['In Progress', 'var(--series-1)'], ['In Review', 'var(--series-1)'], ['In Test', 'var(--series-1)'], ['Blocked', 'var(--critical)'], ['Done', 'var(--good)']];
let data = null, env = {}, seen = new Set(), setupHtml = '<div class="empty">checking\u2026</div>';

try { const t = localStorage.getItem('ksf-theme'); if (t) document.documentElement.dataset.theme = t; } catch {}
$('theme').onclick = () => {
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('ksf-theme', document.documentElement.dataset.theme); } catch {}
};
const tip = $('tip');
document.addEventListener('mousemove', (e) => {
  const el = e.target.closest('[data-tip]');
  if (!el) { tip.style.display = 'none'; return; }
  tip.innerHTML = el.dataset.tip; tip.style.display = 'block';
  tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = (e.clientY + 14) + 'px';
});

function project(repo) {
  const tickets = data.tickets.filter((t) => t.repo === repo);
  const p = data.projects.find((x) => x.repo === repo) || { repo, name: repo.split('/')[1] };
  const feed = [
    ...data.events.filter((e) => e.repo === repo && !/^ops finished/.test(e.message)).map((e) => ({ at: e.at, n: e.number, kind: e.kind, msg: e.message })),
    ...data.transitions.filter((t) => t.repo === repo).map((t) => ({ at: t.at, n: t.number, kind: 'move', msg: (t.from_status ? t.from_status + ' \u2192 ' : '') + t.to_status + (t.reason ? ' \xB7 ' + t.reason.split('\\n')[0].replace(/\\*\\*/g, '').slice(0, 140) : '') })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  const counts = Object.fromEntries(COLS.map(([c]) => [c, tickets.filter((t) => t.status === c).length]));
  const active = tickets.filter((t) => ACTIVE.includes(t.status));
  const blocked = tickets.filter((t) => t.status === 'Blocked');
  const agents = (data.agents || []).filter((a) => a.repo === repo);
  // a ticket an agent works on that the dashboard has no transition for yet still counts as active
  for (const n of new Set(agents.map((a) => a.number).filter((n) => n != null)))
    if (!active.some((t) => t.number === n)) active.push({ number: n, title: '', status: 'In Progress' });
  active.sort((a, b) => agents.filter((g) => g.number === b.number).length - agents.filter((g) => g.number === a.number).length);
  return { p, tickets, feed, counts, active, blocked, agents, cost: data.usage.filter((u) => u.repo === repo).reduce((s, u) => s + u.cost_usd, 0), last: feed[0]?.at };
}
const since = (iso) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 1 ? '<1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
function agentChips(list) {
  if (!list.length) return '';
  const by = new Map();
  for (const a of list) { const g = by.get(a.role) || []; g.push(a); by.set(a.role, g); }
  return '<span class="agents">' + [...by.entries()].map(([role, g]) => {
    const oldest = g.reduce((o, a) => (a.started_at < o ? a.started_at : o), g[0].started_at);
    return '<span class="agent" data-tip="' + esc('<b>' + esc(role) + '</b>' + (g.length > 1 ? ' \xD7' + g.length : '') + ' working since ' + new Date(oldest).toLocaleTimeString()) + '"><i></i>' + esc(role) + (g.length > 1 ? ' \xD7' + g.length : '') + ' <small>' + since(oldest) + '</small></span>';
  }).join('') + '</span>';
}
const designAgents = (x) => x.agents.filter((a) => a.number == null);
function envPills(repo) {
  const e = env[repo] || {};
  return ['staging', 'production'].map((k) => {
    const v = e[k]; if (v === null) return '';
    const cls = v === undefined ? '' : v.up ? 'up' : 'down';
    return '<span class="env" data-tip="' + esc(v ? esc(v.url) + (v.up ? ' \u2014 healthy' : ' \u2014 not answering') : 'checking\u2026') + '"><span class="dot ' + cls + '"></span><b>' + k + '</b><code>' + esc(v && v.sha ? v.sha : v && !v.up ? 'down' : '\u2026') + '</code></span>';
  }).join('');
}
function colsBar(counts) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  return '<div class="cols">' + COLS.filter(([c]) => counts[c]).map(([c, color]) => '<span style="width:' + (100 * counts[c] / total) + '%;background:' + color + '" data-tip="' + esc(c + ': ' + counts[c]) + '"></span>').join('') + '</div>' +
    '<div class="legend">' + COLS.filter(([c]) => counts[c]).map(([c, color]) => '<span><i style="background:' + color + '"></i>' + c + ' ' + counts[c] + '</span>').join('') + '</div>';
}

function home() {
  const ps = data.repos.map(project);
  const running = ps.reduce((s, x) => s + x.active.length, 0), blocked = ps.reduce((s, x) => s + x.blocked.length, 0);
  const working = ps.reduce((s, x) => s + x.agents.length, 0);
  $('view').innerHTML =
    '<section class="tiles">' +
      [['Projects', ps.length, 'on this machine'], ['Running now', running, 'tickets in progress, review or test'], ['Agents working', working, 'subagents running at this moment'], ['Needs you', blocked, 'blocked tickets'], ['Agent cost', usd(ps.reduce((s, x) => s + x.cost, 0)), 'all projects, API list price']]
        .map(([l, v, n]) => '<div class="tile"><div class="label">' + l + '</div><div class="value">' + v + '</div><div class="note">' + n + '</div></div>').join('') +
    '</section>' +
    '<section class="apps">' + (ps.length ? ps.map((x) => {
      const busy = x.active.length || x.agents.length;
      const state = x.blocked.length ? ['blocked', 'Needs you'] : busy ? ['running', 'Running'] : ['', 'Idle'];
      const design = designAgents(x);
      const par = x.active.length > 1 ? '<div class="par">' + x.active.length + ' tickets in parallel \xB7 ' + x.agents.length + ' agents working</div>' : '';
      const now = busy
        ? par + x.active.slice(0, 3).map((t) => { const last = x.feed.find((f) => f.n === t.number); return '<div><div class="t">#' + t.number + ' ' + esc(t.title || '') + ' \u2014 <b>' + esc(t.status) + '</b></div>' + agentChips(x.agents.filter((a) => a.number === t.number)) + '<div class="m">' + esc(last ? last.msg + ' \xB7 ' + ago(last.at) : '') + '</div></div>'; }).join('') +
          (design.length ? '<div><div class="t">Design &amp; planning</div>' + agentChips(design) + '</div>' : '')
        : x.blocked.length ? x.blocked.slice(0, 2).map((t) => '<div class="t">#' + t.number + ' ' + esc(t.title || '') + ' \u2014 <b>Blocked</b></div>').join('')
        : '<div class="m">Nothing running. ' + (x.counts.Todo ? x.counts.Todo + ' ticket(s) ready in Todo.' : 'Todo is empty.') + '</div>';
      return '<button class="app" data-repo="' + esc(x.p.repo) + '"><div class="top"><div><div class="name">' + esc(x.p.name || x.p.repo) + '</div><div class="repo">' + esc(x.p.repo) + '</div></div><span class="state ' + state[0] + '">' + state[1] + '</span></div>' +
        '<div class="now">' + now + '</div>' + colsBar(x.counts) + '<div class="envs">' + envPills(x.p.repo) + '</div>' +
        '<div class="foot"><span>' + x.counts.Done + ' done \xB7 ' + usd(x.cost) + '</span><span>' + ago(x.last) + '</span></div></button>';
    }).join('') : '<div class="empty">No KSF projects yet. Start one with /ksf:new.</div>') + '</section>' +
    '<section class="card"><h2>Setup</h2><p class="desc">What KSF needs on this machine. Secrets go to GitHub Secrets or the Keychain \u2014 never into files agents read.</p><div id="setup">' + setupHtml + '</div></section>';
  document.querySelectorAll('.app').forEach((b) => (b.onclick = () => (location.hash = '#/p/' + encodeURIComponent(b.dataset.repo))));
}

function hbars(rows) {
  if (!rows.length) return '<div class="empty">No agent work recorded yet.</div>';
  const max = Math.max(...rows.map((r) => r.value), 0.0001);
  return rows.map((r) => '<div class="hbar" data-tip="' + esc('<b>' + esc(r.name) + '</b><br>' + usd(r.value) + ' \xB7 ' + mins(r.ms) + ' agent time \xB7 ' + r.agents + ' agent runs') + '"><span class="name">' + esc(r.name) + '</span><span class="track"><div class="bar" style="width:' + (100 * r.value / max).toFixed(1) + '%"></div></span><span class="val">' + usd(r.value) + '</span></div>').join('');
}
function group(rows, key) {
  const m = new Map();
  for (const r of rows) { const k = key(r); const g = m.get(k) || { name: k, value: 0, ms: 0, agents: 0 }; g.value += r.cost_usd; g.ms += r.agent_ms || 0; g.agents += r.agents || 0; m.set(k, g); }
  return [...m.values()].sort((a, b) => b.value - a.value);
}

function detail(repo) {
  if (!data.repos.includes(repo)) { location.hash = ''; return; }
  const x = project(repo), usage = data.usage.filter((u) => u.repo === repo), daily = data.daily.filter((d) => d.repo === repo);
  const done = x.tickets.filter((t) => t.status === 'Done');
  const ftr = done.filter((t) => !t.fix_rounds && !t.blocks).length;
  const lead = done.filter((t) => t.done_at).map((t) => Date.parse(t.done_at) - Date.parse(t.created));
  const doneCost = done.reduce((s, t) => s + t.cost_usd, 0);
  const e = env[repo] || {};
  const links = [x.p.board_url && ['Board', x.p.board_url], x.p.staging_url && ['Staging', x.p.staging_url], x.p.production_url && ['Production', x.p.production_url], ['GitHub', 'https://github.com/' + repo]].filter(Boolean);
  const dayRows = Object.entries(daily.reduce((m, d) => ((m[d.day] = (m[d.day] || 0) + d.cost_usd), m), {})).sort();
  const dmax = Math.max(...dayRows.map((d) => d[1]), 0.0001);
  $('view').innerHTML =
    '<a class="back" href="#">\u2190 All projects</a>' +
    '<div class="titlebar"><h2>' + esc(x.p.name || repo) + '</h2><span class="state ' + (x.blocked.length ? 'blocked' : x.active.length || x.agents.length ? 'running' : '') + '">' + (x.blocked.length ? 'Needs you' : x.active.length || x.agents.length ? 'Running' : 'Idle') + '</span><div class="envs">' + envPills(repo) + '</div></div>' +
    '<div class="links">' + links.map(([l, u]) => '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + l + ' \u2197</a>').join('') + '</div>' +
    '<section class="row">' +
      '<div class="card"><h2>Now</h2><p class="desc">' + (x.active.length > 1 ? x.active.length + ' tickets in parallel, ' : 'Tickets in flight, ') + x.agents.length + ' agent' + (x.agents.length === 1 ? '' : 's') + ' working right now, and who needs you</p><div class="running-list">' +
        (x.active.length || x.blocked.length || x.agents.length
          ? [...x.active, ...x.blocked].map((t) => '<div class="r"><span class="pill ' + esc(t.status.replace(/ /g, '-')) + '">' + esc(t.status) + '</span><span>#' + t.number + ' ' + esc(t.title || '') + '</span>' + agentChips(x.agents.filter((a) => a.number === t.number)) + '</div>').join('') +
            (designAgents(x).length ? '<div class="r"><span class="pill">Design</span><span>project-level work</span>' + agentChips(designAgents(x)) + '</div>' : '')
          : '<div class="empty">Nothing running right now.</div>') +
        '</div>' + colsBar(x.counts) + '</div>' +
      '<div class="card"><h2>Live activity</h2><p class="desc">Pipeline steps, board moves and finished agents \u2014 updates as they happen</p><div class="feed">' +
        (x.feed.length ? x.feed.slice(0, 60).map((f) => { const key = f.at + f.msg; const fresh = seen.size && !seen.has(key); seen.add(key); return '<div class="ev' + (fresh ? ' new' : '') + '"><span class="when" data-tip="' + esc(new Date(f.at).toLocaleString()) + '">' + hhmm(f.at) + '</span><span class="k">#' + (f.n ?? '\u2013') + '</span><span>' + esc(f.msg) + '</span></div>'; }).join('') : '<div class="empty">No activity yet.</div>') +
      '</div></div>' +
    '</section>' +
    '<section class="tiles">' + [
      ['Tickets done', String(done.length), x.tickets.length + ' tracked'],
      ['First time right', done.length ? Math.round(100 * ftr / done.length) + ' %' : '\u2014', 'Done with no fix round and no block'],
      ['Cost per done ticket', done.length ? usd(doneCost / done.length) : '\u2014', 'agent work only'],
      ['Lead time', lead.length ? mins(lead.reduce((a, b) => a + b, 0) / lead.length) : '\u2014', 'average, created \u2192 Done'],
      ['Total agent cost', usd(x.cost), 'API list price'],
    ].map(([l, v, n]) => '<div class="tile"><div class="label">' + l + '</div><div class="value">' + v + '</div><div class="note">' + n + '</div></div>').join('') + '</section>' +
    '<section class="row"><div class="card"><h2>Cost by role</h2><p class="desc">API list price of the tokens each role used</p>' + hbars(group(usage, (u) => u.role)) + '</div>' +
      '<div class="card"><h2>Cost by model</h2><p class="desc">Same spend, split by model</p>' + hbars(group(usage, (u) => shortModel(u.model))) + '</div></section>' +
    '<section class="card"><h2>Cost per day</h2><p class="desc">Agent work by the day it finished</p>' + (dayRows.length ? '<div class="vbars">' + dayRows.map(([d, v]) => '<div class="col" data-tip="' + esc('<b>' + d + '</b><br>' + usd(v)) + '"><div class="bar" style="height:' + (100 * v / dmax).toFixed(1) + '%"></div></div>').join('') + '</div><div class="axis"><span>' + dayRows[0][0] + '</span><span>max ' + usd(dmax) + '/day</span><span>' + dayRows[dayRows.length - 1][0] + '</span></div>' : '<div class="empty">No agent work recorded yet.</div>') + '</section>' +
    '<section class="card"><h2>Tickets</h2><p class="desc">Newest first. Lead time = created \u2192 Done.</p><div class="tablewrap">' + (x.tickets.length ? '<table><thead><tr><th>#</th><th>Title</th><th>Status</th><th class="num">Cost</th><th class="num">Agent time</th><th class="num">Fix rounds</th><th class="num">Blocks</th><th class="num">Lead time</th></tr></thead><tbody>' +
      x.tickets.map((t) => '<tr><td>' + t.number + '</td><td>' + esc(t.title || '\u2014') + '</td><td><span class="pill ' + esc(t.status.replace(/ /g, '-')) + '">' + esc(t.status) + '</span></td><td class="num">' + usd(t.cost_usd) + '</td><td class="num">' + mins(t.agent_ms) + '</td><td class="num">' + t.fix_rounds + '</td><td class="num">' + t.blocks + '</td><td class="num">' + (t.done_at ? mins(Date.parse(t.done_at) - Date.parse(t.created)) : '\u2014') + '</td></tr>').join('') + '</tbody></table>' : '<div class="empty">No tickets yet.</div>') + '</div></section>';
}

function render() {
  if (!data) return;
  const m = /^#\\/p\\/(.+)$/.exec(location.hash);
  if (m) detail(decodeURIComponent(m[1])); else home();
}
async function load() { data = await (await fetch(q('/api/data'))).json(); render(); }
async function loadEnv() { env = await (await fetch(q('/api/env'))).json(); render(); }
async function setup() {
  const checks = await (await fetch(q('/api/setup'))).json();
  setupHtml = checks.map((c) => '<div class="check"><span class="' + (c.ok ? 'ok' : 'bad') + '">' + (c.ok ? '\u2714' : '\u2716') + '</span><b>' + esc(c.name) + '</b><pre>' + esc(c.ok ? (c.hint || c.detail) : c.fix + '\\n' + c.detail) + '</pre></div>').join('');
  if ($('setup')) $('setup').innerHTML = setupHtml;
}
function stream() {
  const es = new EventSource(q('/api/stream'));
  es.addEventListener('hello', () => { $('live').classList.add('on'); $('live').textContent = 'live'; });
  es.addEventListener('changed', () => load());
  es.onerror = () => { $('live').classList.remove('on'); $('live').textContent = 'reconnecting\u2026'; };
}
addEventListener('hashchange', () => { scrollTo(0, 0); render(); });
load().then(() => { loadEnv(); setup(); });
if (new URLSearchParams(location.search).has('static')) $('live').textContent = 'snapshot'; else stream(); // ?static=1 for screenshots
setInterval(loadEnv, 30000);
setInterval(render, 60000); // keep "x min ago" fresh
</script>
</body>
</html>`;var $=Y(C);function G(){if(process.env.KSF_CONTROL_TOKEN)return process.env.KSF_CONTROL_TOKEN;let r=c(process.env.KSF_HOME??c(B(),".ksf")),e=c(r,"control-token");if(v(e)){let n=y(e,"utf8").trim();if(n.length>=16)return n}F(r,{recursive:!0});let t=D(18).toString("base64url");return j(e,`${t}
`,{mode:384}),M(e,384),t}var N=G(),E=Number(process.env.KSF_CONTROL_PORT??7420),d=new p;function z(r,e){let t=Buffer.from(e.searchParams.get("token")??""),n=Buffer.from(N),s=(r.headers.host??"").replace(/:\d+$/,"");return(s==="127.0.0.1"||s==="localhost")&&t.length===n.length&&U(t,n)}async function b(r,e){try{let{stdout:t,stderr:n}=await $(r,e,{timeout:15e3,env:{...process.env,PATH:`${process.env.PATH}:/usr/local/bin:/opt/homebrew/bin`}});return{ok:!0,detail:`${t}${n}`.trim().split(`
`).slice(0,6).join(`
`)}}catch(t){return{ok:!1,detail:`${t.stdout??""}${t.stderr??t.message}`.trim().split(`
`).slice(0,6).join(`
`)}}}async function H(){let[r,e,t]=await Promise.all([b("gh",["auth","status"]),b("docker",["info","--format","{{.ServerVersion}}"]),b("node",["--version"])]);return[{name:"GitHub CLI login",...r,fix:"gh auth login",hint:r.detail.includes("project")?"":'needs the "project" scope: gh auth refresh -s project'},{name:"Docker (previews)",...e,fix:"start Docker Desktop"},{name:"Node",...t,fix:"install Node \u2265 24"}]}async function W(){let r=async t=>{if(!t)return null;try{let n=AbortSignal.timeout(3e3),s=await fetch(`${t}/health`,{signal:n}),a=await fetch(`${t}/version`,{signal:AbortSignal.timeout(3e3)}).then(o=>o.ok?o.json():null).catch(()=>null);return{url:t,up:s.ok,sha:typeof a?.sha=="string"?a.sha.slice(0,7):null}}catch{return{url:t,up:!1,sha:null}}},e=d.dashboard().projects;return Object.fromEntries(await Promise.all(e.map(async t=>[t.repo,{staging:await r(t.staging_url),production:await r(t.production_url)}])))}function k(r,e,t=0){if(t>3||!v(r))return;let n=c(r,`agent-${e}.jsonl`);if(v(n))return n;for(let s of X(r,{withFileTypes:!0})){if(!s.isDirectory())continue;let a=k(c(r,s.name),e,t+1);if(a)return a}}var T=new Set;function S(){for(let r of d.runningAgents())if(!(r.number!=null||!r.hint||T.has(r.agent_id)))try{let e=k(r.hint,r.agent_id);if(!e)continue;let t=/\[ksf:ticket=(\d+)\]/.exec(y(e,"utf8").slice(0,2e4));t?d.setAgentTicket(r.agent_id,Number(t[1])):T.add(r.agent_id)}catch{}}var u=new Set,f=d.version();setInterval(()=>{S();let r=d.version();if(r!==f){f=r;for(let e of u)e.write(`event: changed
data: ${r}

`)}},1e3).unref();setInterval(()=>{for(let r of u)r.write(`: keep-alive

`)},25e3).unref();function i(r,e,t,n){r.writeHead(e,{"content-type":t,"cache-control":"no-store","x-frame-options":"DENY","referrer-policy":"no-referrer"}),r.end(n)}var K=P(async(r,e)=>{let t=new URL(r.url??"/",`http://${r.headers.host??"127.0.0.1"}`);if(!z(r,t))return i(e,403,"text/plain","KSF Control: missing or wrong token. Open the URL printed by /ksf:start.");try{if(t.pathname==="/")return i(e,200,"text/html; charset=utf-8",x);if(t.pathname==="/api/data")return S(),i(e,200,"application/json",JSON.stringify(d.dashboard()));if(t.pathname==="/api/env")return i(e,200,"application/json",JSON.stringify(await W()));if(t.pathname==="/api/stream"){e.writeHead(200,{"content-type":"text/event-stream","cache-control":"no-store",connection:"keep-alive"}),e.write(`event: hello
data: ${f}

`),u.add(e),r.on("close",()=>u.delete(e));return}return t.pathname==="/api/setup"?i(e,200,"application/json",JSON.stringify(await H())):i(e,404,"text/plain","not found")}catch(n){return i(e,500,"text/plain",n.message)}});K.listen(E,"127.0.0.1",()=>{console.log(`KSF Control: http://127.0.0.1:${E}/?token=${N}`)});
