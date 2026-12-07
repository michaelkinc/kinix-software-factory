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
@media (max-width: 520px) { header { padding: 12px 16px; } .hbar { grid-template-columns: 76px 1fr 60px; } .check { grid-template-columns: 22px 1fr; } .check pre { grid-column: 2; } }
</style>
</head>
<body>
<header>
  <h1>🏭 KSF Control</h1>
  <span class="sub">Kinix Software Factory — every project on this machine</span>
  <span class="spacer"></span>
  <label class="sub" for="repo">Project</label>
  <select id="repo"><option value="">All projects</option></select>
  <button id="theme" title="Toggle light/dark">◐</button>
</header>
<main>
  <section class="tiles" id="tiles"></section>
  <section class="row">
    <div class="card"><h2>Cost by role</h2><p class="desc">API list price of the tokens each role used</p><div id="byRole"></div></div>
    <div class="card"><h2>Cost by model</h2><p class="desc">Same spend, split by model</p><div id="byModel"></div></div>
  </section>
  <section class="card"><h2>Cost per day</h2><p class="desc">All agent work, by the day it finished</p><div id="daily"></div></section>
  <section class="card"><h2>Tickets</h2><p class="desc">Newest first. Lead time = created → Done.</p><div class="tablewrap" id="tickets"></div></section>
  <section class="card"><h2>Setup</h2><p class="desc">What KSF needs on this machine. Secrets go to GitHub Secrets or the Keychain — never into files agents read.</p><div id="setup"><div class="empty">checking…</div></div></section>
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
  el.innerHTML = rows.map((r) => '<div class="hbar" data-tip="' + esc('<b>' + esc(r.name) + '</b><br>' + usd(r.value) + ' · ' + mins(r.ms) + ' agent time · ' + r.agents + ' agent runs') + '">' +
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
    ['First time right', done.length ? Math.round(100 * ftr / done.length) + ' %' : '—', 'Done with no fix round and no block'],
    ['Cost per done ticket', done.length ? usd(doneCost / done.length) : '—', 'agent work only'],
    ['Lead time', lead.length ? mins(avgLead) : '—', 'average, created → Done'],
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
    tickets.map((t) => '<tr><td>' + t.number + '</td>' + (repo ? '' : '<td>' + esc(t.repo.split('/')[1]) + '</td>') + '<td>' + esc(t.title || '—') + '</td><td><span class="pill ' + esc(t.status.replace(/ /g, '-')) + '">' + esc(t.status) + '</span></td>' +
      '<td class="num">' + usd(t.cost_usd) + '</td><td class="num">' + mins(t.agent_ms) + '</td><td class="num">' + t.fix_rounds + '</td><td class="num">' + t.blocks + '</td><td class="num">' + (t.done_at ? mins(Date.parse(t.done_at) - Date.parse(t.created)) : '—') + '</td></tr>').join('') +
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
  $('setup').innerHTML = checks.map((c) => '<div class="check"><span class="' + (c.ok ? 'ok' : 'bad') + '">' + (c.ok ? '✔' : '✖') + '</span><b>' + esc(c.name) + '</b><pre>' + esc(c.ok ? (c.hint || c.detail) : c.fix + '\\n' + c.detail) + '</pre></div>').join('');
}
$('repo').onchange = render;
load(); setup();
setInterval(load, 15000);
</script>
</body>
</html>`;
