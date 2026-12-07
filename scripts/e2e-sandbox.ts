/**
 * Live end-to-end check of the control plane against a real GitHub repo + Projects board.
 * Usage: node scripts/e2e-sandbox.ts <path-to-clone-with-.ksf>
 * Walks one ticket: create → approve → next → claim → commit → PR → verdicts → risk → merge gate.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Factory } from '../src/factory.ts';
import { Store } from '../src/store/db.ts';

const root = process.argv[2];
if (!root) throw new Error('usage: e2e-sandbox.ts <repo-root>');
const f = Factory.load(root, { store: new Store(join(root, '.ksf', 'e2e.db')) });
const step = (s: string, v?: unknown) => console.log(`✔ ${s}${v === undefined ? '' : ' ' + JSON.stringify(v)}`);

const setup = await f.setup();
step('setup', setup);

const body = `## Story
As a colleague I want to see the lunch poll so that I can vote.

## Acceptance criteria
- [ ] AC1 (api): Given a poll exists, When I GET /api/poll, Then I receive its options
`;
const blocker = await f.createTicket({ title: 'E2E blocker ticket', body, labels: ['type:technical', 'area:backend', 'size:S', 'priority:P2', 'source:human'] });
const t = await f.createTicket({ title: 'E2E: show the lunch poll', body, labels: ['type:feature', 'area:backend', 'size:S', 'priority:P1'], blockedBy: [blocker.number] });
step('created', { blocker: blocker.number, ticket: t.number });

step('readiness (expect missing source)', await f.readiness(t.number));
await f.setLabels(t.number, { add: ['source:human'] });
step('approve', await f.approve(t.number));
step('next (blocked by dependency)', await f.next());

try {
  await f.claim(t.number);
  throw new Error('claim should have failed');
} catch (e) {
  step('claim refused', (e as Error).message);
}
try {
  await f.move(blocker.number, 'Todo', 'pipeline', 'should fail');
  throw new Error('pipeline approve should have failed');
} catch (e) {
  step('pipeline cannot approve', (e as Error).message.split('(')[0]);
}

// Pretend the blocker went through the pipeline (state machine path) to unblock the ticket
await f.approve(blocker.number);
await f.move(blocker.number, 'In Progress', 'pipeline', 'e2e');
await f.move(blocker.number, 'In Review', 'pipeline', 'e2e');
await f.move(blocker.number, 'In Test', 'pipeline', 'e2e');
await f.move(blocker.number, 'Done', 'gate', 'e2e');
step('next', await f.next());

const claim = await f.claim(t.number);
step('claim', { branch: claim.branch, developer: claim.developer, criteria: claim.criteria.map((c) => c.id) });

writeFileSync(join(claim.worktree, 'api', 'poll.js'), 'export const poll = () => ({ options: ["Pho", "Pizza"] });\n');
execFileSync('git', ['add', '-A'], { cwd: claim.worktree });
execFileSync('git', ['commit', '-q', '-m', `#${t.number} add poll endpoint`], { cwd: claim.worktree });

const loop = await f.loopFailed(t.number, 'verify_fix', 'test:poll returns options');
step('loop decision after 1 failure', loop);

const pr = await f.openPr(t.number, 'Adds GET /api/poll returning options. Verified by unit test (e2e stub).');
step('pr', pr);
await f.recordVerdict(t.number, 'review', true, 'no findings');
await f.move(t.number, 'In Test', 'pipeline', 'review passed');
await f.recordVerdict(t.number, 'qa', true, 'AC1 passed on preview');
step('risk', await f.risk(t.number));
step('merge gate', await f.mergeGate(t.number));
step('detail', await f.ticketDetail(t.number));
