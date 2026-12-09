#!/usr/bin/env node
/**
 * KSF Control — local dashboard over ~/.ksf/ksf.db (all KSF projects on this machine) + setup checks.
 * Security: binds 127.0.0.1 only, random token required on every request (like Jupyter), Host header
 * must be the loopback address (DNS-rebinding guard). Secrets are never read or stored here.
 */
import { execFile } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { Store } from '../store/db.ts';
import { PAGE } from './page.ts';

const run = promisify(execFile);
// The token is stable across restarts (kept in ~/.ksf/control-token, mode 600), so the dashboard URL
// never changes — KSF Control runs as a LaunchAgent and may restart at any time.
function stableToken(): string {
  if (process.env.KSF_CONTROL_TOKEN) return process.env.KSF_CONTROL_TOKEN;
  const dir = join(process.env.KSF_HOME ?? join(homedir(), '.ksf'));
  const file = join(dir, 'control-token');
  if (existsSync(file)) {
    const t = readFileSync(file, 'utf8').trim();
    if (t.length >= 16) return t;
  }
  mkdirSync(dir, { recursive: true });
  const t = randomBytes(18).toString('base64url');
  writeFileSync(file, `${t}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
  return t;
}
const token = stableToken();
const port = Number(process.env.KSF_CONTROL_PORT ?? 7420);
const store = new Store();

function authorized(req: IncomingMessage, url: URL): boolean {
  const given = Buffer.from(url.searchParams.get('token') ?? '');
  const want = Buffer.from(token);
  const host = (req.headers.host ?? '').replace(/:\d+$/, '');
  return (host === '127.0.0.1' || host === 'localhost') && given.length === want.length && timingSafeEqual(given, want);
}

async function check(cmd: string, args: string[]): Promise<{ ok: boolean; detail: string }> {
  try {
    const { stdout, stderr } = await run(cmd, args, { timeout: 15_000, env: { ...process.env, PATH: `${process.env.PATH}:/usr/local/bin:/opt/homebrew/bin` } });
    return { ok: true, detail: `${stdout}${stderr}`.trim().split('\n').slice(0, 6).join('\n') };
  } catch (e: any) {
    return { ok: false, detail: `${e.stdout ?? ''}${e.stderr ?? e.message}`.trim().split('\n').slice(0, 6).join('\n') };
  }
}

async function setupChecks() {
  const [gh, docker, node] = await Promise.all([check('gh', ['auth', 'status']), check('docker', ['info', '--format', '{{.ServerVersion}}']), check('node', ['--version'])]);
  return [
    { name: 'GitHub CLI login', ...gh, fix: 'gh auth login', hint: gh.detail.includes('project') ? '' : 'needs the "project" scope: gh auth refresh -s project' },
    { name: 'Docker (previews)', ...docker, fix: 'start Docker Desktop' },
    { name: 'Node', ...node, fix: 'install Node ≥ 24' },
  ];
}

/** Staging/production health + deployed version per project, checked server-side (no CORS, no mixed content). */
async function envStatus() {
  const probe = async (base: string | null) => {
    if (!base) return null;
    try {
      const ctl = AbortSignal.timeout(3000);
      const health = await fetch(`${base}/health`, { signal: ctl });
      const version = await fetch(`${base}/version`, { signal: AbortSignal.timeout(3000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      return { url: base, up: health.ok, sha: typeof version?.sha === 'string' ? version.sha.slice(0, 7) : null };
    } catch {
      return { url: base, up: false, sha: null };
    }
  };
  const projects = store.dashboard().projects;
  return Object.fromEntries(await Promise.all(projects.map(async (p: any) => [p.repo, { staging: await probe(p.staging_url), production: await probe(p.production_url) }])));
}

/** Find agent-<id>.jsonl under a session's subagents dir (workflow agents live one or two levels deeper). */
function findTranscript(dir: string, id: string, depth = 0): string | undefined {
  if (depth > 3 || !existsSync(dir)) return undefined;
  const file = join(dir, `agent-${id}.jsonl`);
  if (existsSync(file)) return file;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const hit = findTranscript(join(dir, e.name), id, depth + 1);
    if (hit) return hit;
  }
  return undefined;
}

/**
 * SubagentStart does not say which ticket an agent works on. The pipeline puts [ksf:ticket=N] at the start of
 * every agent prompt, so read it from the agent's transcript once Claude Code has written it.
 */
const noTicket = new Set<string>();
function resolveAgentTickets() {
  for (const a of store.runningAgents()) {
    if (a.number != null || !a.hint || noTicket.has(a.agent_id)) continue;
    try {
      const file = findTranscript(a.hint, a.agent_id);
      if (!file) continue;
      const m = /\[ksf:ticket=(\d+)\]/.exec(readFileSync(file, 'utf8').slice(0, 20_000));
      if (m) store.setAgentTicket(a.agent_id, Number(m[1]));
      else noTicket.add(a.agent_id); // a design-phase agent (jury, docs): project-level, no ticket
    } catch {
      // best effort
    }
  }
}

const streams = new Set<ServerResponse>();
let lastVersion = store.version();
setInterval(() => {
  resolveAgentTickets();
  const v = store.version();
  if (v === lastVersion) return;
  lastVersion = v;
  for (const res of streams) res.write(`event: changed\ndata: ${v}\n\n`);
}, 1000).unref();
setInterval(() => {
  for (const res of streams) res.write(': keep-alive\n\n');
}, 25_000).unref();

function send(res: ServerResponse, status: number, type: string, body: string) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
  res.end(body);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
  if (!authorized(req, url)) return send(res, 403, 'text/plain', 'KSF Control: missing or wrong token. Open the URL printed by /ksf:start.');
  try {
    if (url.pathname === '/') return send(res, 200, 'text/html; charset=utf-8', PAGE);
    if (url.pathname === '/api/data') {
      resolveAgentTickets();
      return send(res, 200, 'application/json', JSON.stringify(store.dashboard()));
    }
    if (url.pathname === '/api/env') return send(res, 200, 'application/json', JSON.stringify(await envStatus()));
    if (url.pathname === '/api/stream') {
      // Server-Sent Events: the page refetches as soon as the factory records anything
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`event: hello\ndata: ${lastVersion}\n\n`);
      streams.add(res);
      req.on('close', () => streams.delete(res));
      return;
    }
    if (url.pathname === '/api/setup') return send(res, 200, 'application/json', JSON.stringify(await setupChecks()));
    return send(res, 404, 'text/plain', 'not found');
  } catch (e) {
    return send(res, 500, 'text/plain', (e as Error).message);
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`KSF Control: http://127.0.0.1:${port}/?token=${token}`);
});
