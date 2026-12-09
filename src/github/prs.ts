import type { ChangedFile } from '../core/risk.ts';
import type { GitHub, RepoRef } from './client.ts';

const base = (r: RepoRef) => `repos/${r.owner}/${r.repo}`;

export interface PullRequest {
  number: number;
  url: string;
  state: 'open' | 'closed';
  merged: boolean;
  headRef: string;
  headSha: string;
  baseRef: string;
  title: string;
  body: string;
  /** null while GitHub is still computing it */
  mergeable: boolean | null;
  mergeableState?: string;
  /** the commit the merge produced on the base branch (set once merged) */
  mergeSha?: string;
}

const toPr = (p: any): PullRequest => ({
  number: p.number,
  url: p.html_url,
  state: p.state,
  merged: Boolean(p.merged ?? p.merged_at),
  headRef: p.head.ref,
  headSha: p.head.sha,
  baseRef: p.base.ref,
  title: p.title,
  body: p.body ?? '',
  mergeable: p.mergeable ?? null,
  mergeableState: p.mergeable_state,
  mergeSha: p.merge_commit_sha ?? undefined,
});

export async function openPr(gh: GitHub, r: RepoRef, input: { head: string; base: string; title: string; body: string }): Promise<PullRequest> {
  return toPr(await gh.rest('POST', `${base(r)}/pulls`, input));
}

export async function getPr(gh: GitHub, r: RepoRef, n: number): Promise<PullRequest> {
  return toPr(await gh.rest('GET', `${base(r)}/pulls/${n}`));
}

export async function findOpenPrForBranch(gh: GitHub, r: RepoRef, branch: string): Promise<PullRequest | undefined> {
  const list = await gh.rest<any[]>('GET', `${base(r)}/pulls?state=open&head=${r.owner}:${encodeURIComponent(branch)}`);
  return list[0] ? toPr(list[0]) : undefined;
}

export async function prFiles(gh: GitHub, r: RepoRef, n: number): Promise<ChangedFile[]> {
  return (await gh.restAll(`${base(r)}/pulls/${n}/files?per_page=100`)).map((f: any) => ({
    path: f.filename,
    status: f.status === 'removed' ? 'deleted' : f.status === 'added' ? 'added' : f.status === 'renamed' ? 'renamed' : 'modified',
    additions: f.additions,
    deletions: f.deletions,
  }));
}

export type ChecksState = 'success' | 'pending' | 'failure' | 'none';

/** Aggregate state of all check runs on a commit. */
export async function checksFor(gh: GitHub, r: RepoRef, sha: string): Promise<{ state: ChecksState; failing: string[]; pending: string[] }> {
  const d = await gh.rest('GET', `${base(r)}/commits/${sha}/check-runs?per_page=100`);
  const runs: any[] = d.check_runs ?? [];
  if (!runs.length) return { state: 'none', failing: [], pending: [] };
  const pending = runs.filter((c) => c.status !== 'completed').map((c) => c.name);
  const failing = runs.filter((c) => c.status === 'completed' && !['success', 'skipped', 'neutral'].includes(c.conclusion)).map((c) => c.name);
  return { state: failing.length ? 'failure' : pending.length ? 'pending' : 'success', failing, pending };
}

/** Merge pinned to a head SHA: GitHub refuses if the branch moved since the gate checked it. */
export async function mergePr(gh: GitHub, r: RepoRef, n: number, sha: string, method: 'squash' | 'merge', title?: string): Promise<{ sha: string }> {
  const res = await gh.rest('PUT', `${base(r)}/pulls/${n}/merge`, { sha, merge_method: method, ...(title ? { commit_title: title } : {}) });
  return { sha: res.sha };
}
