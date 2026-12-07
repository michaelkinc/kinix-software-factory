/**
 * Release: develop (staging) → master (production). The gate and the card are code; the human confirms;
 * production is deployed by the project's GitHub Actions on the self-hosted runner.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { labelValue } from './core/labels.ts';
import { nextVersion, releaseNotes, ticketsFromSubjects, type ReleaseTicket } from './core/release.ts';
import { KsfError, type Factory } from './factory.ts';
import * as issues from './github/issues.ts';
import * as prs from './github/prs.ts';

const run = promisify(execFile);
const git = async (cwd: string, args: string[]) => (await run('git', args, { cwd, maxBuffer: 16 * 1024 * 1024 })).stdout.trim();

export interface ReleasePlan {
  version: string;
  lastVersion: string | null;
  developSha: string;
  tickets: ReleaseTicket[];
  notes: string;
  gate: { ok: boolean; problems: string[] };
  staging: { checks: string; deploy: string };
}

async function lastTag(root: string, production: string): Promise<string | undefined> {
  return git(root, ['describe', '--tags', '--abbrev=0', '--match', 'v*', `origin/${production}`]).catch(() => undefined);
}

/** What would be released now, and whether the release gate is open. */
export async function releasePlan(f: Factory, opts: { major?: boolean } = {}): Promise<ReleasePlan> {
  const { develop, production } = f.config.branches;
  await git(f.root, ['fetch', '--tags', 'origin', develop, production]).catch(() => git(f.root, ['fetch', '--tags', 'origin', develop]));
  const developSha = await git(f.root, ['rev-parse', `origin/${develop}`]);
  const hasProd = await git(f.root, ['rev-parse', '--verify', `origin/${production}`]).then(() => true, () => false);
  const range = hasProd ? `origin/${production}..origin/${develop}` : `origin/${develop}`;
  const subjects = (await git(f.root, ['log', '--format=%s', '--no-merges', range])).split('\n').filter(Boolean).reverse();
  const numbers = ticketsFromSubjects(subjects);
  const tickets: ReleaseTicket[] = [];
  for (const n of numbers) {
    const issue = await issues.getIssue(f.gh, f.repo, n).catch(() => undefined);
    if (issue) tickets.push({ number: n, title: issue.title, type: labelValue(issue.labels, 'type') as ReleaseTicket['type'] });
  }
  const last = hasProd ? await lastTag(f.root, production) : undefined;
  const version = nextVersion(last, tickets, opts);

  const problems: string[] = [];
  if (!subjects.length) problems.push(`nothing to release: ${production} already has everything from ${develop}`);
  const blockers = await f.gh.rest<any[]>('GET', `repos/${f.repoKey}/issues?state=open&labels=release-blocker&per_page=50`);
  if (blockers.length) problems.push(`open release-blocker: ${blockers.map((b) => `#${b.number}`).join(', ')}`);
  const checks = await prs.checksFor(f.gh, f.repo, developSha);
  if (checks.state === 'failure') problems.push(`staging (${develop} @ ${developSha.slice(0, 7)}) is failing: ${checks.failing.join(', ')}`);
  if (checks.state === 'pending') problems.push(`staging deploy of ${developSha.slice(0, 7)} is still running`);
  if (checks.state === 'none' && f.config.policy.require_ci) problems.push(`no CI/deploy checks on ${develop} @ ${developSha.slice(0, 7)} — staging state unknown`);
  const inTest = (await f.items()).filter((i) => i.status === 'In Test').map((i) => `#${i.number}`);
  if (inTest.length) problems.push(`tickets still in test: ${inTest.join(', ')} (finish or park them first)`);

  return {
    version,
    lastVersion: last ?? null,
    developSha,
    tickets,
    notes: releaseNotes(version, tickets),
    gate: { ok: problems.length === 0, problems },
    staging: { checks: checks.state, deploy: `${develop} @ ${developSha.slice(0, 7)}` },
  };
}

/**
 * HUMAN DECISION. Re-checks the gate, opens the release PR develop → master, waits for CI, merges it
 * (merge commit, pinned to the reviewed SHA), tags and publishes the GitHub Release, labels the tickets.
 */
export async function releaseExecute(f: Factory, version: string, opts: { major?: boolean; waitForCiMinutes?: number } = {}) {
  const plan = await releasePlan(f, opts);
  if (!plan.gate.ok) throw new KsfError(`Release gate closed: ${plan.gate.problems.join('; ')}`);
  if (plan.version !== version) throw new KsfError(`The release card says ${plan.version}, you confirmed ${version}. Show the card again.`);
  const { develop, production } = f.config.branches;
  const existing = (await f.gh.rest<any[]>('GET', `repos/${f.repoKey}/pulls?state=open&base=${production}&head=${f.repo.owner}:${develop}`))[0];
  const pr = existing
    ? await prs.getPr(f.gh, f.repo, existing.number)
    : await prs.openPr(f.gh, f.repo, { head: develop, base: production, title: `Release ${version}`, body: `${plan.notes}\n\n— Kinix Software Factory release` });
  if (pr.headSha !== plan.developSha) throw new KsfError(`${develop} moved while preparing the release (${pr.headSha.slice(0, 7)} ≠ ${plan.developSha.slice(0, 7)}). Run the release again.`);
  let checks = await prs.checksFor(f.gh, f.repo, pr.headSha);
  for (let waited = 0; checks.state === 'pending' && waited < (opts.waitForCiMinutes ?? 15) * 60_000; waited += 20_000) {
    await new Promise((r) => setTimeout(r, 20_000));
    checks = await prs.checksFor(f.gh, f.repo, pr.headSha);
  }
  if (checks.state === 'failure' || checks.state === 'pending') throw new KsfError(`Release PR #${pr.number} CI is ${checks.state}: ${[...checks.failing, ...checks.pending].join(', ')}`);
  const merged = await prs.mergePr(f.gh, f.repo, pr.number, pr.headSha, 'merge', `Release ${version}`);
  const release = await f.gh.rest('POST', `repos/${f.repoKey}/releases`, { tag_name: version, target_commitish: merged.sha, name: version, body: plan.notes });
  const label = `released:${version}`;
  await issues.ensureLabels(f.gh, f.repo, [label]);
  for (const t of plan.tickets) await f.gh.rest('POST', `repos/${f.repoKey}/issues/${t.number}/labels`, { labels: [label] }).catch(() => undefined);
  return { version, pr: pr.number, mergeSha: merged.sha, releaseUrl: release.html_url as string, tickets: plan.tickets.map((t) => t.number), production: `deploying ${merged.sha.slice(0, 7)} via GitHub Actions on push to ${production}` };
}

/** HUMAN DECISION. Redeploy production at the previous release tag (workflow_dispatch of the KSF CI). */
export async function rollback(f: Factory) {
  const { production } = f.config.branches;
  await git(f.root, ['fetch', '--tags', 'origin']);
  const tags = (await git(f.root, ['tag', '--list', 'v*', '--sort=-v:refname'])).split('\n').filter(Boolean);
  if (tags.length < 2) throw new KsfError('There is no previous release to roll back to.');
  const target = tags[1]!;
  const sha = await git(f.root, ['rev-list', '-n', '1', target]);
  await f.gh.rest('POST', `repos/${f.repoKey}/actions/workflows/ksf.yml/dispatches`, { ref: production, inputs: { sha } });
  return { rolledBackTo: target, sha, note: `production redeploy of ${target} dispatched; watch the "ksf" workflow run` };
}
