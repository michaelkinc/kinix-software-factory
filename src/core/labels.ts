/**
 * The fixed label taxonomy. Labels are metadata, never state (state lives on the board).
 * Only ksf-mcp writes labels; this module validates every change.
 */
export type LabelGroup = 'type' | 'area' | 'size' | 'priority' | 'source' | 'risk';

export const FIXED_VALUES: Record<Exclude<LabelGroup, 'area'>, readonly string[]> = {
  type: ['feature', 'bug', 'technical'],
  size: ['S', 'M', 'L'],
  priority: ['P0', 'P1', 'P2'],
  source: ['human', 'architect', 'qa', 'staging'],
  risk: ['low', 'medium', 'high'],
};

/** Groups where at most one value may be present at a time. */
const EXCLUSIVE: readonly LabelGroup[] = ['type', 'size', 'priority', 'source', 'risk'];
/** Groups every ticket needs before it may enter Todo. */
const REQUIRED_FOR_TODO: readonly LabelGroup[] = ['type', 'area', 'size', 'priority', 'source'];

export const FLAG_LABELS = ['release-blocker', 'ksf:stop'] as const;
const RELEASED = /^released:v\d+\.\d+\.\d+$/;

export interface ParsedLabel {
  name: string;
  group?: LabelGroup;
  value?: string;
}

export class LabelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LabelError';
  }
}

/** Parse and validate a single label name against the taxonomy (areas come from ksf.yml). */
export function parseLabel(name: string, areas: readonly string[]): ParsedLabel {
  if ((FLAG_LABELS as readonly string[]).includes(name) || RELEASED.test(name)) return { name };
  const m = /^([a-z]+):(.+)$/.exec(name);
  if (!m) throw new LabelError(`Unknown label "${name}". KSF only accepts its own taxonomy.`);
  const group = m[1] as LabelGroup;
  const value = m[2]!;
  if (group === 'area') {
    if (!areas.includes(value)) throw new LabelError(`Unknown area "${value}". Known areas (ksf.yml): ${areas.join(', ')}.`);
    return { name, group, value };
  }
  const allowed = FIXED_VALUES[group as Exclude<LabelGroup, 'area'>];
  if (!allowed) throw new LabelError(`Unknown label group "${group}:".`);
  if (!allowed.includes(value)) throw new LabelError(`"${value}" is not a valid ${group}. Allowed: ${allowed.join(', ')}.`);
  return { name, group, value };
}

/** Every label KSF creates in a fresh repo. */
export function taxonomy(areas: readonly string[]): string[] {
  return [
    ...Object.entries(FIXED_VALUES).flatMap(([g, vs]) => vs.map((v) => `${g}:${v}`)),
    ...areas.map((a) => `area:${a}`),
    ...FLAG_LABELS,
  ];
}

/**
 * Apply additions/removals to a label set. Exclusive groups are replaced, not stacked.
 * `risk:*` may only be written by the risk scorer (`allowRisk`).
 */
export function applyLabelChange(
  current: readonly string[],
  change: { add?: readonly string[]; remove?: readonly string[] },
  opts: { areas: readonly string[]; allowRisk?: boolean },
): string[] {
  const next = new Set(current);
  for (const name of change.remove ?? []) next.delete(name);
  for (const name of change.add ?? []) {
    const parsed = parseLabel(name, opts.areas);
    if (parsed.group === 'risk' && !opts.allowRisk) throw new LabelError('risk:* is set only by the risk scorer, never by an agent.');
    if (parsed.name === 'ksf:stop') throw new LabelError('ksf:stop is a human-only kill switch.');
    if (parsed.group && EXCLUSIVE.includes(parsed.group)) {
      for (const existing of [...next]) if (existing.startsWith(`${parsed.group}:`)) next.delete(existing);
    }
    next.add(parsed.name);
  }
  if (next.has('release-blocker')) {
    for (const existing of [...next]) if (existing.startsWith('priority:')) next.delete(existing);
    next.add('priority:P0');
  }
  return [...next].sort();
}

/** Problems that keep a ticket out of Todo; empty array = ready. */
export function todoReadiness(labels: readonly string[], areas: readonly string[]): string[] {
  const problems: string[] = [];
  const parsed = labels.map((l) => {
    try {
      return parseLabel(l, areas);
    } catch (e) {
      problems.push((e as Error).message);
      return { name: l } as ParsedLabel;
    }
  });
  for (const g of REQUIRED_FOR_TODO) {
    const n = parsed.filter((p) => p.group === g).length;
    if (n === 0) problems.push(`missing ${g}:* label`);
    if (n > 1 && EXCLUSIVE.includes(g)) problems.push(`more than one ${g}:* label`);
  }
  return problems;
}

export function labelValue(labels: readonly string[], group: LabelGroup): string | undefined {
  return labels.find((l) => l.startsWith(`${group}:`))?.slice(group.length + 1);
}
