/**
 * The ticket state machine. The GitHub Projects "Status" field is the single source of truth;
 * this module decides which moves are legal and who may make them.
 */
export const STATUSES = ['Backlog', 'Todo', 'In Progress', 'In Review', 'In Test', 'Done', 'Blocked'] as const;
export type Status = (typeof STATUSES)[number];

/** Who is asking for the move. `human` = the user (via a permission-gated tool); `pipeline` = ksf:run; `gate` = the merge gate. */
export type Actor = 'human' | 'pipeline' | 'gate';

type Rule = { from: Status | '*'; to: Status; actors: readonly Actor[]; note: string };

const RULES: readonly Rule[] = [
  { from: 'Backlog', to: 'Todo', actors: ['human'], note: 'approval is the trust gate: only a human makes a ticket runnable' },
  { from: 'Todo', to: 'Backlog', actors: ['human'], note: 'un-approve' },
  { from: 'Todo', to: 'In Progress', actors: ['pipeline'], note: 'claim' },
  { from: 'In Progress', to: 'In Review', actors: ['pipeline'], note: 'PR opened' },
  { from: 'In Review', to: 'In Progress', actors: ['pipeline'], note: 'review sent it back for rework' },
  { from: 'In Review', to: 'In Test', actors: ['pipeline'], note: 'review passed, preview deployed' },
  { from: 'In Test', to: 'In Progress', actors: ['pipeline'], note: 'an acceptance criterion failed on preview' },
  { from: 'In Test', to: 'Done', actors: ['gate'], note: 'merged into develop and staging green' },
  { from: 'In Review', to: 'Done', actors: ['gate'], note: 'the PR was merged on GitHub (verified by the gate)' },
  { from: '*', to: 'Blocked', actors: ['pipeline', 'gate', 'human'], note: 'needs a human decision' },
  { from: 'Blocked', to: 'Backlog', actors: ['human'], note: 'parked' },
  { from: 'Blocked', to: 'Todo', actors: ['human'], note: 'unblocked, run again from the start' },
  { from: 'Blocked', to: 'In Progress', actors: ['human'], note: 'unblocked, resume' },
  { from: 'Blocked', to: 'Done', actors: ['human'], note: 'human merged a high-risk PR themselves' },
];

export class TransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TransitionError';
  }
}

export function isStatus(v: string): v is Status {
  return (STATUSES as readonly string[]).includes(v);
}

/** Pure check: the rule that allows the move, or a reason why not. Never recurses. */
function check(from: Status, to: Status, actor: Actor): { rule: Rule } | { error: string; ruleExists: boolean } {
  if (from === to) return { error: `Ticket is already in "${to}".`, ruleExists: false };
  if (from === 'Done') return { error: 'Done is final. File a bug ticket instead of reopening.', ruleExists: false };
  if (to === 'Blocked' && from === 'Backlog') return { error: 'A Backlog ticket cannot be blocked; it is not in flight.', ruleExists: false };
  const rule = RULES.find((r) => (r.from === from || r.from === '*') && r.to === to);
  if (!rule) return { error: `"${from}" → "${to}" is not a legal move.`, ruleExists: false };
  if (!rule.actors.includes(actor)) return { error: `"${from}" → "${to}" can only be done by: ${rule.actors.join(', ')} (${rule.note}).`, ruleExists: true };
  return { rule };
}

export function allowedTargets(from: Status, actor: Actor): Status[] {
  return STATUSES.filter((to) => 'rule' in check(from, to, actor));
}

/** Returns the matching rule or throws a TransitionError explaining what would be legal instead. */
export function assertTransition(from: Status, to: Status, actor: Actor): Rule {
  const res = check(from, to, actor);
  if ('rule' in res) return res.rule;
  if (res.ruleExists || from === to || from === 'Done' || (to === 'Blocked' && from === 'Backlog')) throw new TransitionError(res.error);
  const legal = allowedTargets(from, actor);
  throw new TransitionError(`${res.error} ${actor} may move it to: ${legal.join(', ') || 'nothing'}.`);
}
