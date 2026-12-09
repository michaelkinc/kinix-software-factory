#!/usr/bin/env node
/**
 * `ksf` — switch the whole Kinix Software Factory on and off from a terminal.
 *
 *   ksf on        enable the plugin (new Claude Code sessions load it) and start KSF Control
 *   ksf off       stop KSF Control and disable the plugin everywhere
 *   ksf status    plugin version and state, dashboard state and URL
 *   ksf install-cli   put the `ksf` command on PATH (~/.local/bin); /ksf:start does this for you
 *
 * The command lives in ~/.ksf/bin (a copy), so it keeps working while the plugin is disabled, and it
 * refreshes itself from the installed plugin on every run. Sessions already open keep the plugin until
 * they are restarted — that is how Claude Code loads plugins.
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN = 'ksf@kinix';
const KSF_HOME = process.env.KSF_HOME ?? join(homedir(), '.ksf');
const HERE = dirname(fileURLToPath(import.meta.url));
const MIRROR = { bin: join(KSF_HOME, 'bin'), dist: join(KSF_HOME, 'dist') };
const win = process.platform === 'win32';

function claude(args) {
  try {
    return { ok: true, out: execFileSync('claude', args, { stdio: ['ignore', 'pipe', 'pipe'], shell: win }).toString() };
  } catch (e) {
    return { ok: false, out: String(e.stderr ?? e.message) };
  }
}

/** The user-scope install of the plugin, from Claude Code itself. */
function installed() {
  const r = claude(['plugin', 'list', '--json']);
  if (!r.ok) return undefined;
  try {
    return JSON.parse(r.out).filter((p) => p.id === PLUGIN);
  } catch {
    return undefined;
  }
}

/** Keep ~/.ksf/bin and ~/.ksf/dist in step with the installed plugin (or with this checkout). */
function mirror(fromRoot) {
  for (const d of Object.values(MIRROR)) mkdirSync(d, { recursive: true });
  const files = [['scripts/ksf.mjs', MIRROR.bin], ['scripts/ksf-control.mjs', MIRROR.bin], ['dist/ksf-control.mjs', MIRROR.dist]];
  for (const [rel, to] of files) {
    const src = join(fromRoot, rel);
    const dst = join(to, rel.split('/').pop());
    if (existsSync(src) && resolve(src) !== resolve(dst)) copyFileSync(src, dst);
  }
}

function pluginRoot(list) {
  const user = list?.find((p) => p.scope === 'user');
  if (user?.installPath && existsSync(join(user.installPath, 'scripts', 'ksf.mjs'))) return user.installPath;
  const self = resolve(HERE, '..');
  return existsSync(join(self, 'dist', 'ksf-control.mjs')) ? self : undefined;
}

function control(cmd, extra = []) {
  const script = join(MIRROR.bin, 'ksf-control.mjs');
  if (!existsSync(script)) return `KSF Control is not set up yet — run /ksf:start once.`;
  try {
    return execFileSync(process.execPath, [script, cmd, ...extra], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  } catch (e) {
    return String(e.stdout ?? '') + String(e.stderr ?? e.message);
  }
}

function installCli() {
  const dir = join(homedir(), '.local', 'bin');
  mkdirSync(dir, { recursive: true });
  const target = join(MIRROR.bin, 'ksf.mjs');
  if (win) {
    writeFileSync(join(dir, 'ksf.cmd'), `@echo off\r\n"${process.execPath}" "${target}" %*\r\n`);
  } else {
    const f = join(dir, 'ksf');
    writeFileSync(f, `#!/bin/sh\nexec "${process.execPath}" "${target}" "$@"\n`);
    chmodSync(f, 0o755);
  }
  const onPath = (process.env.PATH ?? '').split(delimiter).some((p) => resolve(p) === resolve(dir));
  return onPath ? `\`ksf\` is ready (${dir}).` : `\`ksf\` is installed in ${dir}, which is not on your PATH yet — add it, e.g. echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc`;
}

function describe(list) {
  if (!list) return 'Plugin: cannot ask Claude Code (is `claude` on PATH?)';
  if (!list.length) return `Plugin: not installed — claude plugin marketplace add michaelkinc/kinix-software-factory && claude plugin install ${PLUGIN}`;
  const lines = list.map((p) => `Plugin ${p.version} (${p.scope}${p.projectPath ? ` ${p.projectPath}` : ''}): ${p.enabled ? 'ON' : 'OFF'}`);
  const user = list.find((p) => p.scope === 'user');
  for (const p of list) {
    if (p.scope !== 'user' && user && p.version !== user.version)
      lines.push(`  ⚠ ${p.projectPath} pins an older copy (${p.version}); fix: cd "${p.projectPath}" && claude plugin uninstall ${PLUGIN} --scope ${p.scope}`);
  }
  return lines.join('\n');
}

const cmd = process.argv[2] ?? 'status';
let list = installed();
const root = pluginRoot(list);
if (root) mirror(root);

if (cmd === 'on') {
  const r = claude(['plugin', 'enable', PLUGIN, '--scope', 'user']);
  if (!r.ok && !/already enabled/i.test(r.out)) console.error(r.out.trim());
  console.log(control('on'));
  list = installed();
  console.log(describe(list));
  console.log('Restart open Claude Code sessions (or T3 Code) to load the plugin.');
} else if (cmd === 'off') {
  console.log(control('off'));
  // every scope where it is enabled, so a project's own settings cannot keep it on
  for (const p of list ?? []) {
    if (!p.enabled) continue;
    const args = ['plugin', 'disable', PLUGIN, '--scope', p.scope];
    const r = p.projectPath
      ? (() => { try { return { ok: true, out: execFileSync('claude', args, { cwd: p.projectPath, stdio: ['ignore', 'pipe', 'pipe'], shell: win }).toString() }; } catch (e) { return { ok: false, out: String(e.stderr ?? e.message) }; } })()
      : claude(args);
    if (!r.ok && !/already disabled/i.test(r.out)) console.error(r.out.trim());
  }
  console.log(describe(installed()));
  console.log('Restart open Claude Code sessions (or T3 Code) to unload it. `ksf on` switches everything back on.');
} else if (cmd === 'status') {
  console.log(describe(list));
  console.log(control('status'));
} else if (cmd === 'install-cli') {
  console.log(installCli());
} else {
  console.error('usage: ksf on | off | status | install-cli');
  process.exit(2);
}
