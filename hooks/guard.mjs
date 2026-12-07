#!/usr/bin/env node
/**
 * KSF PreToolUse guard. Plain Node, no dependencies, fails closed (hooks.json: onFailure block).
 * Outside a KSF project (no .ksf/ksf.yml) it allows everything immediately.
 * Exit 2 + stderr = block with a reason the agent sees.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { decide } from './guard-rules.mjs';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');

/** Main repo root: walk up from cwd; a ticket worktree (.ksf/wt/<n>) resolves to the repo that owns it. */
function ksfRoot(start) {
  if (!start) return undefined;
  const wt = /^(.*)\/\.ksf\/wt\/\d+(\/|$)/.exec(start);
  let dir = wt ? wt[1] : start;
  for (;;) {
    if (existsSync(join(dir, '.ksf', 'ksf.yml'))) return dir;
    const up = dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
}

const root = ksfRoot(process.env.CLAUDE_PROJECT_DIR) ?? ksfRoot(input.cwd);
if (!root) process.exit(0);

let develop = 'develop';
try {
  const m = /^\s*develop:\s*["']?([\w./-]+)/m.exec(readFileSync(join(root, '.ksf', 'ksf.yml'), 'utf8'));
  if (m) develop = m[1];
} catch {}

const reason = decide(input, {
  root,
  existsOnDevelop(rel) {
    for (const ref of [`origin/${develop}`, develop]) {
      try {
        execFileSync('git', ['cat-file', '-e', `${ref}:${rel}`], { cwd: root, stdio: 'ignore' });
        return true;
      } catch {}
    }
    return false;
  },
});

if (reason) {
  process.stderr.write(`KSF guard: ${reason}`);
  process.exit(2);
}
