/**
 * Deterministic dispatcher: which Todo ticket runs next. Deliberately dumb — research shows
 * LLM dispatchers invent runs. Order: release-blocker > P0 > P1 > P2, then oldest first.
 */
import { labelValue } from './labels.ts';
import type { Status } from './board.ts';

export interface TicketSummary {
  number: number;
  status: Status;
  labels: readonly string[];
  createdAt: string;
  /** Issue numbers this ticket is blocked by. */
  blockedBy: readonly number[];
  locked?: boolean;
}

export interface DispatchContext {
  /** Status of every ticket referenced as a blocker (missing = unknown = not done). */
  statusOf: (n: number) => Status | undefined;
  inFlight: number;
  maxParallel: number;
  /** Tickets waiting for the human (Blocked); when the queue is full the factory stops pulling work. */
  waitingForHuman: number;
  maxWaitingForHuman: number;
  stopped: boolean;
}

export type Dispatchable = { ok: true } | { ok: false; reason: string };

export function canRun(t: TicketSummary, ctx: Pick<DispatchContext, 'statusOf' | 'stopped'>): Dispatchable {
  if (ctx.stopped) return { ok: false, reason: 'ksf:stop is set' };
  if (t.status !== 'Todo') return { ok: false, reason: `ticket is in "${t.status}", only Todo tickets run` };
  if (t.labels.includes('ksf:stop')) return { ok: false, reason: 'ticket has ksf:stop' };
  if (t.locked) return { ok: false, reason: 'ticket is already claimed' };
  const open = t.blockedBy.filter((n) => ctx.statusOf(n) !== 'Done');
  if (open.length) return { ok: false, reason: `waiting for #${open.join(', #')} to be Done` };
  return { ok: true };
}

function rank(t: TicketSummary): number {
  if (t.labels.includes('release-blocker')) return 0;
  const p = labelValue(t.labels, 'priority');
  return p === 'P0' ? 1 : p === 'P1' ? 2 : p === 'P2' ? 3 : 4;
}

export function pickNext(tickets: readonly TicketSummary[], ctx: DispatchContext): { ticket?: TicketSummary; reason: string } {
  if (ctx.stopped) return { reason: 'factory stopped (ksf:stop)' };
  if (ctx.inFlight >= ctx.maxParallel) return { reason: `concurrency limit reached (${ctx.inFlight}/${ctx.maxParallel})` };
  if (ctx.waitingForHuman >= ctx.maxWaitingForHuman)
    return { reason: `${ctx.waitingForHuman} tickets are waiting for you in Blocked; resolve some before the factory takes new work` };
  const runnable = tickets
    .filter((t) => canRun(t, ctx).ok)
    .sort((a, b) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt) || a.number - b.number);
  const ticket = runnable[0];
  return ticket ? { ticket, reason: `#${ticket.number} is the highest-priority runnable ticket` } : { reason: 'no runnable ticket in Todo' };
}
