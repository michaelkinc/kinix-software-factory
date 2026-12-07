/**
 * GitHub Projects (v2) board: the single source of truth for ticket status.
 */
import { STATUSES, isStatus, type Status } from '../core/board.ts';
import type { GitHub, RepoRef } from './client.ts';

export interface Board {
  projectId: string;
  number: number;
  url: string;
  statusFieldId: string;
  /** Status name → single-select option id. */
  options: Record<Status, string>;
}

export interface BoardItem {
  itemId: string;
  number: number;
  nodeId: string;
  title: string;
  status?: Status;
  labels: string[];
  createdAt: string;
  state: 'OPEN' | 'CLOSED';
}

const STATUS_META: Record<Status, { color: string; description: string }> = {
  Backlog: { color: 'GRAY', description: 'Not ready yet' },
  Todo: { color: 'BLUE', description: 'Approved by a human, ready to run' },
  'In Progress': { color: 'YELLOW', description: 'Plan, hidden tests, build' },
  'In Review': { color: 'ORANGE', description: 'PR under review' },
  'In Test': { color: 'PURPLE', description: 'QA on the preview environment' },
  Done: { color: 'GREEN', description: 'Merged to develop, staging green' },
  Blocked: { color: 'RED', description: 'Waiting for a human decision' },
};

const FIELDS = `fields(first:50){nodes{... on ProjectV2SingleSelectField{id name options{id name}}}}`;

function toBoard(p: any): Board {
  const field = p.fields.nodes.find((f: any) => f?.name === 'Status');
  if (!field) throw new Error(`Project #${p.number} has no Status field.`);
  const options = {} as Record<Status, string>;
  for (const o of field.options as { id: string; name: string }[]) if (isStatus(o.name)) options[o.name] = o.id;
  const missing = STATUSES.filter((s) => !options[s]);
  if (missing.length) throw new Error(`Project #${p.number} Status field is missing options: ${missing.join(', ')}. Run ksf setup again.`);
  return { projectId: p.id, number: p.number, url: p.url, statusFieldId: field.id, options };
}

/** Create a board for the repo with KSF's columns (or reuse an existing project number). */
export async function ensureBoard(gh: GitHub, r: RepoRef, title: string, existingNumber?: number): Promise<Board> {
  if (existingNumber) return getBoard(gh, r.owner, existingNumber);
  const ids = await gh.graphql('query($o:String!,$r:String!){repository(owner:$o,name:$r){id owner{id}}}', { o: r.owner, r: r.repo });
  const created = await gh.graphql(
    `mutation($o:ID!,$r:ID!,$t:String!){createProjectV2(input:{ownerId:$o,repositoryId:$r,title:$t}){projectV2{id number url ${FIELDS}}}}`,
    { o: ids.repository.owner.id, r: ids.repository.id, t: title },
  );
  const p = created.createProjectV2.projectV2;
  const field = p.fields.nodes.find((f: any) => f?.name === 'Status');
  const updated = await gh.graphql(
    'mutation($f:ID!,$o:[ProjectV2SingleSelectFieldOptionInput!]){updateProjectV2Field(input:{fieldId:$f,singleSelectOptions:$o}){projectV2Field{... on ProjectV2SingleSelectField{id name options{id name}}}}}',
    { f: field.id, o: STATUSES.map((name) => ({ name, ...STATUS_META[name] })) },
  );
  return toBoard({ ...p, fields: { nodes: [updated.updateProjectV2Field.projectV2Field] } });
}

export async function getBoard(gh: GitHub, owner: string, number: number): Promise<Board> {
  // Projects can belong to a user or an organization; try both.
  const d = await gh.graphql(
    `query($o:String!,$n:Int!){u:user(login:$o){projectV2(number:$n){id number url ${FIELDS}}} }`,
    { o: owner, n: number },
  ).catch(() => undefined);
  const p = d?.u?.projectV2 ?? (await gh.graphql(`query($o:String!,$n:Int!){organization(login:$o){projectV2(number:$n){id number url ${FIELDS}}}}`, { o: owner, n: number })).organization?.projectV2;
  if (!p) throw new Error(`Project #${number} not found for ${owner}.`);
  return toBoard(p);
}

export async function addToBoard(gh: GitHub, board: Board, contentNodeId: string): Promise<string> {
  const d = await gh.graphql('mutation($p:ID!,$c:ID!){addProjectV2ItemById(input:{projectId:$p,contentId:$c}){item{id}}}', { p: board.projectId, c: contentNodeId });
  return d.addProjectV2ItemById.item.id;
}

export async function setItemStatus(gh: GitHub, board: Board, itemId: string, status: Status): Promise<void> {
  await gh.graphql(
    'mutation($p:ID!,$i:ID!,$f:ID!,$o:String!){updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,value:{singleSelectOptionId:$o}}){projectV2Item{id}}}',
    { p: board.projectId, i: itemId, f: board.statusFieldId, o: board.options[status] },
  );
}

/** All issue items on the board (paginated). */
export async function listItems(gh: GitHub, board: Board): Promise<BoardItem[]> {
  const items: BoardItem[] = [];
  let after: string | null = null;
  do {
    const d: any = await gh.graphql(
      `query($p:ID!,$a:String){node(id:$p){... on ProjectV2{items(first:100,after:$a){pageInfo{hasNextPage endCursor}nodes{id
        fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name}}
        content{... on Issue{number id title createdAt state labels(first:30){nodes{name}}}}}}}}}`,
      { p: board.projectId, a: after },
    );
    const page = d.node.items;
    for (const n of page.nodes) {
      if (!n.content?.number) continue; // drafts and PRs are not tickets
      const s = n.fieldValueByName?.name;
      items.push({
        itemId: n.id,
        number: n.content.number,
        nodeId: n.content.id,
        title: n.content.title,
        status: s && isStatus(s) ? s : undefined,
        labels: n.content.labels.nodes.map((l: any) => l.name),
        createdAt: n.content.createdAt,
        state: n.content.state,
      });
    }
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return items;
}
