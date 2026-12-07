import { describe, expect, it } from './expect.ts';
import type { Status } from '../src/core/board.ts';
import { canRun, pickNext, type TicketSummary } from '../src/core/dispatch.ts';

const t = (number: number, labels: string[], extra: Partial<TicketSummary> = {}): TicketSummary => ({
  number,
  status: 'Todo',
  labels,
  createdAt: `2026-12-0${number}T00:00:00Z`,
  blockedBy: [],
  ...extra,
});
const statuses: Record<number, Status> = { 1: 'Done', 2: 'In Progress' };
const ctx = { statusOf: (n: number) => statuses[n], inFlight: 0, maxParallel: 2, waitingForHuman: 0, maxWaitingForHuman: 3, stopped: false };

describe('dispatcher', () => {
  it('orders release-blocker > P0 > P1 > P2, then oldest', () => {
    const r = pickNext([t(3, ['priority:P2']), t(4, ['priority:P1']), t(5, ['priority:P1']), t(6, ['priority:P2', 'release-blocker'])], ctx);
    expect(r.ticket?.number).toBe(6);
    expect(pickNext([t(3, ['priority:P2']), t(5, ['priority:P1']), t(4, ['priority:P1'])], ctx).ticket?.number).toBe(4);
  });

  it('waits for blockers to be Done, not merely started', () => {
    expect(canRun(t(3, [], { blockedBy: [1] }), ctx).ok).toBe(true);
    expect(canRun(t(3, [], { blockedBy: [2] }), ctx)).toEqual({ ok: false, reason: 'waiting for #2 to be Done' });
  });

  it('refuses non-Todo, locked and stopped tickets', () => {
    expect(canRun(t(3, [], { status: 'Backlog' }), ctx).ok).toBe(false);
    expect(canRun(t(3, [], { locked: true }), ctx).ok).toBe(false);
    expect(canRun(t(3, ['ksf:stop']), ctx).ok).toBe(false);
  });

  it('stops pulling work at the concurrency limit or when the human queue is full', () => {
    expect(pickNext([t(3, ['priority:P1'])], { ...ctx, inFlight: 2 }).ticket).toBeUndefined();
    expect(pickNext([t(3, ['priority:P1'])], { ...ctx, waitingForHuman: 3 }).reason).toMatch(/waiting for you/);
  });
});
