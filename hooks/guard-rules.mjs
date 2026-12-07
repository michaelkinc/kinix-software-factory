/**
 * KSF guard rules — pure decision logic for the PreToolUse hook (see guard.mjs).
 *
 * Who is who comes from `agent_type` in the hook input:
 *   ksf:chief                 main thread of a KSF repo; talks, plans, orchestrates — never writes code
 *   ksf:backend, ksf:frontend developers; edit only inside their ticket worktree, never see holdout tests
 *   ksf:qa                    writes only hidden holdout tests and evidence
 *   ksf:architect             writes only docs, notes, CLAUDE.md and rules
 *   ksf:reviewer, ksf:ops     read-only (their tool lists have no Edit/Write either)
 *   (none)                    a human session without the chief — only the branch-safety rules apply
 *
 * decide() returns undefined to allow, or a reason string to block.
 */

const DEVS = new Set(['ksf:backend', 'ksf:frontend']);
const WRITERS = {
  'ksf:chief': ['docs/', '.ksf/notes/'],
  'ksf:architect': ['docs/', '.ksf/notes/', 'CLAUDE.md', '.claude/rules/'],
  'ksf:qa': ['.ksf/holdout/', '.ksf/evidence/'],
};
const PROTECTED_BRANCHES = ['develop', 'master', 'main'];
const TEST_FILE = /(^|\/)(test|tests|__tests__|spec)\/|\.(test|spec)\.[^/]+$|Tests?\.java$|_test\.(go|py)$|(^|\/)test_[^/]+\.py$/;
const SECRET_PATH = /(^|\/)\.env(\.[^/]*)?$|\.pem$|\.key$|(^|\/)secrets\/|(^|\/)\.ssh\/|(^|\/)\.aws\/|id_(rsa|ed25519)/;

/** Normalize a path to repo-relative with forward slashes; returns undefined when outside the repo. */
export function relToRoot(root, p) {
  if (!p) return undefined;
  const abs = p.startsWith('/') ? p : `${root}/${p}`;
  const norm = abs.replace(/\/+/g, '/').replace(/\/\.\//g, '/');
  if (norm === root) return '';
  return norm.startsWith(`${root}/`) ? norm.slice(root.length + 1) : undefined;
}

/** Paths a tool call touches (file_path, path, notebook_path, glob pattern). */
function pathsOf(tool, input) {
  const out = [];
  for (const k of ['file_path', 'path', 'notebook_path']) if (typeof input?.[k] === 'string') out.push(input[k]);
  if (tool === 'Glob' && typeof input?.pattern === 'string') out.push(input.pattern);
  return out;
}

function bashRules(cmd, agent) {
  const isKsf = agent.startsWith('ksf:');
  const c = ` ${cmd.replace(/\s+/g, ' ')} `;
  // branch safety — applies to everybody in a KSF repo
  if (/\bgit\b[^|;&]*\bpush\b[^|;&]*(\s--force(-with-lease)?\b|\s-f\b|\s\+\S)/.test(c)) return 'Force push is not allowed in a KSF repository.';
  for (const b of PROTECTED_BRANCHES) {
    if (new RegExp(`\\bgit\\b[^|;&]*\\bpush\\b[^|;&]*[\\s:]${b}\\b`).test(c)) return `Pushing to ${b} is not allowed. Changes reach ${b} only through the KSF merge gate or a reviewed PR.`;
  }
  if (!isKsf) return undefined;
  // agents hold no write path to GitHub — ksf-mcp does pushes, PRs, labels and merges
  if (/\bgit\b[^|;&]*\bpush\b/.test(c)) return 'Agents do not push. Commit locally; the pipeline pushes through ksf_pr_open.';
  if (/\bgh\s+(pr\s+(merge|create|edit|close|review)|issue\s+(edit|close|create|delete|transfer)|label|project|release|repo\s+(create|delete|edit)|secret|workflow\s+run)\b/.test(c)) return 'GitHub changes go through the ksf MCP tools, not the gh CLI.';
  if (/\bgh\s+api\b/.test(c) && /(-X|--method)\s*(POST|PUT|PATCH|DELETE)|\s-f\s|\s-F\s|--field|--raw-field|--input/.test(c)) return 'Write calls to the GitHub API go through the ksf MCP tools.';
  if (/\bgit\b[^|;&]*\b(remote\s+(add|set-url)|config\s+[^|;&]*credential)/.test(c)) return 'Changing git remotes or credentials is not allowed.';
  // secrets
  if (/(^|[\s'"=/])\.env(\.[\w.-]+)?([\s'"]|$)|\.pem\b|\bid_(rsa|ed25519)\b|\/\.ssh\/|\/proc\/|\bprintenv\b|(^|[;&|]\s*)env\s*($|[;&|])|\bps\s+(-[a-z]*e|aux|-ef)|\bsecurity\s+find-|keychain/i.test(c)) return 'Secrets are off limits for agents (.env*, keys, process environment, keychain).';
  if (DEVS.has(agent) && /\.ksf\/holdout/.test(c)) return 'Holdout tests are hidden from developers. Build against the acceptance criteria.';
  if (agent === 'ksf:chief' && /\bgit\b[^|;&]*\b(commit|merge|rebase|reset|checkout\s+-b|cherry-pick|am|apply)\b/.test(c)) return 'The chief does not change code or branches. Start /ksf:run or delegate to the team.';
  if (agent === 'ksf:reviewer' && /\bgit\b[^|;&]*\b(commit|reset|checkout|stash|rebase|merge|apply|am)\b/.test(c)) return 'The reviewer is read-only.';
  return undefined;
}

/**
 * @param {object} input hook input (tool_name, tool_input, agent_type, cwd)
 * @param {{root: string, existsOnDevelop?: (rel: string) => boolean}} ctx main repo root (not a worktree)
 */
export function decide(input, ctx) {
  const tool = input.tool_name;
  const agent = typeof input.agent_type === 'string' ? input.agent_type : '';
  const root = ctx.root;
  if (tool === 'Bash') return bashRules(String(input.tool_input?.command ?? ''), agent);
  if (!agent.startsWith('ksf:')) return undefined;

  const paths = pathsOf(tool, input.tool_input);
  const rels = paths.map((p) => relToRoot(root, p));
  const reading = tool === 'Read' || tool === 'Grep' || tool === 'Glob';

  for (const [i, rel] of rels.entries()) {
    const p = rel ?? paths[i];
    if (SECRET_PATH.test(p)) return `Secrets are off limits for agents (${p}).`;
    if (DEVS.has(agent) && /(^|\/)\.ksf\/holdout(\/|$)/.test(p)) return 'Holdout tests are hidden from developers. Build against the acceptance criteria.';
  }
  if (reading) {
    // developers must not search the whole repo tree including .ksf/holdout by globbing from the root
    if (DEVS.has(agent) && (tool === 'Grep' || tool === 'Glob') && rels.every((r) => r === '' || r === undefined || r === '.ksf')) {
      const p = input.tool_input?.path;
      if (!p || relToRoot(root, p) === '' || relToRoot(root, p) === '.ksf') return 'Search inside your ticket worktree (.ksf/wt/<n>), not the repository root.';
    }
    return undefined;
  }

  // writing
  if (!rels.length) return undefined;
  for (const rel of rels) {
    if (rel === undefined) return `Writing outside the repository is not allowed (${paths.join(', ')}).`;
    if (DEVS.has(agent)) {
      const m = /^\.ksf\/wt\/(\d+)\/(.+)$/.exec(rel);
      if (!m) return 'Developers edit files only inside their ticket worktree (.ksf/wt/<n>/…). Use absolute paths there.';
      const inner = m[2];
      if (/^\.(claude|ksf)\//.test(inner)) return `Developers do not change factory or agent configuration (${inner}).`;
      if (TEST_FILE.test(inner) && ctx.existsOnDevelop?.(inner)) return `"${inner}" is an existing test. Developers add tests; they do not edit existing ones. If it is wrong, report NEEDS_CONTEXT.`;
      continue;
    }
    const allowed = WRITERS[agent];
    if (!allowed) return `${agent} is read-only.`;
    if (!allowed.some((a) => (a.endsWith('/') ? rel.startsWith(a) : rel === a))) return `${agent} may write only to ${allowed.join(', ')} (tried ${rel}).`;
  }
  return undefined;
}
