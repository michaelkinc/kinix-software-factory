import { describe, expect, it } from './expect.ts';
import { Store } from '../src/store/db.ts';

describe('running agents (KSF Control "working now")', () => {
  it('an agent is running from SubagentStart until SubagentStop, and gets its ticket on the way', () => {
    const s = new Store(':memory:');
    s.agentStarted({ agentId: 'a1', repo: 'me/lunch', role: 'backend' });
    s.agentStarted({ agentId: 'a2', repo: 'me/lunch', role: 'qa', number: 6 });
    expect(s.runningAgents().map((a) => [a.agent_id, a.number])).toEqual([['a1', null], ['a2', 6]]);

    s.setAgentTicket('a1', 5);
    const v1 = s.version();
    s.agentFinished('a2', 6);
    expect(s.version() !== v1).toBe(true); // the dashboard is pushed a change
    expect(s.dashboard().agents.map((a) => [a.agent_id, a.number, a.role])).toEqual([['a1', 5, 'backend']]);
  });

  it('a crashed agent that never reports back drops off after the max age', () => {
    const s = new Store(':memory:');
    s.agentStarted({ agentId: 'old', repo: 'me/lunch', role: 'reviewer' });
    s.db.prepare("UPDATE agents SET started_at = '2020-01-01T00:00:00.000Z'").run();
    expect(s.runningAgents()).toEqual([]);
  });
});
