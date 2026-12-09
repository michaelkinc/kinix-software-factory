import { describe, expect, it } from './expect.ts';
import { ConfigError, parseConfig, priceFor } from '../src/core/config.ts';

const MINIMAL = `
version: 1
project: { name: lunch }
github: { owner: me, repo: lunch }
areas:
  backend: { paths: ["api/**"], agent: "ksf:backend", verify: "npm test" }
`;

describe('parseConfig', () => {
  it('fills every default from a minimal file', () => {
    const c = parseConfig(MINIMAL);
    expect(c.branches).toEqual({ develop: 'develop', production: 'master' });
    expect(c.loops.review_fix.max_rounds).toBe(3);
    expect(c.loops.verify_fix.max_rounds).toBe(2);
    expect(c.models.developer.L.model).toBe('opus');
    expect(c.policy.automerge).toBe('none');
    expect(c.policy.sensitive_paths).toContain('.claude/**');
    expect(c.escalation.ladder).toHaveLength(2);
    expect(c.bugs.auto_todo).toEqual(['regression']);
    expect(c.environments.staging_port).toBe(8080);
  });

  it('keeps explicit overrides', () => {
    const c = parseConfig(MINIMAL + `\nloops: { review_fix: { max_rounds: 5 } }\npolicy: { automerge: low }\n`);
    expect(c.loops.review_fix.max_rounds).toBe(5);
    expect(c.loops.qa_fix.max_rounds).toBe(2);
    expect(c.policy.automerge).toBe('low');
  });

  it('reports every problem with its path', () => {
    try {
      parseConfig(`version: 2\nproject: {}\ngithub: { owner: me, repo: x }\nareas: { Backend: { paths: [], agent: a, verify: v } }`);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      const msg = (e as ConfigError).issues.join('\n');
      expect(msg).toMatch(/version/);
      expect(msg).toMatch(/project\.name/);
      expect(msg).toMatch(/areas/);
    }
  });

  it('rejects an escalation step that changes nothing', () => {
    expect(() => parseConfig(MINIMAL + `\nescalation: { ladder: [ { after_round: 1 } ] }\n`)).toThrow(/must change the model or the effort/);
  });

  it('rejects YAML syntax errors as ConfigError', () => {
    expect(() => parseConfig('version: [1')).toThrow(ConfigError);
  });
});

describe('priceFor', () => {
  it('uses project overrides before defaults', () => {
    expect(priceFor({ pricing: {} }, 'claude-opus-5-5')?.input).toBe(4);
    expect(priceFor({ pricing: { 'claude-opus-5-5': { input: 1, output: 2, cache_read: 0, cache_write_5m: 0, cache_write_1h: 0 } } }, 'claude-opus-5-5')?.input).toBe(1);
    expect(priceFor({ pricing: {} }, 'unknown-model')).toBeUndefined();
  });
});

describe('templates', () => {
  it('the ksf.yml template is a valid config', async () => {
    const { readFileSync } = await import('node:fs');
    const cfg = parseConfig(readFileSync(new URL('../templates/.ksf/ksf.yml', import.meta.url), 'utf8'));
    expect(Object.keys(cfg.areas)).toEqual(['backend', 'frontend']);
    expect(cfg.policy.automerge).toBe('low');
  });
});

describe('bootstrap', () => {
  it('fills the ksf.yml template from the interview and keeps comments', async () => {
    const { readFileSync } = await import('node:fs');
    const { renderKsfYml } = await import('../src/bootstrap.ts');
    const tpl = readFileSync(new URL('../templates/.ksf/ksf.yml', import.meta.url), 'utf8');
    const out = renderKsfYml(tpl, { owner: 'me', repo: 'lunch', name: 'Lunch', description: 'Team lunch voting', areas: { backend: { paths: ['api/**'], agent: 'backend', verify: 'npm test' } }, deployHost: 'mini', stagingPort: 8080, productionPort: 8000 });
    const cfg = parseConfig(out);
    expect(cfg.github).toMatchObject({ owner: 'me', repo: 'lunch' });
    expect(Object.keys(cfg.areas)).toEqual(['backend']);
    expect(cfg.deploy.host).toBe('mini');
    expect(out).toMatch(/# Areas map paths/);
  });
  it('setup before the interview keeps the placeholder areas until the design is committed', async () => {
    const { readFileSync } = await import('node:fs');
    const { renderKsfYml } = await import('../src/bootstrap.ts');
    const tpl = readFileSync(new URL('../templates/.ksf/ksf.yml', import.meta.url), 'utf8');
    const cfg = parseConfig(renderKsfYml(tpl, { owner: 'me', repo: 'lunch', name: 'Lunch', description: 'Team lunch voting', deployHost: 'mini' }));
    expect(Object.keys(cfg.areas).length > 0).toBe(true);
    expect(cfg.deploy.host).toBe('mini');
  });
});

describe('deploy options', () => {
  const store = (rows: { repo: string; root: string; staging_url: string | null; production_url: string | null }[]) =>
    ({ projects: () => rows.map((r) => ({ name: r.repo, ...r })) }) as any;
  it('suggests the host other projects use and the next free ports', async () => {
    const { deployOptions } = await import('../src/bootstrap.ts');
    const r = await deployOptions({
      probe: false,
      store: store([
        { repo: 'me/a', root: '/nonexistent/a', staging_url: 'http://mini:8080', production_url: 'http://mini:8000' },
        { repo: 'me/b', root: '/nonexistent/b', staging_url: 'http://mini:8081', production_url: 'http://mini:8001' },
      ]),
    });
    expect(r.suggestion).toMatchObject({ host: 'mini', staging_port: 8082, production_port: 8002 });
    expect(r.known[0]?.projects).toEqual(['me/a', 'me/b']);
  });
  it('has no suggestion on a fresh machine and says what to ask', async () => {
    const { deployOptions } = await import('../src/bootstrap.ts');
    const r = await deployOptions({ probe: false, store: store([]) });
    expect(r.suggestion).toBe(undefined);
    expect(typeof r.note).toBe('string');
  });
});
