/** KSF Control single-page UI. Plain HTML/CSS/JS, no external requests. */
export const PAGE = /* html */ `<!doctype html>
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
  <h1>🏭 KSF Control</h1>
  <span class="sub">Kinix Software Factory</span>
  <span class="spacer"></span>
  <span class="live" id="live" title="Live updates (Server-Sent Events)">connecting…</span>
  <button id="theme" title="Toggle light/dark">◐</button>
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
const ago = (iso) => { if (!iso) return '—'; const d = Date.now() - Date.parse(iso); return d < 60000 ? 'just now' : d < 3600000 ? Math.round(d / 60000) + ' min ago' : d < 86400000 ? Math.round(d / 3600000) + ' h ago' : Math.round(d / 86400000) + ' d ago'; };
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
let data = null, env = {}, seen = new Set(), setupHtml = '<div class="empty">checking…</div>';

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
    ...data.transitions.filter((t) => t.repo === repo).map((t) => ({ at: t.at, n: t.number, kind: 'move', msg: (t.from_status ? t.from_status + ' → ' : '') + t.to_status + (t.reason ? ' · ' + t.reason.split('\\n')[0].replace(/\\*\\*/g, '').slice(0, 140) : '') })),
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
    return '<span class="agent" data-tip="' + esc('<b>' + esc(role) + '</b>' + (g.length > 1 ? ' ×' + g.length : '') + ' working since ' + new Date(oldest).toLocaleTimeString()) + '"><i></i>' + esc(role) + (g.length > 1 ? ' ×' + g.length : '') + ' <small>' + since(oldest) + '</small></span>';
  }).join('') + '</span>';
}
const designAgents = (x) => x.agents.filter((a) => a.number == null);
function envPills(repo) {
  const e = env[repo] || {};
  return ['staging', 'production'].map((k) => {
    const v = e[k]; if (v === null) return '';
    const cls = v === undefined ? '' : v.up ? 'up' : 'down';
    return '<span class="env" data-tip="' + esc(v ? esc(v.url) + (v.up ? ' — healthy' : ' — not answering') : 'checking…') + '"><span class="dot ' + cls + '"></span><b>' + k + '</b><code>' + esc(v && v.sha ? v.sha : v && !v.up ? 'down' : '…') + '</code></span>';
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
      const par = x.active.length > 1 ? '<div class="par">' + x.active.length + ' tickets in parallel · ' + x.agents.length + ' agents working</div>' : '';
      const now = busy
        ? par + x.active.slice(0, 3).map((t) => { const last = x.feed.find((f) => f.n === t.number); return '<div><div class="t">#' + t.number + ' ' + esc(t.title || '') + ' — <b>' + esc(t.status) + '</b></div>' + agentChips(x.agents.filter((a) => a.number === t.number)) + '<div class="m">' + esc(last ? last.msg + ' · ' + ago(last.at) : '') + '</div></div>'; }).join('') +
          (design.length ? '<div><div class="t">Design &amp; planning</div>' + agentChips(design) + '</div>' : '')
        : x.blocked.length ? x.blocked.slice(0, 2).map((t) => '<div class="t">#' + t.number + ' ' + esc(t.title || '') + ' — <b>Blocked</b></div>').join('')
        : '<div class="m">Nothing running. ' + (x.counts.Todo ? x.counts.Todo + ' ticket(s) ready in Todo.' : 'Todo is empty.') + '</div>';
      return '<button class="app" data-repo="' + esc(x.p.repo) + '"><div class="top"><div><div class="name">' + esc(x.p.name || x.p.repo) + '</div><div class="repo">' + esc(x.p.repo) + '</div></div><span class="state ' + state[0] + '">' + state[1] + '</span></div>' +
        '<div class="now">' + now + '</div>' + colsBar(x.counts) + '<div class="envs">' + envPills(x.p.repo) + '</div>' +
        '<div class="foot"><span>' + x.counts.Done + ' done · ' + usd(x.cost) + '</span><span>' + ago(x.last) + '</span></div></button>';
    }).join('') : '<div class="empty">No KSF projects yet. Start one with /ksf:new.</div>') + '</section>' +
    '<section class="card"><h2>Setup</h2><p class="desc">What KSF needs on this machine. Secrets go to GitHub Secrets or the Keychain — never into files agents read.</p><div id="setup">' + setupHtml + '</div></section>';
  document.querySelectorAll('.app').forEach((b) => (b.onclick = () => (location.hash = '#/p/' + encodeURIComponent(b.dataset.repo))));
}

function hbars(rows) {
  if (!rows.length) return '<div class="empty">No agent work recorded yet.</div>';
  const max = Math.max(...rows.map((r) => r.value), 0.0001);
  return rows.map((r) => '<div class="hbar" data-tip="' + esc('<b>' + esc(r.name) + '</b><br>' + usd(r.value) + ' · ' + mins(r.ms) + ' agent time · ' + r.agents + ' agent runs') + '"><span class="name">' + esc(r.name) + '</span><span class="track"><div class="bar" style="width:' + (100 * r.value / max).toFixed(1) + '%"></div></span><span class="val">' + usd(r.value) + '</span></div>').join('');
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
    '<a class="back" href="#">← All projects</a>' +
    '<div class="titlebar"><h2>' + esc(x.p.name || repo) + '</h2><span class="state ' + (x.blocked.length ? 'blocked' : x.active.length || x.agents.length ? 'running' : '') + '">' + (x.blocked.length ? 'Needs you' : x.active.length || x.agents.length ? 'Running' : 'Idle') + '</span><div class="envs">' + envPills(repo) + '</div></div>' +
    '<div class="links">' + links.map(([l, u]) => '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + l + ' ↗</a>').join('') + '</div>' +
    '<section class="row">' +
      '<div class="card"><h2>Now</h2><p class="desc">' + (x.active.length > 1 ? x.active.length + ' tickets in parallel, ' : 'Tickets in flight, ') + x.agents.length + ' agent' + (x.agents.length === 1 ? '' : 's') + ' working right now, and who needs you</p><div class="running-list">' +
        (x.active.length || x.blocked.length || x.agents.length
          ? [...x.active, ...x.blocked].map((t) => '<div class="r"><span class="pill ' + esc(t.status.replace(/ /g, '-')) + '">' + esc(t.status) + '</span><span>#' + t.number + ' ' + esc(t.title || '') + '</span>' + agentChips(x.agents.filter((a) => a.number === t.number)) + '</div>').join('') +
            (designAgents(x).length ? '<div class="r"><span class="pill">Design</span><span>project-level work</span>' + agentChips(designAgents(x)) + '</div>' : '')
          : '<div class="empty">Nothing running right now.</div>') +
        '</div>' + colsBar(x.counts) + '</div>' +
      '<div class="card"><h2>Live activity</h2><p class="desc">Pipeline steps, board moves and finished agents — updates as they happen</p><div class="feed">' +
        (x.feed.length ? x.feed.slice(0, 60).map((f) => { const key = f.at + f.msg; const fresh = seen.size && !seen.has(key); seen.add(key); return '<div class="ev' + (fresh ? ' new' : '') + '"><span class="when" data-tip="' + esc(new Date(f.at).toLocaleString()) + '">' + hhmm(f.at) + '</span><span class="k">#' + (f.n ?? '–') + '</span><span>' + esc(f.msg) + '</span></div>'; }).join('') : '<div class="empty">No activity yet.</div>') +
      '</div></div>' +
    '</section>' +
    '<section class="tiles">' + [
      ['Tickets done', String(done.length), x.tickets.length + ' tracked'],
      ['First time right', done.length ? Math.round(100 * ftr / done.length) + ' %' : '—', 'Done with no fix round and no block'],
      ['Cost per done ticket', done.length ? usd(doneCost / done.length) : '—', 'agent work only'],
      ['Lead time', lead.length ? mins(lead.reduce((a, b) => a + b, 0) / lead.length) : '—', 'average, created → Done'],
      ['Total agent cost', usd(x.cost), 'API list price'],
    ].map(([l, v, n]) => '<div class="tile"><div class="label">' + l + '</div><div class="value">' + v + '</div><div class="note">' + n + '</div></div>').join('') + '</section>' +
    '<section class="row"><div class="card"><h2>Cost by role</h2><p class="desc">API list price of the tokens each role used</p>' + hbars(group(usage, (u) => u.role)) + '</div>' +
      '<div class="card"><h2>Cost by model</h2><p class="desc">Same spend, split by model</p>' + hbars(group(usage, (u) => shortModel(u.model))) + '</div></section>' +
    '<section class="card"><h2>Cost per day</h2><p class="desc">Agent work by the day it finished</p>' + (dayRows.length ? '<div class="vbars">' + dayRows.map(([d, v]) => '<div class="col" data-tip="' + esc('<b>' + d + '</b><br>' + usd(v)) + '"><div class="bar" style="height:' + (100 * v / dmax).toFixed(1) + '%"></div></div>').join('') + '</div><div class="axis"><span>' + dayRows[0][0] + '</span><span>max ' + usd(dmax) + '/day</span><span>' + dayRows[dayRows.length - 1][0] + '</span></div>' : '<div class="empty">No agent work recorded yet.</div>') + '</section>' +
    '<section class="card"><h2>Tickets</h2><p class="desc">Newest first. Lead time = created → Done.</p><div class="tablewrap">' + (x.tickets.length ? '<table><thead><tr><th>#</th><th>Title</th><th>Status</th><th class="num">Cost</th><th class="num">Agent time</th><th class="num">Fix rounds</th><th class="num">Blocks</th><th class="num">Lead time</th></tr></thead><tbody>' +
      x.tickets.map((t) => '<tr><td>' + t.number + '</td><td>' + esc(t.title || '—') + '</td><td><span class="pill ' + esc(t.status.replace(/ /g, '-')) + '">' + esc(t.status) + '</span></td><td class="num">' + usd(t.cost_usd) + '</td><td class="num">' + mins(t.agent_ms) + '</td><td class="num">' + t.fix_rounds + '</td><td class="num">' + t.blocks + '</td><td class="num">' + (t.done_at ? mins(Date.parse(t.done_at) - Date.parse(t.created)) : '—') + '</td></tr>').join('') + '</tbody></table>' : '<div class="empty">No tickets yet.</div>') + '</div></section>';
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
  setupHtml = checks.map((c) => '<div class="check"><span class="' + (c.ok ? 'ok' : 'bad') + '">' + (c.ok ? '✔' : '✖') + '</span><b>' + esc(c.name) + '</b><pre>' + esc(c.ok ? (c.hint || c.detail) : c.fix + '\\n' + c.detail) + '</pre></div>').join('');
  if ($('setup')) $('setup').innerHTML = setupHtml;
}
function stream() {
  const es = new EventSource(q('/api/stream'));
  es.addEventListener('hello', () => { $('live').classList.add('on'); $('live').textContent = 'live'; });
  es.addEventListener('changed', () => load());
  es.onerror = () => { $('live').classList.remove('on'); $('live').textContent = 'reconnecting…'; };
}
addEventListener('hashchange', () => { scrollTo(0, 0); render(); });
load().then(() => { loadEnv(); setup(); });
if (new URLSearchParams(location.search).has('static')) $('live').textContent = 'snapshot'; else stream(); // ?static=1 for screenshots
setInterval(loadEnv, 30000);
setInterval(render, 60000); // keep "x min ago" fresh
</script>
</body>
</html>`;
