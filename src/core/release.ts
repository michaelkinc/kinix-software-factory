/**
 * Release rules: semantic version from the ticket types since the last release, and release notes.
 * feature → minor, only bug/technical → patch, major only on explicit human instruction.
 */

export interface ReleaseTicket {
  number: number;
  title: string;
  type: 'feature' | 'bug' | 'technical' | undefined;
}

export interface Version {
  major: number;
  minor: number;
  patch: number;
}

export function parseVersion(tag: string | undefined): Version | undefined {
  const m = tag && /^v?(\d+)\.(\d+)\.(\d+)$/.exec(tag.trim());
  return m ? { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) } : undefined;
}

export const formatVersion = (v: Version) => `v${v.major}.${v.minor}.${v.patch}`;

export function nextVersion(lastTag: string | undefined, tickets: readonly ReleaseTicket[], opts: { major?: boolean } = {}): string {
  const last = parseVersion(lastTag);
  if (!last) return opts.major ? 'v1.0.0' : 'v0.1.0'; // first release: MVP = v0.1.0
  if (opts.major) return formatVersion({ major: last.major + 1, minor: 0, patch: 0 });
  if (tickets.some((t) => t.type === 'feature')) return formatVersion({ ...last, minor: last.minor + 1, patch: 0 });
  return formatVersion({ ...last, patch: last.patch + 1 });
}

/** Ticket numbers from squash-merge subjects ("#12 Vote for lunch"), in first-seen order. */
export function ticketsFromSubjects(subjects: readonly string[]): number[] {
  const seen: number[] = [];
  for (const s of subjects) {
    const m = /^#(\d+)\b/.exec(s.trim()) ?? /\(#(\d+)\)\s*$/.exec(s.trim());
    if (m && !seen.includes(Number(m[1]))) seen.push(Number(m[1]));
  }
  return seen;
}

export function releaseNotes(version: string, tickets: readonly ReleaseTicket[]): string {
  const group = (type: ReleaseTicket['type'], title: string) => {
    const list = tickets.filter((t) => t.type === type);
    return list.length ? [`### ${title}`, ...list.map((t) => `- ${t.title} (#${t.number})`), ''] : [];
  };
  const other = tickets.filter((t) => !t.type);
  return [
    `## ${version}`,
    '',
    ...group('feature', 'Features'),
    ...group('bug', 'Fixes'),
    ...group('technical', 'Technical'),
    ...(other.length ? ['### Other', ...other.map((t) => `- ${t.title} (#${t.number})`), ''] : []),
    '_Released by Kinix Software Factory._',
  ].join('\n');
}
