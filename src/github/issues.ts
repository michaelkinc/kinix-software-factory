import type { GitHub, RepoRef } from './client.ts';

export interface Issue {
  number: number;
  nodeId: string;
  title: string;
  body: string;
  state: 'open' | 'closed';
  labels: string[];
  createdAt: string;
  url: string;
}

const toIssue = (i: any): Issue => ({
  number: i.number,
  nodeId: i.node_id,
  title: i.title,
  body: i.body ?? '',
  state: i.state,
  labels: (i.labels ?? []).map((l: any) => (typeof l === 'string' ? l : l.name)),
  createdAt: i.created_at,
  url: i.html_url,
});

const base = (r: RepoRef) => `repos/${r.owner}/${r.repo}`;

export async function createIssue(gh: GitHub, r: RepoRef, input: { title: string; body: string; labels: string[] }): Promise<Issue> {
  return toIssue(await gh.rest('POST', `${base(r)}/issues`, input));
}

export async function getIssue(gh: GitHub, r: RepoRef, n: number): Promise<Issue> {
  return toIssue(await gh.rest('GET', `${base(r)}/issues/${n}`));
}

export async function updateIssue(gh: GitHub, r: RepoRef, n: number, patch: { title?: string; body?: string; state?: 'open' | 'closed'; labels?: string[] }): Promise<Issue> {
  return toIssue(await gh.rest('PATCH', `${base(r)}/issues/${n}`, patch));
}

export async function comment(gh: GitHub, r: RepoRef, n: number, body: string): Promise<{ id: number; url: string }> {
  const c = await gh.rest('POST', `${base(r)}/issues/${n}/comments`, { body });
  return { id: c.id, url: c.html_url };
}

export async function editComment(gh: GitHub, r: RepoRef, id: number, body: string): Promise<void> {
  await gh.rest('PATCH', `${base(r)}/issues/comments/${id}`, { body });
}

export async function listComments(gh: GitHub, r: RepoRef, n: number): Promise<{ id: number; body: string; author: string }[]> {
  return (await gh.restAll(`${base(r)}/issues/${n}/comments?per_page=100`)).map((c: any) => ({ id: c.id, body: c.body ?? '', author: c.user?.login ?? '' }));
}

/** Create any missing labels from the taxonomy (idempotent). */
export async function ensureLabels(gh: GitHub, r: RepoRef, names: readonly string[]): Promise<string[]> {
  const existing = new Set((await gh.restAll(`${base(r)}/labels?per_page=100`)).map((l: any) => l.name));
  const created: string[] = [];
  for (const name of names) {
    if (existing.has(name)) continue;
    await gh.rest('POST', `${base(r)}/labels`, { name, color: labelColor(name) });
    created.push(name);
  }
  return created;
}

function labelColor(name: string): string {
  if (name === 'release-blocker' || name === 'ksf:stop' || name === 'risk:high') return 'B60205';
  if (name.startsWith('type:')) return '1D76DB';
  if (name.startsWith('area:')) return '5319E7';
  if (name.startsWith('size:')) return 'C5DEF5';
  if (name.startsWith('priority:')) return 'FBCA04';
  if (name.startsWith('source:')) return 'BFD4F2';
  if (name.startsWith('risk:')) return name === 'risk:low' ? '0E8A16' : 'D93F0B';
  return 'EDEDED';
}

/** Native issue relationships (GraphQL). */
export async function addBlockedBy(gh: GitHub, issueNodeId: string, blockingNodeId: string): Promise<void> {
  await gh.graphql('mutation($i:ID!,$b:ID!){addBlockedBy(input:{issueId:$i,blockingIssueId:$b}){issue{number}}}', { i: issueNodeId, b: blockingNodeId });
}

export async function addSubIssue(gh: GitHub, parentNodeId: string, childNodeId: string): Promise<void> {
  await gh.graphql('mutation($i:ID!,$s:ID!){addSubIssue(input:{issueId:$i,subIssueId:$s}){issue{number}}}', { i: parentNodeId, s: childNodeId });
}

export async function blockedByNumbers(gh: GitHub, r: RepoRef, n: number): Promise<number[]> {
  const d = await gh.graphql('query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){issue(number:$n){blockedBy(first:50){nodes{number}}}}}', { o: r.owner, r: r.repo, n });
  return d.repository.issue.blockedBy.nodes.map((x: any) => x.number);
}
