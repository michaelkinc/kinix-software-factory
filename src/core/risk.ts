/**
 * Deterministic, explainable risk score for a PR. The model may only raise the result
 * (`combineWithModel`), never lower it. Hard vetoes always mean `high`.
 */
import picomatch from 'picomatch';

export type RiskLevel = 'low' | 'medium' | 'high';
const ORDER: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2 };

export interface ChangedFile {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
}

export interface RiskInput {
  files: readonly ChangedFile[];
  /** Newly added third-party dependencies (detected from manifest diffs). */
  newDependencies?: readonly string[];
  /** Validated security findings from review. */
  securityFindings?: readonly { severity: 'low' | 'medium' | 'high' | 'critical'; title: string }[];
}

export interface RiskPolicy {
  sensitive_paths: readonly string[];
  max_diff_lines_low: number;
}

export interface RiskResult {
  level: RiskLevel;
  reasons: string[];
  /** Reasons that force `high` no matter what (shown separately on the decision card). */
  vetoes: string[];
  diffLines: number;
}

const TEST_FILE = picomatch(['**/*.test.*', '**/*.spec.*', '**/test/**', '**/tests/**', '**/__tests__/**', '**/*Test.java', '**/*Tests.java', '**/*_test.go', '**/*_test.py', '**/test_*.py'], { dot: true });

export function isTestFile(path: string): boolean {
  return TEST_FILE(path);
}

export function scoreRisk(input: RiskInput, policy: RiskPolicy): RiskResult {
  const vetoes: string[] = [];
  const reasons: string[] = [];
  const sensitive = picomatch([...policy.sensitive_paths], { dot: true });

  const touchedSensitive = input.files.filter((f) => sensitive(f.path)).map((f) => f.path);
  if (touchedSensitive.length) vetoes.push(`touches sensitive paths: ${touchedSensitive.slice(0, 5).join(', ')}${touchedSensitive.length > 5 ? ', …' : ''}`);

  const deletedTests = input.files.filter((f) => f.status === 'deleted' && isTestFile(f.path)).map((f) => f.path);
  if (deletedTests.length) vetoes.push(`deletes tests: ${deletedTests.join(', ')}`);

  if (input.newDependencies?.length) vetoes.push(`adds dependencies: ${input.newDependencies.join(', ')}`);

  const serious = (input.securityFindings ?? []).filter((f) => f.severity !== 'low');
  if (serious.length) vetoes.push(`security findings ≥ medium: ${serious.map((f) => f.title).join('; ')}`);

  const diffLines = input.files.reduce((n, f) => n + f.additions + f.deletions, 0);
  let level: RiskLevel = 'low';
  if (diffLines > policy.max_diff_lines_low * 3) {
    level = 'high';
    reasons.push(`very large diff (${diffLines} lines > ${policy.max_diff_lines_low * 3})`);
  } else if (diffLines > policy.max_diff_lines_low) {
    level = 'medium';
    reasons.push(`large diff (${diffLines} lines > ${policy.max_diff_lines_low})`);
  }

  const lowSecurity = (input.securityFindings ?? []).filter((f) => f.severity === 'low');
  if (lowSecurity.length && level === 'low') {
    level = 'medium';
    reasons.push(`low-severity security findings: ${lowSecurity.length}`);
  }

  if (vetoes.length) level = 'high';
  if (level === 'low') reasons.push(`small change (${diffLines} lines), no sensitive paths, no new dependencies`);
  return { level, reasons: [...vetoes, ...reasons], vetoes, diffLines };
}

/** The reviewer model may flag a PR as riskier than the rules say, never as safer. */
export function combineWithModel(result: RiskResult, modelLevel: RiskLevel | undefined, modelReason?: string): RiskResult {
  if (!modelLevel || ORDER[modelLevel] <= ORDER[result.level]) return result;
  return { ...result, level: modelLevel, reasons: [...result.reasons, `reviewer raised risk to ${modelLevel}: ${modelReason ?? 'no reason given'}`] };
}

/** Whether policy allows the merge gate to merge without a human. */
export function automergeAllowed(level: RiskLevel, policy: 'none' | 'low' | 'low+medium'): boolean {
  if (policy === 'none') return false;
  if (policy === 'low') return level === 'low';
  return level !== 'high';
}
