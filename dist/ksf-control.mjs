#!/usr/bin/env node
import { createRequire as __ksfCreateRequire } from 'node:module'; const require = __ksfCreateRequire(import.meta.url);
import{execFile as x}from"node:child_process";import{randomBytes as v,timingSafeEqual as N}from"node:crypto";import{createServer as R}from"node:http";import{promisify as y}from"node:util";import{mkdirSync as b}from"node:fs";import{homedir as h}from"node:os";import{join as l}from"node:path";import{DatabaseSync as E}from"node:sqlite";function T(){return process.env.KSF_HOME??l(h(),".ksf")}var f=`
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
`,d=class{db;constructor(e=l(T(),"ksf.db")){e!==":memory:"&&b(l(e,".."),{recursive:!0}),this.db=new E(e),this.db.exec("PRAGMA journal_mode = WAL;"),this.db.exec(f),this.db.prepare("PRAGMA table_info(loop_attempts)").all().map(s=>s.name).includes("archived")||this.db.exec("ALTER TABLE loop_attempts ADD COLUMN archived INTEGER NOT NULL DEFAULT 0"),this.db.prepare("PRAGMA table_info(tickets)").all().map(s=>s.name).includes("title")||this.db.exec("ALTER TABLE tickets ADD COLUMN title TEXT")}ticket(e,t){return this.db.prepare("SELECT * FROM tickets WHERE repo = ? AND number = ?").get(e,t)}upsertTicket(e,t,r){let s=Object.keys(r),o=`INSERT INTO tickets (repo, number${s.map(n=>`, ${n}`).join("")}) VALUES (?, ?${s.map(()=>", ?").join("")})
      ON CONFLICT(repo, number) DO UPDATE SET ${s.map(n=>`${n} = excluded.${n}`).join(", ")||"repo = repo"}`;this.db.prepare(o).run(e,t,...s.map(n=>r[n]??null))}recordTransition(e,t,r,s,o,n,c=new Date().toISOString()){this.db.prepare("INSERT INTO transitions (repo, number, from_status, to_status, actor, reason, at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(e,t,r??null,s,o,n,c)}transitions(e,t){return this.db.prepare("SELECT from_status, to_status, actor, reason, at FROM transitions WHERE repo = ? AND number = ? ORDER BY id").all(e,t)}recordAttempt(e,t,r,s,o){this.db.prepare("INSERT INTO loop_attempts (repo, number, loop, round, signature, at) VALUES (?, ?, ?, ?, ?, ?)").run(e,t,r,s,o,new Date().toISOString())}attempts(e,t,r){return this.db.prepare("SELECT round, signature FROM loop_attempts WHERE repo = ? AND number = ? AND loop = ? AND archived = 0 ORDER BY id").all(e,t,r)}resetAttempts(e,t,r){r?this.db.prepare("UPDATE loop_attempts SET archived = 1 WHERE repo = ? AND number = ? AND loop = ?").run(e,t,r):this.db.prepare("UPDATE loop_attempts SET archived = 1 WHERE repo = ? AND number = ?").run(e,t)}recordUsage(e){this.db.prepare(`INSERT INTO ledger (repo, number, role, agent_id, model, input, output, cache_read, cache_write, cost_usd, priced, started_at, ended_at, duration_ms, at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(agent_id, model) DO UPDATE SET input = excluded.input, output = excluded.output, cache_read = excluded.cache_read,
           cache_write = excluded.cache_write, cost_usd = excluded.cost_usd, ended_at = excluded.ended_at, duration_ms = excluded.duration_ms`).run(e.repo,e.number??null,e.role,e.agentId,e.model,e.input,e.output,e.cacheRead,e.cacheWrite,e.costUsd,e.priced?1:0,e.startedAt??null,e.endedAt??null,e.durationMs,new Date().toISOString())}usageByRole(e,t){let r=t===void 0?"repo = ?":"repo = ? AND number = ?",s=t===void 0?[e]:[e,t];return this.db.prepare(`SELECT role, model, COUNT(DISTINCT agent_id) agents, SUM(input + output + cache_read + cache_write) tokens,
                ROUND(SUM(cost_usd), 4) cost_usd, SUM(duration_ms) duration_ms
         FROM ledger WHERE ${r} GROUP BY role, model ORDER BY cost_usd DESC`).all(...s)}recordVerdict(e,t,r,s,o,n){this.db.prepare("INSERT INTO verdicts (repo, number, kind, sha, passed, summary, at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(e,t,r,s,o?1:0,n,new Date().toISOString())}verdict(e,t,r){let s=this.db.prepare("SELECT sha, passed, summary FROM verdicts WHERE repo = ? AND number = ? AND kind = ? ORDER BY id DESC LIMIT 1").get(e,t,r);return s?{sha:s.sha,passed:s.passed===1,summary:s.summary}:void 0}retroRows(e,t){let r=s=>this.db.prepare(s).all(e,t);return{attempts:r("SELECT number, loop, round, signature, at FROM loop_attempts WHERE repo = ? AND at >= ? ORDER BY id"),transitions:r("SELECT number, from_status, to_status, actor, reason, at FROM transitions WHERE repo = ? AND at >= ? ORDER BY id"),verdicts:r("SELECT number, kind, passed, summary, at FROM verdicts WHERE repo = ? AND at >= ? ORDER BY id"),usage:r(`SELECT number, role, model, ROUND(SUM(cost_usd), 4) cost_usd, SUM(duration_ms) duration_ms, COUNT(DISTINCT agent_id) agents
                FROM ledger WHERE repo = ? AND at >= ? GROUP BY number, role, model`)}}dashboard(){let e=(n,...c)=>this.db.prepare(n).all(...c),t=e("SELECT repo FROM transitions UNION SELECT repo FROM ledger ORDER BY repo").map(n=>n.repo),r=e(`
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
      ORDER BY f.created DESC`),s=e(`SELECT repo, role, model, ROUND(SUM(cost_usd), 4) cost_usd, SUM(duration_ms) agent_ms,
                              SUM(input + output + cache_read + cache_write) tokens, COUNT(DISTINCT agent_id) agents
                       FROM ledger GROUP BY repo, role, model`),o=e("SELECT repo, substr(at, 1, 10) day, ROUND(SUM(cost_usd), 4) cost_usd FROM ledger GROUP BY repo, day ORDER BY day");return{repos:t,tickets:r,usage:s,daily:o}}ticketCost(e,t){return this.db.prepare("SELECT COALESCE(SUM(cost_usd), 0) c FROM ledger WHERE repo = ? AND number = ?").get(e,t).c}};var u=`<!doctype html>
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
@media (max-width: 520px) { header { padding: 12px 16px; } .hbar { grid-template-columns: 76px 1fr 60px; } .check { grid-template-columns: 22px 1fr; } .check pre { grid-column: 2; } }
</style>
</head>
<body>
<header>
  <h1>\u{1F3ED} KSF Control</h1>
  <span class="sub">Kinix Software Factory \u2014 every project on this machine</span>
  <span class="spacer"></span>
  <label class="sub" for="repo">Project</label>
  <select id="repo"><option value="">All projects</option></select>
  <button id="theme" title="Toggle light/dark">\u25D0</button>
</header>
<main>
  <section class="tiles" id="tiles"></section>
  <section class="row">
    <div class="card"><h2>Cost by role</h2><p class="desc">API list price of the tokens each role used</p><div id="byRole"></div></div>
    <div class="card"><h2>Cost by model</h2><p class="desc">Same spend, split by model</p><div id="byModel"></div></div>
  </section>
  <section class="card"><h2>Cost per day</h2><p class="desc">All agent work, by the day it finished</p><div id="daily"></div></section>
  <section class="card"><h2>Tickets</h2><p class="desc">Newest first. Lead time = created \u2192 Done.</p><div class="tablewrap" id="tickets"></div></section>
  <section class="card"><h2>Setup</h2><p class="desc">What KSF needs on this machine. Secrets go to GitHub Secrets or the Keychain \u2014 never into files agents read.</p><div id="setup"><div class="empty">checking\u2026</div></div></section>
</main>
<div id="tip"></div>
<script>
const token = new URLSearchParams(location.search).get('token');
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const usd = (v) => '$' + (v >= 100 ? v.toFixed(0) : v.toFixed(2));
const mins = (ms) => ms < 60000 ? Math.round(ms / 1000) + ' s' : ms < 3600000 ? (ms / 60000).toFixed(1) + ' min' : (ms / 3600000).toFixed(1) + ' h';
const shortModel = (m) => m.replace(/^claude-/, '').replace(/-(\\d+)-(\\d+)$/, ' $1.$2');
let data = null;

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
  tip.innerHTML = el.dataset.tip;
  tip.style.display = 'block';
  const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8);
  tip.style.left = x + 'px'; tip.style.top = (e.clientY + 14) + 'px';
});

function hbars(el, rows) {
  if (!rows.length) { el.innerHTML = '<div class="empty">No agent work recorded yet.</div>'; return; }
  const max = Math.max(...rows.map((r) => r.value), 0.0001);
  el.innerHTML = rows.map((r) => '<div class="hbar" data-tip="' + esc('<b>' + esc(r.name) + '</b><br>' + usd(r.value) + ' \xB7 ' + mins(r.ms) + ' agent time \xB7 ' + r.agents + ' agent runs') + '">' +
    '<span class="name">' + esc(r.name) + '</span><span class="track"><div class="bar" style="width:' + (100 * r.value / max).toFixed(1) + '%"></div></span><span class="val">' + usd(r.value) + '</span></div>').join('');
}

function group(rows, key) {
  const m = new Map();
  for (const r of rows) {
    const k = key(r); const g = m.get(k) || { name: k, value: 0, ms: 0, agents: 0 };
    g.value += r.cost_usd; g.ms += r.agent_ms || 0; g.agents += r.agents || 0; m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.value - a.value);
}

function render() {
  const repo = $('repo').value;
  const f = (r) => !repo || r.repo === repo;
  const tickets = data.tickets.filter(f), usage = data.usage.filter(f), daily = data.daily.filter(f);
  const done = tickets.filter((t) => t.status === 'Done');
  const ftr = done.filter((t) => !t.fix_rounds && !t.blocks).length;
  const total = usage.reduce((s, u) => s + u.cost_usd, 0);
  const lead = done.filter((t) => t.done_at).map((t) => Date.parse(t.done_at) - Date.parse(t.created));
  const avgLead = lead.length ? lead.reduce((a, b) => a + b, 0) / lead.length : 0;
  const doneCost = done.reduce((s, t) => s + t.cost_usd, 0);
  const tiles = [
    ['Tickets done', String(done.length), tickets.length + ' tracked'],
    ['First time right', done.length ? Math.round(100 * ftr / done.length) + ' %' : '\u2014', 'Done with no fix round and no block'],
    ['Cost per done ticket', done.length ? usd(doneCost / done.length) : '\u2014', 'agent work only'],
    ['Lead time', lead.length ? mins(avgLead) : '\u2014', 'average, created \u2192 Done'],
    ['Total agent cost', usd(total), 'API list price'],
    ['Blocked now', String(tickets.filter((t) => t.status === 'Blocked').length), 'waiting for a human'],
  ];
  $('tiles').innerHTML = tiles.map(([l, v, n]) => '<div class="tile"><div class="label">' + l + '</div><div class="value">' + v + '</div><div class="note">' + n + '</div></div>').join('');

  hbars($('byRole'), group(usage, (u) => u.role));
  hbars($('byModel'), group(usage, (u) => shortModel(u.model)));

  const days = new Map();
  for (const d of daily) days.set(d.day, (days.get(d.day) || 0) + d.cost_usd);
  const dayRows = [...days.entries()].sort();
  if (!dayRows.length) $('daily').innerHTML = '<div class="empty">No agent work recorded yet.</div>';
  else {
    const max = Math.max(...dayRows.map((d) => d[1]), 0.0001);
    $('daily').innerHTML = '<div class="vbars">' + dayRows.map(([day, v]) => '<div class="col" data-tip="' + esc('<b>' + day + '</b><br>' + usd(v)) + '"><div class="bar" style="height:' + (100 * v / max).toFixed(1) + '%"></div></div>').join('') +
      '</div><div class="axis"><span>' + dayRows[0][0] + '</span><span>max ' + usd(max) + '/day</span><span>' + dayRows[dayRows.length - 1][0] + '</span></div>';
  }

  $('tickets').innerHTML = tickets.length ? '<table><thead><tr><th>#</th>' + (repo ? '' : '<th>Project</th>') + '<th>Title</th><th>Status</th><th class="num">Cost</th><th class="num">Agent time</th><th class="num">Fix rounds</th><th class="num">Blocks</th><th class="num">Lead time</th></tr></thead><tbody>' +
    tickets.map((t) => '<tr><td>' + t.number + '</td>' + (repo ? '' : '<td>' + esc(t.repo.split('/')[1]) + '</td>') + '<td>' + esc(t.title || '\u2014') + '</td><td><span class="pill ' + esc(t.status.replace(/ /g, '-')) + '">' + esc(t.status) + '</span></td>' +
      '<td class="num">' + usd(t.cost_usd) + '</td><td class="num">' + mins(t.agent_ms) + '</td><td class="num">' + t.fix_rounds + '</td><td class="num">' + t.blocks + '</td><td class="num">' + (t.done_at ? mins(Date.parse(t.done_at) - Date.parse(t.created)) : '\u2014') + '</td></tr>').join('') +
    '</tbody></table>' : '<div class="empty">No tickets yet. Start with /ksf:new or /ksf:feature.</div>';
}

async function load() {
  data = await (await fetch('/api/data?token=' + encodeURIComponent(token))).json();
  const sel = $('repo'), cur = sel.value;
  sel.innerHTML = '<option value="">All projects</option>' + data.repos.map((r) => '<option' + (r === cur ? ' selected' : '') + '>' + esc(r) + '</option>').join('');
  render();
}
async function setup() {
  const checks = await (await fetch('/api/setup?token=' + encodeURIComponent(token))).json();
  $('setup').innerHTML = checks.map((c) => '<div class="check"><span class="' + (c.ok ? 'ok' : 'bad') + '">' + (c.ok ? '\u2714' : '\u2716') + '</span><b>' + esc(c.name) + '</b><pre>' + esc(c.ok ? (c.hint || c.detail) : c.fix + '\\n' + c.detail) + '</pre></div>').join('');
}
$('repo').onchange = render;
load(); setup();
setInterval(load, 15000);
</script>
</body>
</html>`;var O=y(x),g=process.env.KSF_CONTROL_TOKEN??v(18).toString("base64url"),m=Number(process.env.KSF_CONTROL_PORT??7420),k=new d;function L(a,e){let t=Buffer.from(e.searchParams.get("token")??""),r=Buffer.from(g),s=(a.headers.host??"").replace(/:\d+$/,"");return(s==="127.0.0.1"||s==="localhost")&&t.length===r.length&&N(t,r)}async function p(a,e){try{let{stdout:t,stderr:r}=await O(a,e,{timeout:15e3,env:{...process.env,PATH:`${process.env.PATH}:/usr/local/bin:/opt/homebrew/bin`}});return{ok:!0,detail:`${t}${r}`.trim().split(`
`).slice(0,6).join(`
`)}}catch(t){return{ok:!1,detail:`${t.stdout??""}${t.stderr??t.message}`.trim().split(`
`).slice(0,6).join(`
`)}}}async function S(){let[a,e,t]=await Promise.all([p("gh",["auth","status"]),p("docker",["info","--format","{{.ServerVersion}}"]),p("node",["--version"])]);return[{name:"GitHub CLI login",...a,fix:"gh auth login",hint:a.detail.includes("project")?"":'needs the "project" scope: gh auth refresh -s project'},{name:"Docker (previews)",...e,fix:"start Docker Desktop"},{name:"Node",...t,fix:"install Node \u2265 24"}]}function i(a,e,t,r){a.writeHead(e,{"content-type":t,"cache-control":"no-store","x-frame-options":"DENY","referrer-policy":"no-referrer"}),a.end(r)}var _=R(async(a,e)=>{let t=new URL(a.url??"/",`http://${a.headers.host??"127.0.0.1"}`);if(!L(a,t))return i(e,403,"text/plain","KSF Control: missing or wrong token. Open the URL printed by /ksf:start.");try{return t.pathname==="/"?i(e,200,"text/html; charset=utf-8",u):t.pathname==="/api/data"?i(e,200,"application/json",JSON.stringify(k.dashboard())):t.pathname==="/api/setup"?i(e,200,"application/json",JSON.stringify(await S())):i(e,404,"text/plain","not found")}catch(r){return i(e,500,"text/plain",r.message)}});_.listen(m,"127.0.0.1",()=>{console.log(`KSF Control: http://127.0.0.1:${m}/?token=${g}`)});
