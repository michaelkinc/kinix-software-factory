/**
 * Project bootstrap for /ksf:new — deterministic, run once after the human approved the design:
 * git repo, KSF templates filled from the interview, GitHub repo with develop/master, labels and board,
 * and the self-hosted runner on the deploy host. It is the only commit made outside the pipeline.
 */
import { execFile } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { parseDocument } from 'yaml';
import { parseConfig } from './core/config.ts';
import { Factory, KsfError } from './factory.ts';

const run = promisify(execFile);
const sh = async (cmd: string, args: string[], cwd: string) => (await run(cmd, args, { cwd, maxBuffer: 16 * 1024 * 1024 })).stdout.trim();

export interface BootstrapInput {
  root: string;
  owner: string;
  repo: string;
  name: string;
  description: string;
  areas: Record<string, { paths: string[]; agent: 'backend' | 'frontend'; verify: string; format?: string }>;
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
  doc.set('areas', doc.createNode(i.areas));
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
