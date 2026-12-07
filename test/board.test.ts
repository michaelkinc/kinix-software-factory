import { describe, expect, it } from './expect.ts';
import { allowedTargets, assertTransition, TransitionError } from '../src/core/board.ts';

describe('board transitions', () => {
  it('lets only a human approve Backlog → Todo', () => {
    expect(() => assertTransition('Backlog', 'Todo', 'human')).not.toThrow();
    expect(() => assertTransition('Backlog', 'Todo', 'pipeline')).toThrow(/only be done by: human/);
  });

  it('walks the happy path', () => {
    assertTransition('Todo', 'In Progress', 'pipeline');
    assertTransition('In Progress', 'In Review', 'pipeline');
    assertTransition('In Review', 'In Test', 'pipeline');
    assertTransition('In Test', 'Done', 'gate');
  });

  it('only the merge gate may mark Done', () => {
    expect(() => assertTransition('In Test', 'Done', 'pipeline')).toThrow(TransitionError);
  });

  it('allows rework loops back to In Progress', () => {
    assertTransition('In Review', 'In Progress', 'pipeline');
    assertTransition('In Test', 'In Progress', 'pipeline');
  });

  it('anything in flight can be Blocked; Backlog and Done cannot', () => {
    for (const s of ['Todo', 'In Progress', 'In Review', 'In Test'] as const) assertTransition(s, 'Blocked', 'pipeline');
    expect(() => assertTransition('Backlog', 'Blocked', 'pipeline')).toThrow(/not in flight/);
    expect(() => assertTransition('Done', 'Blocked', 'human')).toThrow(/final/);
  });

  it('skipping states is illegal and the error lists legal moves', () => {
    expect(() => assertTransition('Todo', 'Done', 'pipeline')).toThrow(/may move it to: In Progress, Blocked/);
  });

  it('only a human unblocks', () => {
    expect(allowedTargets('Blocked', 'pipeline')).toEqual([]);
    expect(allowedTargets('Blocked', 'human')).toEqual(['Backlog', 'Todo', 'In Progress', 'Done']);
  });
});
