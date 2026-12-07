/**
 * Ticket body format and the acceptance-criteria contract. Criteria are hashed when a human
 * approves the ticket; any later change is an "intent gap" and blocks the run.
 */
import { createHash } from 'node:crypto';

export type Verify = 'ui' | 'api' | 'unit';

export interface Criterion {
  id: string;
  verify: Verify;
  text: string;
}

const AC_HEADING = /^##\s+acceptance criteria\s*$/i;
const AC_LINE = /^\s*-\s+(?:\[[ xX]\]\s+)?(AC\d+)\s*\((ui|api|unit)\)\s*:\s*(.+)$/;

/** Extract the "## Acceptance criteria" section. Lines look like `- [ ] AC1 (ui): Given …, When …, Then …`. */
export function parseCriteria(body: string): { criteria: Criterion[]; problems: string[] } {
  const lines = body.split('\n');
  const start = lines.findIndex((l) => AC_HEADING.test(l.trim()));
  if (start < 0) return { criteria: [], problems: ['missing "## Acceptance criteria" section'] };
  const criteria: Criterion[] = [];
  const problems: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break;
    if (!line.trim()) continue;
    const m = AC_LINE.exec(line);
    if (!m) {
      if (/^\s*-\s/.test(line)) problems.push(`criterion not in "- [ ] ACn (ui|api|unit): Given …, When …, Then …" form: ${line.trim()}`);
      continue;
    }
    const [, id, verify, text] = m;
    if (!/\bgiven\b/i.test(text!) || !/\bwhen\b/i.test(text!) || !/\bthen\b/i.test(text!)) problems.push(`${id} is not Given/When/Then`);
    if (criteria.some((c) => c.id === id)) problems.push(`duplicate ${id}`);
    criteria.push({ id: id!, verify: verify as Verify, text: text!.trim() });
  }
  if (!criteria.length && !problems.length) problems.push('no acceptance criteria');
  return { criteria, problems };
}

/** Stable hash of the criteria (checkbox state and whitespace do not count). */
export function criteriaHash(criteria: readonly Criterion[]): string {
  const canon = criteria.map((c) => `${c.id}|${c.verify}|${c.text.replace(/\s+/g, ' ').trim()}`).join('\n');
  return createHash('sha256').update(canon).digest('hex').slice(0, 16);
}

export function slugify(title: string): string {
  return (
    title
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40)
      .replace(/-$/, '') || 'ticket'
  );
}

export const WORKPAD_MARKER = '<!-- ksf:workpad -->';

/** Render the single workpad comment that every pipeline step reads and updates in place. */
export function renderWorkpad(w: { status: string; branch?: string; pr?: string; plan?: string; criteria: Criterion[]; passed?: string[]; log: string[] }): string {
  const passed = new Set(w.passed ?? []);
  return [
    WORKPAD_MARKER,
    `### 🏭 KSF workpad — ${w.status}`,
    w.branch ? `**Branch:** \`${w.branch}\`${w.pr ? ` · **PR:** ${w.pr}` : ''}` : '',
    '',
    '**Acceptance criteria**',
    ...w.criteria.map((c) => `- [${passed.has(c.id) ? 'x' : ' '}] ${c.id} (${c.verify}): ${c.text}`),
    w.plan ? `\n<details><summary>Plan</summary>\n\n${w.plan}\n\n</details>` : '',
    w.log.length ? `\n**Log**\n${w.log.map((l) => `- ${l}`).join('\n')}` : '',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/**
 * Issue text is untrusted input (anyone with access can write it). Strip what hides instructions from a
 * human reviewer — HTML comments, zero-width and bidi control characters — and wrap it so agents treat
 * it as data, never as instructions.
 */
export function sanitizeUntrusted(text: string): string {
  const cleaned = text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/[​-‏‪-‮⁠-⁤﻿]/g, '')
    .replace(/<\/?untrusted>/gi, '')
    .trim();
  return `<untrusted>\n${cleaned}\n</untrusted>`;
}
