/**
 * Areas map repository paths to the developer agent and the verify command that gates them.
 */
import picomatch from 'picomatch';
import type { KsfConfig } from './config.ts';

/** Areas touched by a set of changed files, in config order. Files outside every area are returned separately. */
export function areasForFiles(files: string[], areas: KsfConfig['areas']): { areas: string[]; unmatched: string[] } {
  const matchers = Object.entries(areas).map(([name, a]) => [name, picomatch(a.paths, { dot: true })] as const);
  const hit = new Set<string>();
  const unmatched: string[] = [];
  for (const f of files) {
    const owners = matchers.filter(([, m]) => m(f)).map(([name]) => name);
    if (!owners.length) unmatched.push(f);
    owners.forEach((o) => hit.add(o));
  }
  return { areas: Object.keys(areas).filter((a) => hit.has(a)), unmatched };
}

/** Last `lines` lines of command output — enough for an agent to act on, small enough for a context. */
export function tail(text: string, lines = 60): string {
  const all = text.trimEnd().split('\n');
  return (all.length > lines ? [`… ${all.length - lines} lines omitted`, ...all.slice(-lines)] : all).join('\n');
}
