import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';

/**
 * The main repository root, even when called from inside a ticket worktree (.ksf/wt/<n>):
 * the git common dir always points at the main checkout's .git.
 */
export function findRepoRoot(from: string = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()): string | undefined {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: from, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return dirname(common);
  } catch {
    return undefined;
  }
}

export function currentBranch(cwd: string): string | undefined {
  try {
    return execFileSync('git', ['branch', '--show-current'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || undefined;
  } catch {
    return undefined;
  }
}
