import { describe, expect, it } from './expect.ts';
// @ts-expect-error plain JS module without types
import { decide } from '../hooks/guard-rules.mjs';

const root = '/repo';
const ctx = { root, existsOnDevelop: (rel: string) => rel === 'test/poll.test.ts' };
const bash = (command: string, agent = 'ksf:backend') => decide({ tool_name: 'Bash', tool_input: { command }, agent_type: agent }, ctx);
const write = (file_path: string, agent: string) => decide({ tool_name: 'Write', tool_input: { file_path }, agent_type: agent }, ctx);
const read = (file_path: string, agent: string) => decide({ tool_name: 'Read', tool_input: { file_path }, agent_type: agent }, ctx);

describe('guard: branch safety (everyone)', () => {
  it('blocks force push and pushes to protected branches, even for humans', () => {
    expect(bash('git push --force origin ksf/1-x', '')).toMatch(/Force push/);
    expect(bash('git push origin develop', '')).toMatch(/develop/);
    expect(bash('git push origin HEAD:master', '')).toMatch(/master/);
    expect(bash('git push origin feature/x', '')).toBeUndefined();
    expect(bash('npm test', '')).toBeUndefined();
  });
});

describe('guard: agents', () => {
  it('agents never push or write to GitHub directly', () => {
    expect(bash('git push origin ksf/1-x')).toMatch(/do not push/);
    expect(bash('gh pr merge 3 --squash', 'ksf:chief')).toMatch(/MCP/);
    expect(bash('gh issue edit 3 --add-label x', 'ksf:qa')).toMatch(/MCP/);
    expect(bash('gh api -X POST repos/a/b/labels', 'ksf:ops')).toMatch(/API/);
    expect(bash('gh pr view 3', 'ksf:reviewer')).toBeUndefined();
    expect(bash('git commit -am "x"')).toBeUndefined();
  });
  it('keeps secrets away', () => {
    expect(bash('cat .env')).toMatch(/Secrets/);
    expect(bash('printenv')).toMatch(/Secrets/);
    expect(bash('ps aux')).toMatch(/Secrets/);
    expect(read('/repo/.ksf/wt/1/.env.local', 'ksf:backend')).toMatch(/Secrets/);
    expect(bash('npm run env:check')).toBeUndefined();
  });
  it('hides holdout tests from developers only', () => {
    expect(bash('ls .ksf/holdout/1')).toMatch(/hidden/);
    expect(read('/repo/.ksf/holdout/1/t.test.ts', 'ksf:frontend')).toMatch(/hidden/);
    expect(read('/repo/.ksf/holdout/1/t.test.ts', 'ksf:qa')).toBeUndefined();
    expect(decide({ tool_name: 'Grep', tool_input: { pattern: 'x' }, agent_type: 'ksf:backend' }, ctx)).toMatch(/worktree/);
    expect(decide({ tool_name: 'Grep', tool_input: { pattern: 'x', path: '/repo/.ksf/wt/1' }, agent_type: 'ksf:backend' }, ctx)).toBeUndefined();
  });
  it('developers write only inside a worktree and never edit existing tests', () => {
    expect(write('/repo/.ksf/wt/4/src/poll.ts', 'ksf:backend')).toBeUndefined();
    expect(write('/repo/.ksf/wt/4/test/new.test.ts', 'ksf:backend')).toBeUndefined();
    expect(write('/repo/.ksf/wt/4/test/poll.test.ts', 'ksf:backend')).toMatch(/existing test/);
    expect(write('/repo/src/poll.ts', 'ksf:backend')).toMatch(/worktree/);
    expect(write('/repo/.ksf/wt/4/.claude/settings.json', 'ksf:frontend')).toMatch(/configuration/);
    expect(write('/etc/hosts', 'ksf:backend')).toMatch(/outside/);
  });
  it('chief, architect and qa write only their own areas; reviewer is read-only', () => {
    expect(write('/repo/docs/PRODUCT.md', 'ksf:chief')).toBeUndefined();
    expect(write('/repo/.ksf/notes/index.md', 'ksf:chief')).toBeUndefined();
    expect(write('/repo/src/app.ts', 'ksf:chief')).toMatch(/may write only/);
    expect(bash('git commit -m x', 'ksf:chief')).toMatch(/chief/);
    expect(write('/repo/CLAUDE.md', 'ksf:architect')).toBeUndefined();
    expect(write('/repo/.ksf/holdout/3/a.test.ts', 'ksf:qa')).toBeUndefined();
    expect(write('/repo/.ksf/wt/3/a.test.ts', 'ksf:qa')).toMatch(/may write only/);
    expect(write('/repo/x.md', 'ksf:reviewer')).toMatch(/read-only/);
  });
  it('humans without the chief are not restricted beyond branch safety', () => {
    expect(write('/repo/src/app.ts', '')).toBeUndefined();
  });
});
