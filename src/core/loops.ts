/**
 * Fix-loop caps and model/effort escalation. Counters are kept by ksf-mcp (never by a prompt);
 * this module is the pure decision function.
 */
import type { Effort, KsfConfig } from './config.ts';

export type LoopName = 'verify_fix' | 'review_fix' | 'qa_fix';

export interface Attempt {
  /** 1-based round number of the attempt that just failed. */
  round: number;
  /** Normalised failure fingerprint (e.g. failing test ids, finding ids). Equal signatures = no progress. */
  signature: string;
}

export interface Setting {
  model: string;
  effort: Effort;
}

export type LoopDecision =
  | { action: 'retry'; round: number; setting: Setting; escalated: boolean; reason: string }
  | { action: 'blocked'; reason: string; ruling: string };

/**
 * Decide what happens after a failed round.
 * - Past the cap → blocked (with a ruling summary for the human).
 * - Otherwise retry, escalated by the ladder; with stuck detection, the same failure twice in a row
 *   jumps one extra rung.
 */
export function nextAttempt(
  loop: LoopName,
  history: readonly Attempt[],
  base: Setting,
  config: Pick<KsfConfig, 'loops' | 'escalation'>,
): LoopDecision {
  const cap = config.loops[loop].max_rounds;
  const last = history[history.length - 1];
  const failedRounds = last?.round ?? 0;
  if (failedRounds >= cap) {
    const distinct = new Set(history.map((h) => h.signature)).size;
    return {
      action: 'blocked',
      reason: `${loop}: ${failedRounds}/${cap} rounds used`,
      ruling: `Tried ${failedRounds} rounds with ${distinct} distinct failure(s); last failure: ${last?.signature ?? 'n/a'}. Needs a human decision: clarify the ticket, accept a narrower scope, or take over.`,
    };
  }

  const stuck =
    config.escalation.stuck_detection && history.length >= 2 && history[history.length - 1]!.signature === history[history.length - 2]!.signature;
  const ladder = [...config.escalation.ladder].sort((a, b) => a.after_round - b.after_round);
  let rung = ladder.filter((s) => s.after_round <= failedRounds).length; // rungs earned by rounds
  if (stuck) rung += 1;
  rung = Math.min(rung, ladder.length);

  let setting: Setting = { ...base };
  for (const step of ladder.slice(0, rung)) setting = { model: step.model ?? setting.model, effort: step.effort ?? setting.effort };
  const escalated = setting.model !== base.model || setting.effort !== base.effort;
  return {
    action: 'retry',
    round: failedRounds + 1,
    setting,
    escalated,
    reason: stuck ? 'same failure twice in a row → escalated one extra step' : escalated ? 'escalation ladder' : 'first retry at base setting',
  };
}
