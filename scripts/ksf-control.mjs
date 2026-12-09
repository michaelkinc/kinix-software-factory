#!/usr/bin/env node
/**
 * Switch KSF Control (the local dashboard) on and off.
 *
 *   node scripts/ksf-control.mjs on [--open]   start it (or restart it with the current build) and print the URL
 *   node scripts/ksf-control.mjs off           stop it; it does not come back until `on`
 *   node scripts/ksf-control.mjs status        is it running? prints the URL
 *
 * Once on, it does not depend on any Claude session:
 *   macOS  → a LaunchAgent (restarts if it dies, starts again at login)
 *   Linux  → a systemd user service when systemd is available
 *   else   → a detached background process (Windows, containers); survives the session, not a reboot
 * The URL never changes: the token is kept in ~/.ksf/control-token (mode 600).
 * Plain Node, no dependencies, so it runs straight from the installed plugin.
 */
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const KSF_HOME = process.env.KSF_HOME ?? join(homedir(), '.ksf');
const PORT = Number(process.env.KSF_CONTROL_PORT ?? 7420);
const LABEL = 'com.kinix.ksf-control';
const BUILD = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'ksf-control.mjs');
const APP = join(KSF_HOME, 'ksf-control.mjs'); // a copy, so plugin updates or removal never pull the rug
const LOG = join(KSF_HOME, 'control.log');
const PIDFILE = join(KSF_HOME, 'control.pid');
const NODE_ARGS = ['--disable-warning=ExperimentalWarning', APP];
const ENV = { KSF_HOME, KSF_CONTROL_PORT: String(PORT) };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (cmd, args) => {
  try {
    return { ok: true, out: execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString() };
  } catch (e) {
    return { ok: false, out: String(e.stderr ?? e.message) };
  }
};

async function up() {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/`, { signal: AbortSignal.timeout(1500) });
    return r.status === 403; // KSF Control answers 403 without the token
  } catch {
    return false;
  }
}
async function waitFor(want, ms = 15_000) {
  for (let t = 0; t < ms; t += 250) {
    if ((await up()) === want) return true;
    await sleep(250);
  }
  return false;
}
function url() {
  const token = existsSync(join(KSF_HOME, 'control-token')) ? readFileSync(join(KSF_HOME, 'control-token'), 'utf8').trim() : '';
  return `http://127.0.0.1:${PORT}/?token=${token}`;
}

function mode() {
  if (process.env.KSF_CONTROL_MODE) return process.env.KSF_CONTROL_MODE; // launchd | systemd | process
  if (process.platform === 'darwin') return 'launchd';
  if (process.platform === 'linux' && sh('systemctl', ['--user', 'show-environment']).ok) return 'systemd';
  return 'process';
}

// ── macOS ──
const DOMAIN = process.platform === 'darwin' ? `gui/${process.getuid()}` : '';
const PLIST = join(homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
async function launchdOff() {
  sh('launchctl', ['bootout', `${DOMAIN}/${LABEL}`]);
  for (let t = 0; t < 10_000 && sh('launchctl', ['print', `${DOMAIN}/${LABEL}`]).ok; t += 250) await sleep(250); // bootout is async
  rmSync(PLIST, { force: true });
}
async function launchdOn() {
  await launchdOff();
  mkdirSync(dirname(PLIST), { recursive: true });
  const env = { PATH: `${dirname(process.execPath)}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin`, ...ENV };
  writeFileSync(PLIST, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>${[process.execPath, ...NODE_ARGS].map((a) => `<string>${xml(a)}</string>`).join('')}</array>
  <key>EnvironmentVariables</key>
  <dict>${Object.entries(env).map(([k, v]) => `<key>${k}</key><string>${xml(v)}</string>`).join('')}</dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>5</integer>
  <key>StandardOutPath</key><string>${xml(LOG)}</string>
  <key>StandardErrorPath</key><string>${xml(LOG)}</string>
</dict>
</plist>
`);
  const r = sh('launchctl', ['bootstrap', DOMAIN, PLIST]);
  if (!r.ok) throw new Error(`launchctl bootstrap failed: ${r.out.trim()}`);
}

// ── Linux (systemd --user) ──
const UNIT = join(homedir(), '.config', 'systemd', 'user', 'ksf-control.service');
function systemdOff() {
  sh('systemctl', ['--user', 'disable', '--now', 'ksf-control.service']);
  rmSync(UNIT, { force: true });
  sh('systemctl', ['--user', 'daemon-reload']);
}
function systemdOn() {
  mkdirSync(dirname(UNIT), { recursive: true });
  const q = (a) => `"${a.replace(/"/g, '\\"')}"`;
  writeFileSync(UNIT, `[Unit]
Description=KSF Control (Kinix Software Factory dashboard)

[Service]
ExecStart=${[process.execPath, ...NODE_ARGS].map(q).join(' ')}
${Object.entries(ENV).map(([k, v]) => `Environment=${k}=${v}`).join('\n')}
Restart=always
RestartSec=5
StandardOutput=append:${LOG}
StandardError=append:${LOG}

[Install]
WantedBy=default.target
`);
  sh('systemctl', ['--user', 'daemon-reload']);
  const r = sh('systemctl', ['--user', 'enable', '--now', 'ksf-control.service']);
  if (!r.ok) throw new Error(`systemctl failed: ${r.out.trim()}`);
  sh('systemctl', ['--user', 'restart', 'ksf-control.service']);
}

// ── anything else: detached process ──
function processOff() {
  if (!existsSync(PIDFILE)) return;
  const pid = Number(readFileSync(PIDFILE, 'utf8'));
  try {
    process.kill(pid);
  } catch {
    // already gone
  }
  rmSync(PIDFILE, { force: true });
}
function processOn() {
  processOff();
  const out = openSync(LOG, 'a');
  const child = spawn(process.execPath, NODE_ARGS, { detached: true, stdio: ['ignore', out, out], env: { ...process.env, ...ENV }, windowsHide: true });
  child.unref();
  writeFileSync(PIDFILE, String(child.pid));
}

/** An instance started by hand (or by an old KSF version) holds the port — stop it. */
function killStray() {
  const r = sh('lsof', ['-ti', `tcp:${PORT}`, '-sTCP:LISTEN']);
  for (const pid of r.ok ? r.out.split(/\s+/).filter(Boolean) : []) {
    try {
      process.kill(Number(pid));
    } catch {
      // not ours to kill, or already gone
    }
  }
}

async function off(m) {
  if (m === 'launchd') await launchdOff();
  else if (m === 'systemd') systemdOff();
  processOff(); // also cleans up a detached instance left from an earlier mode
}

function openBrowser(u) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [u]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', u]] : ['xdg-open', [u]];
  try {
    spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
  } catch {
    // no browser here — the URL is printed anyway
  }
}

const cmd = process.argv[2] ?? 'status';
const m = mode();
if (cmd === 'on') {
  if (!existsSync(BUILD)) throw new Error(`missing ${BUILD} — the plugin build is incomplete`);
  mkdirSync(KSF_HOME, { recursive: true });
  await off(m);
  if (await up()) {
    killStray();
    await waitFor(false, 5000);
  }
  copyFileSync(BUILD, APP);
  if (m === 'launchd') await launchdOn();
  else if (m === 'systemd') systemdOn();
  else processOn();
  if (!(await waitFor(true))) {
    console.error(`KSF Control did not come up — see ${LOG}`);
    if (existsSync(LOG)) console.error(readFileSync(LOG, 'utf8').split('\n').slice(-15).join('\n'));
    process.exit(1);
  }
  console.log(`KSF Control is ON (${m}): ${url()}`);
  if (process.argv.includes('--open')) openBrowser(url());
} else if (cmd === 'off') {
  await off(m);
  if (await up()) {
    killStray();
    await waitFor(false, 5000);
  }
  console.log((await up()) ? `KSF Control is still answering on port ${PORT} — something else holds it` : 'KSF Control is OFF.');
} else if (cmd === 'status') {
  console.log((await up()) ? `KSF Control is ON (${m}): ${url()}` : 'KSF Control is OFF. Switch it on with /ksf:start or `ksf on`.');
} else {
  console.error('usage: ksf-control.mjs on [--open] | off | status');
  process.exit(2);
}
