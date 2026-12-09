/**
 * The factory service: every deterministic operation the MCP tools and hooks expose.
 * Board status lives in GitHub Projects; counters, hashes and the ledger live in the local store.
 */
import { execFile } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { promisify } from 'node:util';
import { areasForFiles, tail } from './core/areas.ts';
import { analyseRetro, type RetroReport } from './core/retro.ts';
import { assertTransition, type Actor, type Status } from './core/board.ts';
import { parseConfig, type KsfConfig, type Size } from './core/config.ts';
import { parseDocument } from 'yaml';
import { canRun, pickNext, type TicketSummary } from './core/dispatch.ts';
import { applyLabelChange, labelValue, taxonomy, todoReadiness } from './core/labels.ts';
import { parseTranscript, roleFromAgentType, ticketFromContext } from './core/ledger.ts';
import { nextAttempt, type LoopDecision, type LoopName, type Setting } from './core/loops.ts';
import { automergeAllowed, combineWithModel, scoreRisk, type RiskLevel, type RiskResult } from './core/risk.ts';
import { criteriaHash, parseCriteria, renderWorkpad, sanitizeUntrusted, slugify, WORKPAD_MARKER } from './core/ticket.ts';
import { GitHub, type RepoRef } from './github/client.ts';
import * as issues from './github/issues.ts';
import * as prs from './github/prs.ts';
import { addToBoard, ensureBoard, getBoard, listItems, setItemStatus, type Board, type BoardItem } from './github/projects.ts';
import { Store } from './store/db.ts';

const run = promisify(execFile);

/** Lines every KSF project ignores: ticket worktrees and the hidden holdout tests. */
const KSF_GITIGNORE = ['.ksf/wt/', '.ksf/holdout/', '.ksf/evidence/', '.ksf/*.db'];

export interface CommandResult {
  command: string;
  exitCode: number;
  passed: boolean;
  output: string;
}

/** Run a shell command from config (verify/format/holdout) with a hard timeout; never throws. */
async function sh(command: string, cwd: string, env: Record<string, string> = {}, timeoutMs = 10 * 60_000): Promise<CommandResult> {
  try {
    const { stdout, stderr } = await run('/bin/sh', ['-c', command], { cwd, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, CI: '1', ...env } });
    return { command, exitCode: 0, passed: true, output: tail(`${stdout}\n${stderr}`) };
  } catch (e: any) {
    const code = typeof e.code === 'number' ? e.code : 1;
    const why = e.killed ? `\n[killed after ${timeoutMs / 1000}s]` : '';
    return { command, exitCode: code, passed: false, output: tail(`${e.stdout ?? ''}\n${e.stderr ?? e.message ?? ''}${why}`) };
  }
}

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p));
    else out.push(p);
  }
  return out;
}

/** Files whose change means "dependencies changed" — always a human decision. */
const DEPENDENCY_MANIFESTS = /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|pom\.xml|build\.gradle(\.kts)?|Cargo\.(toml|lock)|go\.(mod|sum)|requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|uv\.lock|Gemfile(\.lock)?|composer\.(json|lock))$/;

export class KsfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KsfError';
  }
}

export class Factory {
  readonly config: KsfConfig;
  readonly repo: RepoRef;
  readonly repoKey: string;
  readonly root: string;
  readonly gh: GitHub;
  readonly store: Store;
  private boardCache?: Board;

  constructor(opts: { root: string; config: KsfConfig; gh?: GitHub; store?: Store }) {
    this.root = opts.root;
    this.config = opts.config;
    this.repo = { owner: opts.config.github.owner, repo: opts.config.github.repo };
    this.repoKey = `${this.repo.owner}/${this.repo.repo}`;
    this.gh = opts.gh ?? new GitHub();
    this.store = opts.store ?? new Store();
    try {
      const env = this.environments();
      this.store.upsertProject({ repo: this.repoKey, name: this.config.project.name, root: this.root, staging_url: env.staging, production_url: env.production });
    } catch {
      // the dashboard registry is best effort; never block factory work on it
    }
  }

  /** Load `.ksf/ksf.yml` from a repo root. */
  static load(root: string, deps: { gh?: GitHub; store?: Store } = {}): Factory {
    const path = join(root, '.ksf', 'ksf.yml');
    if (!existsSync(path)) throw new KsfError(`No .ksf/ksf.yml in ${root}. Run /ksf:new to set the project up.`);
    return new Factory({ root, config: parseConfig(readFileSync(path, 'utf8')), ...deps });
  }

  get areas(): string[] {
    return Object.keys(this.config.areas);
  }

  async board(): Promise<Board> {
    if (this.boardCache) return this.boardCache;
    const n = this.config.github.project_number;
    if (!n) throw new KsfError('ksf.yml has no github.project_number. Run setup first.');
    this.boardCache = await getBoard(this.gh, this.repo.owner, n);
    this.rememberBoard(this.boardCache.url);
    return this.boardCache;
  }

  private rememberBoard(url: string): void {
    const env = this.environments();
    this.store.upsertProject({ repo: this.repoKey, name: this.config.project.name, root: this.root, staging_url: env.staging, production_url: env.production, board_url: url });
  }

  // ───────────────────────────── setup ─────────────────────────────

  /** Idempotent repo setup: labels + board. Returns the project number to store in ksf.yml. */
  /** Make sure the project ignores KSF's local-only directories. */
  ensureGitignore(): string[] {
    const path = join(this.root, '.gitignore');
    const current = existsSync(path) ? readFileSync(path, 'utf8') : '';
    const missing = KSF_GITIGNORE.filter((l) => !current.split('\n').includes(l));
    if (missing.length) writeFileSync(path, `${current}${current && !current.endsWith('\n') ? '\n' : ''}${current ? '\n' : ''}# Kinix Software Factory (local only)\n${missing.join('\n')}\n`);
    return missing;
  }

  async setup(): Promise<{ projectNumber: number; boardUrl: string; labelsCreated: string[]; gitignored: string[] }> {
    const labelsCreated = await issues.ensureLabels(this.gh, this.repo, taxonomy(this.areas));
    const board = await ensureBoard(this.gh, this.repo, `${this.config.project.name} — KSF`, this.config.github.project_number);
    this.boardCache = board;
    this.rememberBoard(board.url);
    if (this.config.github.project_number !== board.number) {
      // record the board in ksf.yml, keeping the user's comments and layout
      const path = join(this.root, '.ksf', 'ksf.yml');
      const doc = parseDocument(readFileSync(path, 'utf8'));
      doc.setIn(['github', 'project_number'], board.number);
      writeFileSync(path, doc.toString());
      this.config.github.project_number = board.number;
    }
    const gitignored = this.ensureGitignore();
    return { projectNumber: board.number, boardUrl: board.url, labelsCreated, gitignored };
  }

  // ───────────────────────────── reading ─────────────────────────────

  async items(): Promise<BoardItem[]> {
    return listItems(this.gh, await this.board());
  }

  private async item(n: number): Promise<BoardItem> {
    // Projects v2 lists a freshly added item only after a short delay — retry before giving up
    for (let attempt = 0; ; attempt++) {
      const it = (await this.items()).find((i) => i.number === n);
      if (it) return it;
      if (attempt >= 5) throw new KsfError(`#${n} is not on the board.`);
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }

  /**
   * High-risk PRs are the human's to merge, and a human may merge any PR on GitHub themselves. The board
   * must follow: every ticket in Blocked / In Review / In Test whose PR is merged moves to Done, so its
   * dependants become runnable. Mutates `items` in place so callers see the reconciled statuses.
   */
  async reconcileMerged(items?: BoardItem[]): Promise<number[]> {
    const list = items ?? (await this.items());
    const done: number[] = [];
    for (const i of list) {
      if (i.status !== 'Blocked' && i.status !== 'In Review' && i.status !== 'In Test') continue;
      const prNumber = this.store.ticket(this.repoKey, i.number)?.pr;
      if (!prNumber) continue;
      const pr = await prs.getPr(this.gh, this.repo, prNumber).catch(() => undefined);
      if (!pr?.merged) continue;
      await this.markMerged(i.number, i.status, pr);
      i.status = 'Done';
      done.push(i.number);
    }
    return done;
  }

  private async markMerged(n: number, from: Status, pr: prs.PullRequest): Promise<void> {
    const sha = (pr.mergeSha ?? pr.headSha).slice(0, 7);
    // Blocked → Done is the human's move (they merged it); In Review / In Test → Done is recorded by the gate
    await this.move(n, 'Done', from === 'Blocked' ? 'human' : 'gate', `PR #${pr.number} merged on GitHub (${sha})`);
    await this.workpad(n, { status: 'Done', log: [`PR #${pr.number} merged on GitHub (${sha})`] }).catch(() => undefined);
  }

  async overview(): Promise<{ counts: Record<string, number>; columns: Record<string, { number: number; title: string; labels: string[] }[]>; reconciled?: number[] }> {
    const items = await this.items();
    const reconciled = await this.reconcileMerged(items);
    const columns: Record<string, { number: number; title: string; labels: string[] }[]> = {};
    for (const i of items) (columns[i.status ?? 'No status'] ??= []).push({ number: i.number, title: i.title, labels: i.labels });
    const counts = Object.fromEntries(Object.entries(columns).map(([k, v]) => [k, v.length]));
    return reconciled.length ? { counts, columns, reconciled } : { counts, columns };
  }

  async ticketDetail(n: number) {
    const [issue, it] = await Promise.all([issues.getIssue(this.gh, this.repo, n), this.item(n)]);
    const transitions = this.store.transitions(this.repoKey, n);
    const usage = this.store.usageByRole(this.repoKey, n);
    const timeInStatus: Record<string, number> = {};
    for (let i = 0; i < transitions.length; i++) {
      const t = transitions[i]!;
      const end = transitions[i + 1]?.at ?? new Date().toISOString();
      timeInStatus[t.to_status] = (timeInStatus[t.to_status] ?? 0) + (Date.parse(end) - Date.parse(t.at));
    }
    const agentMs = usage.reduce((s, u) => s + (u.duration_ms ?? 0), 0);
    return {
      number: n,
      title: issue.title,
      url: issue.url,
      status: it.status,
      labels: issue.labels,
      costUsd: this.store.ticketCost(this.repoKey, n),
      agentMinutes: Math.round(agentMs / 600) / 100,
      waitingForHumanMinutes: Math.round((timeInStatus['Blocked'] ?? 0) / 600) / 100,
      timeInStatusMinutes: Object.fromEntries(Object.entries(timeInStatus).map(([k, v]) => [k, Math.round(v / 600) / 100])),
      usageByRole: usage,
      loops: (['verify_fix', 'review_fix', 'qa_fix'] as const).map((l) => ({ loop: l, rounds: this.store.attempts(this.repoKey, n, l).length })),
      transitions,
    };
  }

  /**
   * Everything an agent needs to work a ticket, issue text sanitized and wrapped as untrusted data.
   * Also the plan from the workpad, so later steps see what the architect decided.
   */
  async ticketBrief(n: number) {
    const [issue, comments] = await Promise.all([issues.getIssue(this.gh, this.repo, n), issues.listComments(this.gh, this.repo, n)]);
    const workpad = comments.find((c) => c.body.startsWith(WORKPAD_MARKER));
    const plan = workpad && /<summary>Plan<\/summary>\n\n([\s\S]*?)\n\n<\/details>/.exec(workpad.body)?.[1];
    const t = this.store.ticket(this.repoKey, n);
    const blockers = await issues.blockedByNumbers(this.gh, this.repo, n).catch(() => [] as number[]);
    return {
      number: n,
      title: issue.title,
      labels: issue.labels,
      size: labelValue(issue.labels, 'size') ?? 'M',
      areas: issue.labels.filter((l) => l.startsWith('area:')).map((l) => l.slice(5)),
      criteria: parseCriteria(issue.body).criteria,
      body: sanitizeUntrusted(issue.body),
      plan: plan ?? null,
      branch: t?.branch ?? null,
      worktree: t?.worktree ?? null,
      pr: t?.pr ?? null,
      blockedBy: blockers,
      areaConfig: this.config.areas,
    };
  }

  // ───────────────────────────── tickets ─────────────────────────────

  async createTicket(input: { title: string; body: string; labels: string[]; blockedBy?: number[]; parent?: number }): Promise<{ number: number; url: string }> {
    const labels = applyLabelChange([], { add: input.labels }, { areas: this.areas });
    const issue = await issues.createIssue(this.gh, this.repo, { title: input.title, body: input.body, labels });
    const board = await this.board();
    const itemId = await addToBoard(this.gh, board, issue.nodeId);
    await setItemStatus(this.gh, board, itemId, 'Backlog');
    this.store.recordTransition(this.repoKey, issue.number, undefined, 'Backlog', 'pipeline', 'created');
    this.store.upsertTicket(this.repoKey, issue.number, { title: input.title });
    for (const b of input.blockedBy ?? []) {
      const blocker = await issues.getIssue(this.gh, this.repo, b);
      await issues.addBlockedBy(this.gh, issue.nodeId, blocker.nodeId);
    }
    if (input.parent) {
      const parent = await issues.getIssue(this.gh, this.repo, input.parent);
      await issues.addSubIssue(this.gh, parent.nodeId, issue.nodeId);
    }
    return { number: issue.number, url: issue.url };
  }

  async setLabels(n: number, change: { add?: string[]; remove?: string[] }, opts: { allowRisk?: boolean } = {}): Promise<string[]> {
    const issue = await issues.getIssue(this.gh, this.repo, n);
    const next = applyLabelChange(issue.labels, change, { areas: this.areas, allowRisk: opts.allowRisk });
    await issues.updateIssue(this.gh, this.repo, n, { labels: next });
    return next;
  }

  /** Problems that keep the ticket out of Todo (labels + acceptance criteria). */
  async readiness(n: number): Promise<string[]> {
    const issue = await issues.getIssue(this.gh, this.repo, n);
    return [...todoReadiness(issue.labels, this.areas), ...parseCriteria(issue.body).problems];
  }

  /** Human approval: Backlog → Todo, locks the acceptance criteria. Gated by a permission `ask` rule. */
  async approve(n: number): Promise<{ number: number; acHash: string }> {
    const problems = await this.readiness(n);
    if (problems.length) throw new KsfError(`#${n} is not ready for Todo:\n- ${problems.join('\n- ')}`);
    const issue = await issues.getIssue(this.gh, this.repo, n);
    const acHash = criteriaHash(parseCriteria(issue.body).criteria);
    await this.move(n, 'Todo', 'human', 'approved');
    this.store.upsertTicket(this.repoKey, n, { ac_hash: acHash, approved_at: new Date().toISOString(), size: labelValue(issue.labels, 'size') ?? null, title: issue.title });
    return { number: n, acHash };
  }

  /** Approve several tickets in one human decision; a ticket that is not ready is reported, the rest still go in. */
  async approveMany(numbers: number[]): Promise<{ approved: { number: number; acHash: string }[]; failed: { number: number; error: string }[] }> {
    const approved: { number: number; acHash: string }[] = [];
    const failed: { number: number; error: string }[] = [];
    for (const n of numbers) {
      try {
        approved.push(await this.approve(n));
      } catch (e) {
        failed.push({ number: n, error: (e as Error).message });
      }
    }
    return { approved, failed };
  }

  /** Edit a ticket's title/body. Only in Backlog: once approved, the criteria are locked (park it via ksf_unblock first). */
  async updateTicket(n: number, patch: { title?: string; body?: string }): Promise<{ number: number; problems: string[] }> {
    const it = await this.item(n);
    if ((it.status ?? 'Backlog') !== 'Backlog') throw new KsfError(`#${n} is in ${it.status}; its criteria are locked. Only Backlog tickets can be edited.`);
    if (patch.body !== undefined && /acceptance criteria/i.test(patch.body)) {
      const { problems } = parseCriteria(patch.body);
      if (problems.length) throw new KsfError(`The new body has malformed acceptance criteria:\n- ${problems.join('\n- ')}`);
    }
    await issues.updateIssue(this.gh, this.repo, n, patch);
    return { number: n, problems: await this.readiness(n) };
  }

  /** Detect an intent gap: criteria changed after approval. */
  async criteriaUnchanged(n: number): Promise<{ ok: boolean; expected?: string; actual: string }> {
    const issue = await issues.getIssue(this.gh, this.repo, n);
    const actual = criteriaHash(parseCriteria(issue.body).criteria);
    const expected = this.store.ticket(this.repoKey, n)?.ac_hash ?? undefined;
    return { ok: expected === actual, expected, actual };
  }

  async move(n: number, to: Status, actor: Actor, reason: string): Promise<{ from?: Status; to: Status }> {
    const it = await this.item(n);
    const from = it.status ?? 'Backlog';
    assertTransition(from, to, actor);
    await setItemStatus(this.gh, await this.board(), it.itemId, to);
    this.store.recordTransition(this.repoKey, n, it.status, to, actor, reason);
    return { from: it.status, to };
  }

  async block(n: number, reason: string, actor: Actor = 'pipeline'): Promise<void> {
    await this.move(n, 'Blocked', actor, reason);
    await issues.comment(this.gh, this.repo, n, `🛑 **Blocked — needs your decision**\n\n${reason}`);
  }

  // ───────────────────────────── dispatch & claim ─────────────────────────────

  private async summaries(given?: BoardItem[]): Promise<{ list: TicketSummary[]; status: Map<number, Status> }> {
    const items = given ?? (await this.items());
    const status = new Map(items.filter((i) => i.status).map((i) => [i.number, i.status!]));
    const todo = items.filter((i) => i.status === 'Todo');
    const list: TicketSummary[] = [];
    for (const i of todo) {
      list.push({ number: i.number, status: 'Todo', labels: i.labels, createdAt: i.createdAt, blockedBy: await issues.blockedByNumbers(this.gh, this.repo, i.number) });
    }
    return { list, status };
  }

  /**
   * Next runnable ticket. `running` = tickets this run already claimed: they count as in flight and are never
   * picked again even if the board (Projects v2 is eventually consistent) still shows them in Todo.
   */
  async next(maxParallel = 1, maxWaitingForHuman = 3, running: number[] = []): Promise<{ ticket?: number; reason: string }> {
    const items = await this.items();
    // a PR the human merged on GitHub must unblock its dependants before we pick
    await this.reconcileMerged(items);
    const { list, status } = await this.summaries(items);
    const inFlight = new Set([...items.filter((i) => i.status === 'In Progress' || i.status === 'In Review' || i.status === 'In Test').map((i) => i.number), ...running]);
    const r = pickNext(list.filter((t) => !running.includes(t.number)), {
      statusOf: (x) => status.get(x),
      inFlight: inFlight.size,
      maxParallel,
      waitingForHuman: items.filter((i) => i.status === 'Blocked').length,
      maxWaitingForHuman,
      stopped: false,
    });
    return { ticket: r.ticket?.number, reason: r.reason };
  }

  private async git(args: string[], cwd = this.root): Promise<string> {
    const { stdout } = await run('git', args, { cwd, maxBuffer: 16 * 1024 * 1024 });
    return stdout.trim();
  }

  /** Claim a Todo ticket: checks, board move, dedicated worktree on `ksf/<n>-slug` from develop. */
  async claim(n: number): Promise<{ number: number; branch: string; worktree: string; developer: Setting; size: Size; criteria: ReturnType<typeof parseCriteria>['criteria']; models: KsfConfig['models']; areas: KsfConfig['areas']; develop: string; root: string }> {
    const { list, status } = await this.summaries();
    const t = list.find((x) => x.number === n);
    const it = await this.item(n);
    if (!t) throw new KsfError(`#${n} is in "${it.status ?? 'no status'}". /ksf:run only takes tickets from Todo.`);
    const ok = canRun(t, { statusOf: (x) => status.get(x), stopped: false });
    if (!ok.ok) throw new KsfError(`#${n} cannot run: ${ok.reason}`);
    const gap = await this.criteriaUnchanged(n);
    if (!gap.ok) {
      await this.block(n, `Intent gap: the acceptance criteria changed after approval (hash ${gap.expected ?? 'none'} → ${gap.actual}). Re-approve the ticket if the change is intended.`);
      throw new KsfError(`#${n} blocked: acceptance criteria changed after approval.`);
    }
    const issue = await issues.getIssue(this.gh, this.repo, n);
    const size = (labelValue(issue.labels, 'size') ?? 'M') as Size;
    const branch = `ksf/${n}-${slugify(issue.title)}`;
    const worktree = join(this.root, '.ksf', 'wt', String(n));
    const develop = this.config.branches.develop;
    await this.git(['fetch', 'origin', develop]).catch(() => undefined);
    if (!existsSync(worktree)) {
      const hasRemote = await this.git(['rev-parse', '--verify', `origin/${develop}`]).then(() => true, () => false);
      await this.git(['worktree', 'add', '-B', branch, worktree, hasRemote ? `origin/${develop}` : develop]);
    }
    await this.move(n, 'In Progress', 'pipeline', 'claimed');
    this.store.upsertTicket(this.repoKey, n, { claimed_at: new Date().toISOString(), worktree, branch, size, title: issue.title });
    this.store.resetAttempts(this.repoKey, n);
    await this.workpad(n, { status: 'In Progress', log: [`claimed, worktree \`.ksf/wt/${n}\``] });
    return { number: n, branch, worktree, developer: this.config.models.developer[size], size, criteria: parseCriteria(issue.body).criteria, models: this.config.models, areas: this.config.areas, develop, root: this.root };
  }

  /** Create or update the single workpad comment. */
  async workpad(n: number, update: { status: string; plan?: string; passed?: string[]; log?: string[] }): Promise<void> {
    const issue = await issues.getIssue(this.gh, this.repo, n);
    const t = this.store.ticket(this.repoKey, n);
    const existing = (await issues.listComments(this.gh, this.repo, n)).find((c) => c.body.startsWith(WORKPAD_MARKER));
    const logSection = existing ? existing.body.split('\n**Log**\n')[1] ?? '' : '';
    const prevLog = [...logSection.matchAll(/^- (.+)$/gm)].map((m) => m[1]!);
    const prevPlan = existing && /<summary>Plan<\/summary>\n\n([\s\S]*?)\n\n<\/details>/.exec(existing.body)?.[1];
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const body = renderWorkpad({
      status: update.status,
      branch: t?.branch ?? undefined,
      pr: t?.pr ? `#${t.pr}` : undefined,
      plan: update.plan ?? prevPlan ?? undefined,
      criteria: parseCriteria(issue.body).criteria,
      passed: update.passed,
      log: [...prevLog, ...(update.log ?? []).map((l) => `${stamp} ${l}`)].slice(-30),
    });
    for (const l of update.log ?? []) this.store.recordEvent(this.repoKey, n, 'step', l);
    if (existing) await issues.editComment(this.gh, this.repo, existing.id, body);
    else await issues.comment(this.gh, this.repo, n, body);
  }

  // ───────────────────────────── loops ─────────────────────────────

  /** Record a failed round and get the next step (escalated retry or Blocked). */
  async loopFailed(n: number, loop: LoopName, signature: string, base?: Setting): Promise<LoopDecision> {
    const prior = this.store.attempts(this.repoKey, n, loop);
    const round = (prior.at(-1)?.round ?? 0) + 1;
    this.store.recordAttempt(this.repoKey, n, loop, round, signature);
    const size = (this.store.ticket(this.repoKey, n)?.size ?? 'M') as Size;
    const setting = base ?? this.config.models.developer[size];
    const decision = nextAttempt(loop, [...prior, { round, signature }], setting, this.config);
    const budget = this.config.budget.usd_per_ticket;
    const spent = this.store.ticketCost(this.repoKey, n);
    if (decision.action === 'retry' && spent >= budget) {
      const blocked: LoopDecision = { action: 'blocked', reason: `budget exhausted ($${spent.toFixed(2)} ≥ $${budget})`, ruling: `Spent $${spent.toFixed(2)} of the $${budget} ticket budget. Raise budget.usd_per_ticket or narrow the ticket.` };
      await this.block(n, blocked.ruling);
      return blocked;
    }
    if (decision.action === 'blocked') await this.block(n, `**${decision.reason}**\n\n${decision.ruling}`);
    else await this.workpad(n, { status: loop, log: [`${loop} round ${round} failed (${signature.slice(0, 80)}) → retry ${decision.round} on ${decision.setting.model}/${decision.setting.effort}`] });
    return decision;
  }

  // ───────────────────────────── verify, holdout, preview ─────────────────────────────

  private worktreeOf(n: number): { worktree: string; branch: string } {
    const t = this.store.ticket(this.repoKey, n);
    if (!t?.worktree || !existsSync(t.worktree)) throw new KsfError(`#${n} has no worktree. Claim it first (ksf_claim).`);
    return { worktree: t.worktree, branch: t.branch! };
  }

  /** Files the ticket branch changed against develop, committed or not. */
  async changedFiles(n: number): Promise<string[]> {
    const { worktree } = this.worktreeOf(n);
    const develop = this.config.branches.develop;
    const base = await this.git(['merge-base', 'HEAD', `origin/${develop}`], worktree).catch(() => this.git(['merge-base', 'HEAD', develop], worktree));
    const committed = (await this.git(['diff', '--name-only', base], worktree)).split('\n');
    const untracked = (await this.git(['ls-files', '--others', '--exclude-standard'], worktree)).split('\n');
    return [...new Set([...committed, ...untracked].filter(Boolean))].sort();
  }

  /**
   * Run the `verify` command of every area the ticket touched (all areas when nothing matched yet).
   * This is the code gate after each build round; agents get the failing output, not a summary.
   */
  async verify(n: number, onlyAreas?: string[]): Promise<{ passed: boolean; areas: string[]; unmatched: string[]; results: (CommandResult & { area: string })[] }> {
    const { worktree } = this.worktreeOf(n);
    const files = await this.changedFiles(n);
    const touched = areasForFiles(files, this.config.areas);
    const areas = onlyAreas?.length ? onlyAreas : touched.areas.length ? touched.areas : this.areas;
    const results: (CommandResult & { area: string })[] = [];
    for (const area of areas) {
      const a = this.config.areas[area];
      if (!a) throw new KsfError(`Unknown area "${area}". Areas: ${this.areas.join(', ')}`);
      results.push({ area, ...(await sh(a.verify, worktree)) });
    }
    const passed = results.every((r) => r.passed);
    await this.workpad(n, { status: 'In Progress', log: [`verify ${passed ? 'passed' : 'FAILED'} (${areas.join(', ')})`] });
    return { passed, areas, unmatched: touched.unmatched, results };
  }

  /**
   * Hidden holdout tests live in the main checkout under `.ksf/holdout/<n>/` (gitignored, unreadable for
   * developer agents). `holdout.json` holds `{ "command": "…" }`; every other file is a test file at its
   * repo-relative path. They are copied into the worktree only for the run and removed afterwards.
   */
  async holdoutRun(n: number): Promise<CommandResult & { files: string[]; skipped?: string }> {
    const { worktree } = this.worktreeOf(n);
    const dir = join(this.root, '.ksf', 'holdout', String(n));
    const manifestPath = join(dir, 'holdout.json');
    if (!existsSync(manifestPath)) return { command: '', exitCode: 0, passed: false, output: '', files: [], skipped: `no ${relative(this.root, manifestPath)}` };
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { command?: string };
    if (!manifest.command) throw new KsfError(`${relative(this.root, manifestPath)} has no "command".`);
    const files = listFiles(dir).filter((f) => f !== manifestPath).map((f) => relative(dir, f));
    const placed: string[] = [];
    try {
      for (const f of files) {
        const target = join(worktree, f);
        if (existsSync(target)) throw new KsfError(`Holdout file ${f} would overwrite a file in the worktree. Rename it.`);
        mkdirSync(dirname(target), { recursive: true });
        copyFileSync(join(dir, f), target);
        placed.push(target);
      }
      return { ...(await sh(manifest.command, worktree)), files };
    } finally {
      for (const p of placed) rmSync(p, { force: true });
    }
  }

  previewPort(n: number): number {
    return this.config.environments.preview_port_base + n;
  }

  /**
   * Local preview of the ticket branch: `docker compose -p ksf-pr-<n>` from the worktree, published on
   * preview_port_base + n via KSF_PORT, healthy when GET /health answers 2xx.
   */
  async preview(n: number, action: 'up' | 'down'): Promise<{ url?: string; healthy?: boolean; skipped?: string; output?: string }> {
    const { worktree } = this.worktreeOf(n);
    const compose = ['compose.yml', 'compose.yaml', 'docker-compose.yml'].find((f) => existsSync(join(worktree, f)));
    if (!compose) return { skipped: 'no compose.yml in the project; QA tests locally' };
    const port = this.previewPort(n);
    const env = { KSF_PORT: String(port), KSF_ENV: 'preview', PATH: `${process.env.PATH ?? ''}:/usr/local/bin:/opt/homebrew/bin` };
    const project = `ksf-pr-${n}`;
    if (action === 'down') {
      const r = await sh(`docker compose -p ${project} -f ${compose} down -v --remove-orphans`, worktree, env, 120_000);
      return { output: r.output };
    }
    const r = await sh(`docker compose -p ${project} -f ${compose} up -d --build --wait`, worktree, env, 15 * 60_000);
    const url = `http://127.0.0.1:${port}`;
    if (!r.passed) return { url, healthy: false, output: r.output };
    for (let i = 0; i < 60; i++) {
      const ok = await fetch(`${url}/health`).then((res) => res.ok, () => false);
      if (ok) {
        await this.workpad(n, { status: 'In Test', log: [`preview up at ${url}`] });
        return { url, healthy: true };
      }
      await new Promise((res) => setTimeout(res, 2000));
    }
    return { url, healthy: false, output: `${url}/health did not answer within 120s` };
  }

  // ───────────────────────────── PR, risk, merge gate ─────────────────────────────

  /** Push the ticket branch and open the PR into develop (host-side: agents hold no token). */
  async openPr(n: number, summary: string): Promise<{ pr: number; url: string; headSha: string }> {
    const t = this.store.ticket(this.repoKey, n);
    if (!t?.worktree) throw new KsfError(`#${n} has not been claimed.`);
    const issue = await issues.getIssue(this.gh, this.repo, n);
    const status = await this.git(['status', '--porcelain'], t.worktree);
    if (status) throw new KsfError(`Worktree for #${n} has uncommitted changes. Agents must commit their work first:\n${status}`);
    await this.git(['push', '-u', 'origin', `HEAD:refs/heads/${t.branch}`], t.worktree);
    const existing = await prs.findOpenPrForBranch(this.gh, this.repo, t.branch);
    const pr = existing ?? (await prs.openPr(this.gh, this.repo, { head: t.branch, base: this.config.branches.develop, title: `#${n} ${issue.title}`, body: `Closes #${n}\n\n${summary}\n\n— opened by Kinix Software Factory` }));
    this.store.upsertTicket(this.repoKey, n, { pr: pr.number });
    const it = await this.item(n);
    if (it.status === 'In Progress') await this.move(n, 'In Review', 'pipeline', `PR #${pr.number}`);
    await this.workpad(n, { status: 'In Review', log: [`PR #${pr.number} @ ${pr.headSha.slice(0, 7)}`] });
    return { pr: pr.number, url: pr.url, headSha: pr.headSha };
  }

  async recordVerdict(n: number, kind: 'review' | 'qa', passed: boolean, summary: string): Promise<{ sha: string }> {
    const t = this.store.ticket(this.repoKey, n);
    if (!t?.pr) throw new KsfError(`#${n} has no PR yet.`);
    const pr = await prs.getPr(this.gh, this.repo, t.pr);
    this.store.recordVerdict(this.repoKey, n, kind, pr.headSha, passed, summary);
    await this.workpad(n, { status: kind === 'review' ? 'In Review' : 'In Test', log: [`${kind} ${passed ? 'passed' : 'FAILED'} @ ${pr.headSha.slice(0, 7)}: ${summary.slice(0, 120)}`] });
    return { sha: pr.headSha };
  }

  async risk(n: number, extra: { modelLevel?: RiskLevel; modelReason?: string; securityFindings?: { severity: 'low' | 'medium' | 'high' | 'critical'; title: string }[] } = {}): Promise<RiskResult & { sha: string }> {
    const t = this.store.ticket(this.repoKey, n);
    if (!t?.pr) throw new KsfError(`#${n} has no PR yet.`);
    const [files, pr] = await Promise.all([prs.prFiles(this.gh, this.repo, t.pr), prs.getPr(this.gh, this.repo, t.pr)]);
    const manifests = files.filter((f) => DEPENDENCY_MANIFESTS.test(f.path)).map((f) => f.path);
    const base = scoreRisk({ files, newDependencies: manifests.length ? [`dependency manifests changed (${manifests.join(', ')})`] : [], securityFindings: extra.securityFindings }, this.config.policy);
    const result = combineWithModel(base, extra.modelLevel, extra.modelReason);
    await this.setLabels(n, { add: [`risk:${result.level}`] }, { allowRisk: true });
    return { ...result, sha: pr.headSha };
  }

  /**
   * The merge gate. Merges only when CI, review and QA all passed for the *current* head SHA and
   * the risk policy allows it. Otherwise the ticket goes to Blocked with a decision card.
   */
  async mergeGate(n: number, waitForCiMinutes = 15): Promise<{ merged: boolean; reason: string; sha?: string }> {
    const t = this.store.ticket(this.repoKey, n);
    if (!t?.pr) throw new KsfError(`#${n} has no PR yet.`);
    const pr = await prs.getPr(this.gh, this.repo, t.pr);
    if (pr.merged) {
      const it = await this.item(n);
      if (it.status && it.status !== 'Done') await this.markMerged(n, it.status, pr);
      return { merged: true, reason: 'already merged on GitHub — ticket moved to Done', sha: pr.mergeSha ?? pr.headSha };
    }
    const sha = pr.headSha;
    const problems: string[] = [];
    let checks = await prs.checksFor(this.gh, this.repo, sha);
    // CI usually finishes a few minutes after the last push; wait for it instead of failing the gate
    for (let waited = 0; checks.state === 'pending' && waited < waitForCiMinutes * 60_000; waited += 20_000) {
      await new Promise((r) => setTimeout(r, 20_000));
      checks = await prs.checksFor(this.gh, this.repo, sha);
    }
    if (checks.state === 'failure') problems.push(`CI failing: ${checks.failing.join(', ')}`);
    if (checks.state === 'pending') problems.push(`CI still running: ${checks.pending.join(', ')}`);
    if (checks.state === 'none' && this.config.policy.require_ci) problems.push('no CI checks on the PR (policy.require_ci)');
    for (const kind of ['review', 'qa'] as const) {
      const v = this.store.verdict(this.repoKey, n, kind);
      if (!v) problems.push(`no ${kind} verdict`);
      else if (v.sha !== sha) problems.push(`${kind} verdict is for ${v.sha.slice(0, 7)}, head is ${sha.slice(0, 7)} — re-run ${kind}`);
      else if (!v.passed) problems.push(`${kind} failed: ${v.summary}`);
    }
    // with tickets running in parallel, another one may have merged first and touched the same files
    if (pr.mergeable === false || pr.mergeableState === 'dirty')
      problems.push(`conflicts with ${this.config.branches.develop} (another ticket merged first) — rebase ${pr.headRef} onto ${this.config.branches.develop}, re-verify and re-run the gate`);
    if (problems.length) return { merged: false, reason: problems.join('; ') };
    const risk = await this.risk(n);
    if (risk.sha !== sha) return { merged: false, reason: 'head moved during risk scoring, run the gate again' };
    if (!automergeAllowed(risk.level, this.config.policy.automerge)) {
      await this.block(n, `**Ready to merge — your call** (risk: ${risk.level}, automerge policy: ${this.config.policy.automerge})\n\n${risk.reasons.map((r) => `- ${r}`).join('\n')}\n\nPR: ${pr.url} @ \`${sha.slice(0, 7)}\`\nMerge it on GitHub (squash), or tell the chief what to change.`);
      return { merged: false, reason: `risk ${risk.level} needs a human merge (policy ${this.config.policy.automerge})` };
    }
    let merged: { sha: string };
    try {
      merged = await prs.mergePr(this.gh, this.repo, t.pr, sha, 'squash', `#${n} ${pr.title.replace(/^#\d+\s*/, '')}`);
    } catch (e) {
      return { merged: false, reason: `GitHub refused the merge (often a conflict with a ticket that merged first): ${(e as Error).message.slice(0, 300)}` };
    }
    await this.move(n, 'Done', 'gate', `squash-merged ${merged.sha.slice(0, 7)} into ${this.config.branches.develop}`);
    await this.workpad(n, { status: 'Done', log: [`merged ${merged.sha.slice(0, 7)} (risk ${risk.level})`] });
    return { merged: true, reason: `merged (risk ${risk.level})`, sha: merged.sha };
  }

  // ───────────────────────────── deploy target ─────────────────────────────

  /** Where each environment of this project lives (from ksf.yml deploy + environments). */
  environments() {
    const e = this.config.environments;
    const host = this.config.deploy.host;
    const pub = this.config.deploy.public_host ?? host?.replace(/^.*@/, '');
    return {
      deployHost: host ?? null,
      preview: `http://127.0.0.1:${e.preview_port_base}+N (on this machine)`,
      staging: pub ? `http://${pub}:${e.staging_port}` : null,
      production: pub ? `http://${pub}:${e.production_port}` : null,
    };
  }

  /**
   * Register (idempotently) the project's self-hosted runner on deploy.host as a launchd/systemd-less
   * user service. The registration token is fetched host-side and never stored.
   */
  async registerRunner(): Promise<{ host: string; output: string; runners: { name: string; status: string }[] }> {
    const host = this.config.deploy.host;
    if (!host) throw new KsfError('No deploy target: set deploy.host in .ksf/ksf.yml (an SSH host with Docker), e.g. deploy: { host: my-server }.');
    const script = process.env.CLAUDE_PLUGIN_ROOT ? join(process.env.CLAUDE_PLUGIN_ROOT, 'scripts', 'runner-register.sh') : new URL('../scripts/runner-register.sh', import.meta.url).pathname;
    const r = await sh(`"${script}" "${this.repoKey}" "${host}"`, this.root, {}, 5 * 60_000);
    if (!r.passed) throw new KsfError(`Runner registration on ${host} failed:\n${r.output}`);
    const list = await this.gh.rest<any>('GET', `repos/${this.repoKey}/actions/runners`);
    return { host, output: r.output, runners: (list.runners ?? []).map((x: any) => ({ name: x.name, status: x.status })) };
  }

  // ───────────────────────────── retro ─────────────────────────────

  /** Retro input: recurring problems since the last retro (from docs/retro/lessons.md) plus the lessons registry. */
  retroData(since?: string): RetroReport & { lessons: string | null } {
    const path = join(this.root, 'docs', 'retro', 'lessons.md');
    const lessons = existsSync(path) ? readFileSync(path, 'utf8') : null;
    const last = lessons && /Last retro:\s*(\d{4}-\d{2}-\d{2})/.exec(lessons)?.[1];
    const from = since ?? last ?? '1970-01-01';
    return { ...analyseRetro(this.store.retroRows(this.repoKey, from) as any, from), lessons };
  }

  // ───────────────────────────── ledger ─────────────────────────────

  /** Called by the SubagentStop hook: price the agent's transcript and attribute it to a ticket. */
  /** SubagentStart: the agent shows up as working on the dashboard until SubagentStop prices it. */
  recordAgentStart(input: { agentId: string; agentType: string; cwd?: string; branch?: string; hint?: string }): { role: string; ticket?: number } {
    const role = roleFromAgentType(input.agentType);
    const ticket = ticketFromContext({ cwd: input.cwd, branch: input.branch });
    this.store.agentStarted({ agentId: input.agentId, repo: this.repoKey, role, number: ticket, hint: input.hint });
    return { role, ticket };
  }

  recordAgentUsage(input: { agentId: string; agentType: string; transcriptPath: string; cwd?: string; branch?: string }): { ticket?: number; role: string; costUsd: number } {
    if (!existsSync(input.transcriptPath)) return { role: roleFromAgentType(input.agentType), costUsd: 0 };
    const usage = parseTranscript(readFileSync(input.transcriptPath, 'utf8'), this.config);
    const ticket = usage.ticket ?? ticketFromContext({ cwd: input.cwd, branch: input.branch });
    const role = roleFromAgentType(input.agentType);
    for (const [model, u] of Object.entries(usage.byModel)) {
      this.store.recordUsage({
        repo: this.repoKey, number: ticket, role, agentId: input.agentId, model,
        input: u.input, output: u.output, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite5m + u.cacheWrite1h,
        costUsd: u.costUsd, priced: u.priced, startedAt: usage.startedAt, endedAt: usage.endedAt, durationMs: usage.durationMs,
      });
    }
    this.store.agentFinished(input.agentId, ticket);
    const model = Object.keys(usage.byModel)[0]?.replace(/^claude-/, '') ?? '';
    if (role !== 'ops') this.store.recordEvent(this.repoKey, ticket, 'agent', `${role} finished${model ? ` (${model})` : ''} · $${usage.totalCostUsd.toFixed(2)} · ${Math.round(usage.durationMs / 1000)} s`);
    return { ticket, role, costUsd: usage.totalCostUsd };
  }
}
