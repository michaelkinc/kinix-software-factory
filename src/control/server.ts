#!/usr/bin/env node
/**
 * KSF Control — local dashboard over ~/.ksf/ksf.db (all KSF projects on this machine) + setup checks.
 * Security: binds 127.0.0.1 only, random token required on every request (like Jupyter), Host header
 * must be the loopback address (DNS-rebinding guard). Secrets are never read or stored here.
 */
import { execFile } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { promisify } from 'node:util';
import { Store } from '../store/db.ts';
import { PAGE } from './page.ts';

const run = promisify(execFile);
const token = process.env.KSF_CONTROL_TOKEN ?? randomBytes(18).toString('base64url');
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

function send(res: ServerResponse, status: number, type: string, body: string) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
  res.end(body);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
  if (!authorized(req, url)) return send(res, 403, 'text/plain', 'KSF Control: missing or wrong token. Open the URL printed by /ksf:start.');
  try {
    if (url.pathname === '/') return send(res, 200, 'text/html; charset=utf-8', PAGE);
    if (url.pathname === '/api/data') return send(res, 200, 'application/json', JSON.stringify(store.dashboard()));
    if (url.pathname === '/api/setup') return send(res, 200, 'application/json', JSON.stringify(await setupChecks()));
    return send(res, 404, 'text/plain', 'not found');
  } catch (e) {
    return send(res, 500, 'text/plain', (e as Error).message);
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`KSF Control: http://127.0.0.1:${port}/?token=${token}`);
});
