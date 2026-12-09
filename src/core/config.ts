/**
 * `.ksf/ksf.yml` — the per-repository contract. Everything KSF needs to know about a
 * project lives here, which is what keeps the factory stack-agnostic.
 */
import { z } from 'zod';
import { parse as parseYaml } from 'yaml';

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = (typeof EFFORTS)[number];
export const SIZES = ['S', 'M', 'L'] as const;
export type Size = (typeof SIZES)[number];

const modelId = z.string().min(1);
const effort = z.enum(EFFORTS);
const areaName = z.string().regex(/^[a-z][a-z0-9-]*$/, 'area names are lowercase kebab-case');

const RoleModel = z.object({ model: modelId, effort: effort.default('medium') });

const LoopCap = z.object({ max_rounds: z.number().int().min(1).max(10) });

const EscalationStep = z
  .object({
    after_round: z.number().int().min(1),
    model: modelId.optional(),
    effort: effort.optional(),
  })
  .refine((s) => s.model !== undefined || s.effort !== undefined, 'an escalation step must change the model or the effort');

/** Glob patterns whose changes always make a PR high-risk (agent config, CI, secrets, data). */
export const DEFAULT_SENSITIVE_PATHS = [
  '.claude/**',
  '**/CLAUDE.md',
  '.mcp.json',
  '.github/**',
  '.ksf/**',
  '**/migrations/**',
  '**/migration/**',
  '**/*auth*/**',
  '**/*security*/**',
  'Dockerfile',
  '**/Dockerfile',
  'compose.yml',
  'compose.yaml',
  'docker-compose*.yml',
  'Caddyfile',
] as const;

/** List prices in USD per million tokens (first-party API). Calibrated 2026-12-07 against Claude Code's own cost report. */
export const DEFAULT_PRICING: Record<string, Price> = {
  'claude-fable-5-2': { input: 8, output: 40, cache_read: 0.2, cache_write_5m: 10, cache_write_1h: 16 },
  'claude-opus-5-5': { input: 4, output: 20, cache_read: 0.2, cache_write_5m: 5, cache_write_1h: 8 },
  'claude-sonnet-5-5': { input: 2, output: 10, cache_read: 0.1, cache_write_5m: 2.5, cache_write_1h: 4 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cache_read: 0.01, cache_write_5m: 0.125, cache_write_1h: 0.2 },
};

const PriceSchema = z.object({
  input: z.number().nonnegative(),
  output: z.number().nonnegative(),
  cache_read: z.number().nonnegative(),
  cache_write_5m: z.number().nonnegative(),
  cache_write_1h: z.number().nonnegative(),
});
export type Price = z.infer<typeof PriceSchema>;

export const KsfConfigSchema = z.object({
  version: z.literal(1),
  project: z.object({
    name: z.string().min(1),
    description: z.string().default(''),
  }),
  github: z.object({
    owner: z.string().min(1),
    repo: z.string().min(1),
    project_number: z.number().int().positive().optional(),
  }),
  branches: z
    .object({ develop: z.string().default('develop'), production: z.string().default('master') })
    .prefault({}),
  areas: z
    .record(
      areaName,
      z.object({
        paths: z.array(z.string().min(1)).min(1),
        agent: z.string().min(1),
        verify: z.string().min(1),
        format: z.string().optional(),
      }),
    )
    .refine((a) => Object.keys(a).length > 0, 'at least one area is required'),
  models: z
    .object({
      architect: RoleModel.default({ model: 'opus', effort: 'high' }),
      developer: z
        .record(z.enum(SIZES), RoleModel)
        .default({ S: { model: 'sonnet', effort: 'medium' }, M: { model: 'sonnet', effort: 'high' }, L: { model: 'opus', effort: 'high' } }),
      reviewer: RoleModel.default({ model: 'opus', effort: 'high' }),
      qa: RoleModel.default({ model: 'sonnet', effort: 'medium' }),
      triage: RoleModel.default({ model: 'haiku', effort: 'low' }),
    })
    .prefault({}),
  loops: z
    .object({
      verify_fix: LoopCap.default({ max_rounds: 2 }),
      review_fix: LoopCap.default({ max_rounds: 3 }),
      qa_fix: LoopCap.default({ max_rounds: 2 }),
    })
    .prefault({}),
  escalation: z
    .object({
      ladder: z.array(EscalationStep).default([
        { after_round: 1, effort: 'high' },
        { after_round: 2, model: 'opus', effort: 'xhigh' },
      ]),
      stuck_detection: z.boolean().default(true),
    })
    .prefault({}),
  budget: z.object({ usd_per_ticket: z.number().positive().default(25) }).prefault({}),
  /** How many tickets /ksf:run --all works on at once (each has its own worktree, branch and preview port). */
  pipeline: z.object({ max_parallel: z.number().int().min(1).max(8).default(2) }).prefault({}),
  policy: z
    .object({
      automerge: z.enum(['none', 'low', 'low+medium']).default('none'),
      sensitive_paths: z.array(z.string()).default([...DEFAULT_SENSITIVE_PATHS]),
      max_diff_lines_low: z.number().int().positive().default(300),
      /** Refuse to merge when the PR has no CI checks at all (KSF projects always have CI). */
      require_ci: z.boolean().default(true),
    })
    .prefault({}),
  bugs: z.object({ auto_todo: z.array(z.enum(['regression'])).default(['regression']) }).prefault({}),
  release: z.object({ suggest_after: z.number().int().positive().default(5) }).prefault({}),
  environments: z
    .object({
      preview_port_base: z.number().int().default(8100),
      staging_port: z.number().int().default(8080),
      production_port: z.number().int().default(8000),
    })
    .prefault({}),
  /**
   * Where staging and production run: an SSH host with Docker that hosts the project's self-hosted
   * GitHub Actions runner (label "ksf"). Previews always run on the machine running the factory.
   */
  deploy: z
    .object({
      host: z.string().min(1).optional().describe('SSH host of the deploy server, e.g. a tailnet name or user@1.2.3.4'),
      public_host: z.string().min(1).optional().describe('Hostname users open (default: host without user@)'),
    })
    .prefault({}),
  pricing: z.record(z.string(), PriceSchema).default({}),
});

export type KsfConfig = z.infer<typeof KsfConfigSchema>;

export class ConfigError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    super(`Invalid ksf.yml:\n- ${issues.join('\n- ')}`);
    this.name = 'ConfigError';
    this.issues = issues;
  }
}

/** Parse and validate ksf.yml text. Throws ConfigError with every problem listed, path-prefixed. */
export function parseConfig(text: string): KsfConfig {
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (e) {
    throw new ConfigError([`YAML syntax: ${(e as Error).message}`]);
  }
  const res = KsfConfigSchema.safeParse(raw);
  if (!res.success) {
    throw new ConfigError(res.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`));
  }
  return res.data;
}

/** Pricing for a model id: project override first, then built-in defaults; undefined when unknown. */
export function priceFor(config: Pick<KsfConfig, 'pricing'> | undefined, model: string): Price | undefined {
  return config?.pricing[model] ?? DEFAULT_PRICING[model];
}
