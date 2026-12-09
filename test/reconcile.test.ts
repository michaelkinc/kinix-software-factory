/**
 * A human may merge a PR on GitHub themselves (high-risk PRs are theirs to merge). The board must follow,
 * otherwise the ticket stays Blocked and everything that depends on it never becomes runnable.
 */
import { describe, expect, it } from './expect.ts';
import { parseConfig } from '../src/core/config.ts';
import { Factory } from '../src/factory.ts';
import { Store } from '../src/store/db.ts';

const CONFIG = parseConfig(`
version: 1
project: { name: lunch }
github: { owner: me, repo: lunch }
areas:
  backend: { paths: ["api/**"], agent: "ksf:backend", verify: "npm test" }
`);

const pr = (number: number, merged: boolean) => ({
  number, html_url: `https://github.com/me/lunch/pull/${number}`, state: merged ? 'closed' : 'open', merged,
  head: { ref: 'ksf/x', sha: 'aaaaaaa1111' }, base: { ref: 'develop' }, title: 't', body: '', merge_commit_sha: merged ? 'bbbbbbb2222' : null,
});

function setup(board: { number: number; status: string; pr?: number; merged?: boolean }[]) {
  const store = new Store(':memory:');
  const gh = {
    async rest(_m: string, path: string) {
      const n = Number(path.split('/').pop());
      const t = board.find((b) => b.pr === n)!;
      return pr(n, Boolean(t.merged));
    },
  } as any;
  const f = new Factory({ root: '/nonexistent', config: CONFIG, gh, store });
  for (const b of board) if (b.pr) store.upsertTicket('me/lunch', b.number, { pr: b.pr });
  const items = board.map((b) => ({ itemId: `i${b.number}`, number: b.number, nodeId: `n${b.number}`, title: `#${b.number}`, status: b.status, labels: [], createdAt: '2026-12-01' }));
  const moves: [number, string, string, string][] = [];
  Object.assign(f, {
    items: async () => items,
    move: async (n: number, to: string, actor: string, reason: string) => {
      moves.push([n, to, actor, reason]);
      items.find((i) => i.number === n)!.status = to;
      return { to };
    },
    workpad: async () => undefined,
  });
  return { f, moves, items };
}

describe('reconcileMerged', () => {
  it('a Blocked ticket whose PR the human merged moves to Done as the human; unmerged ones stay', async () => {
    const { f, moves } = setup([
      { number: 5, status: 'Blocked', pr: 27, merged: true },
      { number: 6, status: 'Blocked', pr: 28, merged: false },
      { number: 7, status: 'In Test', pr: 29, merged: true },
      { number: 8, status: 'Todo' },
    ]);
    expect(await f.reconcileMerged()).toEqual([5, 7]);
    expect(moves).toEqual([
      [5, 'Done', 'human', 'PR #27 merged on GitHub (bbbbbbb)'],
      [7, 'Done', 'gate', 'PR #29 merged on GitHub (bbbbbbb)'],
    ]);
  });

  it('the merge gate on an already-merged PR moves the ticket to Done instead of leaving it Blocked', async () => {
    const { f, items } = setup([{ number: 5, status: 'Blocked', pr: 27, merged: true }]);
    Object.assign(f, { item: async (n: number) => items.find((i) => i.number === n) });
    const r = await f.mergeGate(5);
    expect(r.merged).toBe(true);
    expect(items[0]!.status).toBe('Done');
  });
});
