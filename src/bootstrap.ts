/**
 * Project setup for /ksf:new — deterministic, run FIRST (before the interview) so the project is on the
 * dashboard and every agent's cost is in the ledger from the start: git repo, KSF templates, GitHub repo
 * with develop/master, labels and board, and the self-hosted runner on the deploy host.
 * After the design is approved, commitDesign() writes the real areas and commits the docs to develop.
 * Those two are the only commits made outside the pipeline.
 */
import { execFile } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { parseDocument } from 'yaml';
import { type KsfConfig, parseConfig } from './core/config.ts';
import { Factory, KsfError } from './factory.ts';
import { Store } from './store/db.ts';

const run = promisify(execFile);
const sh = async (cmd: string, args: string[], cwd: string) => (await run(cmd, args, { cwd, maxBuffer: 16 * 1024 * 1024 })).stdout.trim();

export type Areas = Record<string, { paths: string[]; agent: 'backend' | 'frontend'; verify: string; format?: string }>;

export interface BootstrapInput {
  root: string;
  owner: string;
  repo: string;
  name: string;
  description: string;
  /** Optional at setup time — the template's placeholder areas are used until commitDesign() sets the real ones. */
  areas?: Areas;
  deployHost?: string;
  stagingPort?: number;
  productionPort?: number;
  private?: boolean;
}

function templatesDir(): string {
  const root = process.env.CLAUDE_PLUGIN_ROOT;
  return root ? join(root, 'templates') : new URL('../templates/', import.meta.url).pathname;
}

/** Fill the ksf.yml template, keeping its comments. Pure, so it is testable. */
export function renderKsfYml(template: string, i: Omit<BootstrapInput, 'root'>): string {
  const doc = parseDocument(template);
  doc.setIn(['project', 'name'], i.name);
  doc.setIn(['project', 'description'], i.description);
  doc.setIn(['github', 'owner'], i.owner);
  doc.setIn(['github', 'repo'], i.repo);
  if (i.areas && Object.keys(i.areas).length) doc.set('areas', doc.createNode(i.areas));
  if (i.deployHost) doc.setIn(['deploy', 'host'], i.deployHost);
  else doc.delete('deploy');
  if (i.stagingPort) doc.setIn(['environments', 'staging_port'], i.stagingPort);
  if (i.productionPort) doc.setIn(['environments', 'production_port'], i.productionPort);
  const text = doc.toString();
  parseConfig(text); // fail early on an invalid result
  return text;
}

export async function bootstrap(i: BootstrapInput) {
  const steps: string[] = [];
  const t = templatesDir();
  if (!existsSync(join(t, '.ksf', 'ksf.yml'))) throw new KsfError(`KSF templates not found in ${t}`);
  if (existsSync(join(i.root, '.ksf', 'ksf.yml'))) throw new KsfError(`${i.root} is already a KSF project.`);

  if (!existsSync(join(i.root, '.git'))) {
    await sh('git', ['init', '-b', 'master'], i.root);
    steps.push('git init (master)');
  }
  const write = (rel: string, content: string, mode?: number) => {
    const p = join(i.root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, content);
    if (mode) chmodSync(p, mode);
  };
  write('.ksf/ksf.yml', renderKsfYml(readFileSync(join(t, '.ksf', 'ksf.yml'), 'utf8'), i));
  write('.ksf/deploy.sh', readFileSync(join(t, '.ksf', 'deploy.sh'), 'utf8'), 0o755);
  write('.github/workflows/ksf.yml', readFileSync(join(t, '.github', 'workflows', 'ksf.yml'), 'utf8'));
  const settingsPath = join(i.root, '.claude', 'settings.json');
  const tpl = JSON.parse(readFileSync(join(t, '.claude', 'settings.json'), 'utf8'));
  const existing = existsSync(settingsPath) ? JSON.parse(readFileSync(settingsPath, 'utf8')) : {};
  const merged = { ...existing, ...tpl, permissions: { ...existing.permissions, ask: [...new Set([...(existing.permissions?.ask ?? []), ...tpl.permissions.ask])] } };
  write('.claude/settings.json', `${JSON.stringify(merged, null, 2)}\n`);
  if (!existsSync(join(i.root, 'CLAUDE.md'))) copyFileSync(join(t, 'CLAUDE.md'), join(i.root, 'CLAUDE.md'));
  mkdirSync(join(i.root, '.ksf', 'notes'), { recursive: true });
  if (!existsSync(join(i.root, '.ksf', 'notes', 'index.md'))) write('.ksf/notes/index.md', `# ${i.name} — chief's notes\n\n`);
  const f = Factory.load(i.root);
  f.ensureGitignore();
  steps.push('templates: ksf.yml, settings.json, CI workflow, deploy.sh, CLAUDE.md, .gitignore');

  await sh('git', ['add', '-A'], i.root);
  const staged = await sh('git', ['diff', '--cached', '--name-only'], i.root);
  if (staged) {
    await sh('git', ['commit', '-q', '-m', `Kinix Software Factory: set up ${i.name}`], i.root);
    steps.push('initial commit');
  }
  const hasRemote = await sh('git', ['remote', 'get-url', 'origin'], i.root).then(() => true, () => false);
  if (!hasRemote) {
    await sh('gh', ['repo', 'create', `${i.owner}/${i.repo}`, i.private === false ? '--public' : '--private', '--source', '.', '--remote', 'origin', '--push'], i.root);
    steps.push(`GitHub repo ${i.owner}/${i.repo} created`);
  } else {
    await sh('git', ['push', '-u', 'origin', 'HEAD'], i.root);
  }
  const branch = await sh('git', ['branch', '--show-current'], i.root);
  const develop = f.config.branches.develop;
  if (branch !== develop) {
    await sh('git', ['branch', '-f', develop, 'HEAD'], i.root);
    await sh('git', ['push', '-u', 'origin', develop], i.root);
    await sh('git', ['switch', '-q', develop], i.root);
    steps.push(`branch ${develop} pushed and checked out`);
  }
  await f.gh.rest('PATCH', `repos/${i.owner}/${i.repo}`, { default_branch: develop }).catch(() => undefined);

  const setup = await f.setup();
  steps.push(`board ${setup.boardUrl}, ${setup.labelsCreated.length} labels`);
  if (setup.gitignored.length || setup.projectNumber) {
    await sh('git', ['add', '-A'], i.root);
    const more = await sh('git', ['diff', '--cached', '--name-only'], i.root);
    if (more) {
      // the board number in ksf.yml: a config-only commit straight to develop, still during bootstrap
      await sh('git', ['commit', '-q', '-m', 'KSF: record the project board'], i.root);
      await sh('git', ['push', '-q', 'origin', develop], i.root);
    }
  }
  let runner: string | undefined;
  if (i.deployHost) {
    const fresh = Factory.load(i.root);
    const r = await fresh.registerRunner();
    runner = r.runners.map((x) => `${x.name} (${x.status})`).join(', ');
    steps.push(`runner on ${i.deployHost}: ${runner}`);
  }
  return { steps, board: setup.boardUrl, environments: Factory.load(i.root).environments() };
}

/** Extract host and port from a registry URL like http://michael--mac-mini:8081. */
function hostPort(url: string | null): { host?: string; port?: number } {
  if (!url) return {};
  try {
    const u = new URL(url);
    return { host: u.hostname, port: u.port ? Number(u.port) : undefined };
  } catch {
    return {};
  }
}

/** Ports something already listens on at an SSH host (best effort, a few seconds at most). */
async function listeningPorts(host: string): Promise<number[]> {
  try {
    const { stdout } = await run('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', host, 'lsof -nP -iTCP -sTCP:LISTEN 2>/dev/null || ss -tlnH 2>/dev/null'], { timeout: 12_000 });
    return [...new Set([...stdout.matchAll(/:(\d{2,5})\b/g)].map((m) => Number(m[1])))];
  } catch {
    return [];
  }
}

const firstFree = (from: number, used: Set<number>) => {
  let p = from;
  while (used.has(p)) p++;
  return p;
};

/**
 * Where to deploy a new project: the hosts other KSF projects on this machine deploy to, the ports they
 * use, and a concrete suggestion (same host as the most recent project, next free staging/production port).
 * Pure registry + optional SSH probe; no ksf.yml needed, so /ksf:new can call it before anything exists.
 */
export async function deployOptions(opts: { store?: Store; probe?: boolean } = {}) {
  const store = opts.store ?? new Store();
  const hosts = new Map<string, { host: string; projects: string[]; ports: Set<number> }>();
  for (const p of store.projects()) {
    let host: string | undefined;
    const ports: number[] = [];
    const yml = join(p.root, '.ksf', 'ksf.yml');
    if (existsSync(yml)) {
      try {
        const c: KsfConfig = parseConfig(readFileSync(yml, 'utf8'));
        host = c.deploy.host;
        ports.push(c.environments.staging_port, c.environments.production_port);
      } catch {
        // fall back to the registry URLs
      }
    }
    for (const url of [p.staging_url, p.production_url]) {
      const hp = hostPort(url);
      host ??= hp.host;
      if (hp.port) ports.push(hp.port);
    }
    if (!host) continue;
    const h = hosts.get(host) ?? { host, projects: [], ports: new Set<number>() };
    h.projects.push(p.repo);
    for (const port of ports) h.ports.add(port);
    hosts.set(host, h);
  }
  const known = [...hosts.values()];
  const host = known[0]?.host;
  let suggestion: { host: string; staging_port: number; production_port: number; why: string } | undefined;
  if (host) {
    const used = new Set([...(known[0]?.ports ?? [])]);
    let probed = false;
    if (opts.probe !== false) {
      const live = await listeningPorts(host);
      probed = live.length > 0;
      for (const port of live) used.add(port);
    }
    const staging = firstFree(8080, used);
    used.add(staging);
    const production = firstFree(8000, used);
    suggestion = {
      host, staging_port: staging, production_port: production,
      why: `${host} already runs ${known[0]!.projects.join(', ')}; ${staging}/${production} are not used by any KSF project${probed ? ' nor by anything listening on the host' : ' (host not probed)'}.`,
    };
  }
  return {
    known: known.map((h) => ({ host: h.host, projects: h.projects, ports_in_use: [...h.ports].sort((a, b) => a - b) })),
    suggestion,
    note: suggestion ? undefined : 'No KSF project on this machine yet — ask which SSH host with Docker should run staging and production (or none for now).',
  };
}

/**
 * /ksf:new, after the design and story map are approved: write the real areas into ksf.yml, sync the area
 * labels, and commit the design (docs/, CLAUDE.md, .claude/rules/, .ksf/notes/, .ksf/ksf.yml) to develop.
 * Refused once a PR has been merged — after that, everything goes through tickets.
 */
export async function commitDesign(i: { root: string; areas?: Areas; message?: string }) {
  let f = Factory.load(i.root);
  const develop = f.config.branches.develop;
  const merged = (await f.gh.rest('GET', `repos/${f.repo.owner}/${f.repo.repo}/pulls?state=closed&base=${develop}&per_page=20`)) as { merged_at: string | null }[];
  if (merged.some((p) => p.merged_at)) throw new KsfError('A PR is already merged into develop — design and config changes now go through tickets.');
  const branch = await sh('git', ['branch', '--show-current'], i.root);
  if (branch !== develop) throw new KsfError(`Check out ${develop} first (current branch: ${branch}).`);

  const steps: string[] = [];
  if (i.areas && Object.keys(i.areas).length) {
    const path = join(i.root, '.ksf', 'ksf.yml');
    const doc = parseDocument(readFileSync(path, 'utf8'));
    doc.set('areas', doc.createNode(i.areas));
    const text = doc.toString();
    parseConfig(text);
    writeFileSync(path, text);
    f = Factory.load(i.root);
    const setup = await f.setup();
    steps.push(`areas: ${Object.keys(i.areas).join(', ')}${setup.labelsCreated.length ? ` (+${setup.labelsCreated.length} labels)` : ''}`);
  }
  const paths = ['docs', 'CLAUDE.md', '.claude/rules', '.ksf/notes', '.ksf/ksf.yml'].filter((p) => existsSync(join(i.root, p)));
  await sh('git', ['add', '--', ...paths], i.root);
  const staged = (await sh('git', ['diff', '--cached', '--name-only'], i.root)).split('\n').filter(Boolean);
  if (!staged.length) return { steps: [...steps, 'nothing to commit'], files: [] };
  await sh('git', ['commit', '-q', '-m', i.message ?? 'KSF: product design, architecture and docs'], i.root);
  await sh('git', ['push', '-q', 'origin', develop], i.root);
  const sha = await sh('git', ['rev-parse', '--short', 'HEAD'], i.root);
  steps.push(`committed ${staged.length} files to ${develop} (${sha})`);
  return { steps, files: staged, sha };
}
