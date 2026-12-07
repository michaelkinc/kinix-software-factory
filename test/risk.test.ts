import { describe, expect, it } from './expect.ts';
import { DEFAULT_SENSITIVE_PATHS } from '../src/core/config.ts';
import { automergeAllowed, combineWithModel, scoreRisk, type ChangedFile } from '../src/core/risk.ts';

const policy = { sensitive_paths: [...DEFAULT_SENSITIVE_PATHS], max_diff_lines_low: 300 };
const f = (path: string, add = 10, status: ChangedFile['status'] = 'modified'): ChangedFile => ({ path, status, additions: add, deletions: 0 });

describe('scoreRisk', () => {
  it('small ordinary change is low', () => {
    const r = scoreRisk({ files: [f('api/src/poll.ts', 40), f('api/test/poll.test.ts', 30, 'added')] }, policy);
    expect(r.level).toBe('low');
    expect(r.vetoes).toEqual([]);
  });

  for (const path of ['.claude/settings.json', 'CLAUDE.md', 'web/CLAUDE.md', '.github/workflows/ci.yml', 'api/db/migrations/0003_add_votes.sql', 'api/src/auth/session.ts', '.ksf/ksf.yml', 'Dockerfile']) {
    it(`sensitive path ${path} is a high veto`, () => {
      const r = scoreRisk({ files: [f(path, 1)] }, policy);
      expect(r.level).toBe('high');
      expect(r.vetoes[0]).toMatch(/sensitive/);
    });
  }

  it('deleting a test is a veto, adding one is not', () => {
    expect(scoreRisk({ files: [f('api/test/poll.test.ts', 0, 'deleted')] }, policy).level).toBe('high');
    expect(scoreRisk({ files: [f('api/test/new.test.ts', 20, 'added')] }, policy).level).toBe('low');
  });

  it('new dependencies and serious security findings are vetoes', () => {
    expect(scoreRisk({ files: [f('a.ts')], newDependencies: ['left-pad'] }, policy).level).toBe('high');
    expect(scoreRisk({ files: [f('a.ts')], securityFindings: [{ severity: 'medium', title: 'XSS' }] }, policy).level).toBe('high');
    expect(scoreRisk({ files: [f('a.ts')], securityFindings: [{ severity: 'low', title: 'verbose error' }] }, policy).level).toBe('medium');
  });

  it('diff size drives medium and high', () => {
    expect(scoreRisk({ files: [f('a.ts', 301)] }, policy).level).toBe('medium');
    expect(scoreRisk({ files: [f('a.ts', 901)] }, policy).level).toBe('high');
  });
});

describe('combineWithModel', () => {
  const low = scoreRisk({ files: [f('a.ts')] }, policy);
  it('model can raise', () => {
    const r = combineWithModel(low, 'medium', 'touches billing logic');
    expect(r.level).toBe('medium');
    expect(r.reasons.at(-1)).toMatch(/billing/);
  });
  it('model cannot lower', () => {
    const high = scoreRisk({ files: [f('CLAUDE.md')] }, policy);
    expect(combineWithModel(high, 'low').level).toBe('high');
  });
});

describe('automergeAllowed', () => {
  it('follows policy', () => {
    expect(automergeAllowed('low', 'none')).toBe(false);
    expect(automergeAllowed('low', 'low')).toBe(true);
    expect(automergeAllowed('medium', 'low')).toBe(false);
    expect(automergeAllowed('medium', 'low+medium')).toBe(true);
    expect(automergeAllowed('high', 'low+medium')).toBe(false);
  });
});
