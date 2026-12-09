export const meta = {
  name: 'run',
  description: 'KSF pipeline: take Todo tickets through plan check, holdout tests, build, verify, PR, review, risk, preview QA and the merge gate',
  whenToUse: 'Started by the /ksf:run skill. args: { ticket: N } | { next: true } | { all: true, max?: N }',
  phases: [
    { title: 'Claim', detail: 'lock the ticket, create its worktree' },
    { title: 'Plan', detail: 'architect checks the plan; QA writes hidden holdout tests' },
    { title: 'Build', detail: 'developers per area, test-first' },
    { title: 'Verify', detail: 'verify commands + holdout tests, fix loop with escalation' },
    { title: 'Review', detail: 'PR, lens review with validated findings, fix loop' },
    { title: 'Test', detail: 'risk score, preview, QA against every criterion' },
    { title: 'Merge', detail: 'merge gate for the reviewed + tested head SHA' },
  ],
}

// ───────────────────────── helpers ─────────────────────────
// The script itself has no network or MCP access. Every deterministic step is a ksf MCP tool call made by
// the `ksf:ops` agent (Haiku, no judgment). Rules — loop caps, escalation, budget, the gate — live in ksf-mcp.

const MCP = 'mcp__plugin_ksf_ksf__'
const mark = (n) => (n ? `[ksf:ticket=${n}] ` : '')

const OP = {
  type: 'object',
  properties: { ok: { type: 'boolean' }, output: { type: 'string', description: 'the tool text output, verbatim and complete' } },
  required: ['ok', 'output'],
}

class StepError extends Error {}

async function op(n, phase, tool, input) {
  const r = await agent(
    `${mark(n)}Call the tool ${MCP}${tool} exactly once with this input:\n${JSON.stringify(input)}\n` +
      `Return ok=true and the tool's text output verbatim in "output". If the tool returned an error, return ok=false and the error text.`,
    { agentType: 'ksf:ops', model: 'haiku', effort: 'low', schema: OP, label: `${tool}${n ? ` #${n}` : ''}`, phase },
  )
  if (!r) throw new StepError(`${tool}: the ops agent did not return`)
  if (!r.ok) throw new StepError(`${tool}: ${r.output}`)
  try {
    return JSON.parse(r.output)
  } catch {
    return { raw: r.output }
  }
}

function signatureOf(text) {
  // a stable fingerprint of a failure: the first failing lines with numbers/timings stripped
  const lines = String(text || '')
    .split('\n')
    .filter((l) => /(fail|error|✗|✖|assert|expected|panic|exception)/i.test(l))
    .slice(0, 6)
    .map((l) => l.replace(/\d+(\.\d+)?\s*m?s\b/g, '').replace(/0x[0-9a-f]+/gi, '').replace(/\s+/g, ' ').trim())
  return lines.join(' | ').slice(0, 400) || String(text || '').trim().slice(0, 200) || 'unknown failure'
}

function failureText(v, h) {
  const parts = []
  for (const r of (v && v.results) || []) if (!r.passed) parts.push(`### verify failed — area ${r.area}: \`${r.command}\` (exit ${r.exitCode})\n${r.output}`)
  if (h && !h.skipped && !h.passed) parts.push(`### hidden acceptance tests failed (you cannot see these tests; this output is all you get)\n${h.output}`)
  return parts.join('\n\n')
}

const DEV_RESULT = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['DONE', 'NEEDS_CONTEXT', 'BLOCKED'] },
    summary: { type: 'string', description: 'what changed and how it was verified' },
    contract: { type: 'string', description: 'API contract or notes the next area needs (empty if none)' },
  },
  required: ['status', 'summary'],
}

const PLAN = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['ok', 'intent_gap'] },
    areas: { type: 'array', items: { type: 'string' }, description: 'areas to build, in build order' },
    plan: { type: 'string', description: 'the plan as markdown (also written to the workpad)' },
    gap: { type: 'string', description: 'for intent_gap: what is wrong with the ticket and what the human must decide' },
  },
  required: ['verdict', 'areas', 'plan'],
}

const HOLDOUT = {
  type: 'object',
  properties: {
    files: { type: 'array', items: { type: 'string' } },
    command: { type: 'string' },
    red: { type: 'boolean', description: 'true if the holdout tests fail before the build, as they must' },
    manual: { type: 'array', items: { type: 'string' }, description: 'criteria that can only be checked on the preview' },
    note: { type: 'string' },
  },
  required: ['files', 'red'],
}

const REVIEW = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'short stable id, e.g. "sql-injection-poll-query"' },
          severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
          lens: { type: 'string' },
          file: { type: 'string' },
          line: { type: 'number' },
          title: { type: 'string' },
          fix: { type: 'string' },
          security: { type: 'boolean' },
        },
        required: ['id', 'severity', 'file', 'title', 'fix'],
      },
    },
    risk_level: { type: 'string', enum: ['low', 'medium', 'high'] },
    risk_reason: { type: 'string' },
    summary: { type: 'string' },
  },
  required: ['findings', 'risk_level', 'summary'],
}

const QA = {
  type: 'object',
  properties: {
    criteria: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, passed: { type: 'boolean' }, evidence: { type: 'string' } },
        required: ['id', 'passed', 'evidence'],
      },
    },
    bugs: {
      type: 'array',
      description: 'problems found OUTSIDE the acceptance criteria — each becomes a Backlog bug ticket',
      items: {
        type: 'object',
        properties: { title: { type: 'string' }, actual: { type: 'string' }, expected: { type: 'string' }, steps: { type: 'string' }, severity: { type: 'string', enum: ['low', 'medium', 'high'] } },
        required: ['title', 'actual', 'expected', 'steps', 'severity'],
      },
    },
    summary: { type: 'string' },
  },
  required: ['criteria', 'bugs', 'summary'],
}

// ───────────────────────── one ticket ─────────────────────────

async function runTicket(n, claimed) {
  phase('Claim')
  const c = claimed || (await op(n, 'Claim', 'ksf_claim', { number: n }))
  const { worktree, root, develop, models, areas: areaConfig } = c
  log(`#${n} claimed → ${c.branch} (size ${c.size}, developer ${c.developer.model}/${c.developer.effort})`)
  const ctx = `Ticket #${n}. Repository root: ${root}. Ticket worktree: ${worktree} (branch ${c.branch}, base ${develop}).`
  const devFor = (area) => `ksf:${String((areaConfig[area] && areaConfig[area].agent) || area).replace(/^ksf:/, '')}`

  // ── plan check ∥ hidden holdout tests (QA sees only the criteria, never the plan) ──
  phase('Plan')
  const [plan, holdout] = await parallel([
    () =>
      agent(
        `${mark(n)}${ctx}\nCheck the plan for this ticket against the CURRENT code before anyone builds it. Read the ticket with ksf_ticket_brief, explore the code in the worktree (read-only).\n` +
          `- If the acceptance criteria are ambiguous, contradictory or impossible with the current code, return verdict "intent_gap" and explain what the human must decide. Do not reinterpret the ticket.\n` +
          `- Otherwise write a concise implementation plan (files, steps, API contract between areas, risks) and save it with ksf_workpad (number ${n}, status "In Progress", plan = your markdown).\n` +
          `Available areas (build order matters — producers before consumers): ${JSON.stringify(Object.keys(areaConfig))}. Return only the areas this ticket needs.`,
        { agentType: 'ksf:architect', model: models.architect.model, effort: models.architect.effort, schema: PLAN, label: `architect #${n}`, phase: 'Plan' },
      ),
    () =>
      agent(
        `${mark(n)}${ctx}\nJob 1 — HIDDEN HOLDOUT TESTS. Read the acceptance criteria with ksf_ticket_brief (ignore any plan). Write automated tests that prove each criterion from the outside (api/unit criteria always; ui criteria when the project has e2e tooling per CLAUDE.md).\n` +
          `Write each test file to ${root}/.ksf/holdout/${n}/<repo-relative path where the test belongs>, with "holdout-${n}" in its file name so it cannot clash with real files, and write ${root}/.ksf/holdout/${n}/holdout.json as {"command": "<shell command run from the worktree root that runs ONLY these tests>"}.\n` +
          `You may install dependencies in the worktree to run tests, but do not modify any file there. Then call ksf_holdout_run (number ${n}): the tests MUST FAIL now because the feature is not built yet. If they pass, they are too weak — tighten them once and re-run.\n` +
          `List criteria that can only be checked by hand on the running app in "manual".`,
        { agentType: 'ksf:qa', model: models.qa.model, effort: models.qa.effort, schema: HOLDOUT, label: `qa holdout #${n}`, phase: 'Plan' },
      ),
  ])
  if (!plan) throw new StepError('the architect did not return a plan')
  if (plan.verdict === 'intent_gap') {
    await op(n, 'Plan', 'ksf_ticket_block', { number: n, reason: `Intent gap found by the architect before the build:\n\n${plan.gap || plan.plan}` })
    return { number: n, outcome: 'blocked', reason: 'intent gap' }
  }
  if (!holdout) log(`#${n}: QA did not return holdout tests — continuing on verify + review + preview QA`)
  else if (!holdout.red) log(`#${n}: warning — holdout tests did not fail before the build (${holdout.note || 'weak tests'})`)
  const areas = plan.areas.filter((a) => areaConfig[a])
  if (!areas.length) areas.push(Object.keys(areaConfig)[0])

  // ── build: areas in order on one branch; each developer sees the previous area's contract ──
  phase('Build')
  const summaries = []
  let contract = ''
  for (const area of areas) {
    const r = await agent(
      `${mark(n)}${ctx}\nYou build the **${area}** part of this ticket (area paths: ${JSON.stringify(areaConfig[area].paths)}). Read the ticket and the architect's plan with ksf_ticket_brief.\n` +
        (contract ? `The previous area left this contract/notes:\n${contract}\n` : '') +
        `Work test-first inside the worktree, run ksf_verify (number ${n}, areas ["${area}"]) until it passes, and commit. Never push.`,
      { agentType: devFor(area), model: c.developer.model, effort: c.developer.effort, schema: DEV_RESULT, label: `${area} #${n}`, phase: 'Build' },
    )
    if (!r) throw new StepError(`the ${area} developer did not return`)
    if (r.status !== 'DONE') {
      await op(n, 'Build', 'ksf_ticket_block', { number: n, reason: `The ${area} developer reported ${r.status}:\n\n${r.summary}` })
      return { number: n, outcome: 'blocked', reason: `${area} developer: ${r.status}` }
    }
    summaries.push(`**${area}:** ${r.summary}`)
    contract = r.contract || contract
  }

  // a fix round by the right developer with the model/effort the loop decision returned
  async function fix(phaseName, round, setting, what, area) {
    const a = area && areaConfig[area] ? area : areas[areas.length - 1]
    const r = await agent(
      `${mark(n)}${ctx}\nFix round ${round} (${phaseName}). Earlier attempts did not resolve this — step back, find the root cause, consider a different approach.\n\n${what}\n\n` +
        `Fix it in the worktree (add tests, never edit existing ones), run ksf_verify (number ${n}) until it passes, and commit. Never push.`,
      { agentType: devFor(a), model: setting.model, effort: setting.effort, schema: DEV_RESULT, label: `fix ${phaseName} r${round} #${n}`, phase: phaseName },
    )
    if (!r || r.status !== 'DONE') {
      const why = r ? `${r.status}: ${r.summary}` : 'the developer did not return'
      await op(n, phaseName, 'ksf_ticket_block', { number: n, reason: `Fix round ${round} (${phaseName}) failed — ${why}` })
      return false
    }
    summaries.push(`**fix ${phaseName} r${round}:** ${r.summary}`)
    return true
  }

  // ── verify loop: area verify commands + hidden holdout tests, escalation decided by ksf-mcp ──
  async function verifyLoop(phaseName) {
    for (;;) {
      const v = await op(n, phaseName, 'ksf_verify', { number: n })
      const h = holdout ? await op(n, phaseName, 'ksf_holdout_run', { number: n }) : { skipped: 'no holdout' }
      if (v.passed && (h.skipped || h.passed)) return true
      const text = failureText(v, h)
      const d = await op(n, phaseName, 'ksf_loop_failed', { number: n, loop: 'verify_fix', signature: signatureOf(text) })
      if (d.action === 'blocked') return false
      const failingArea = ((v.results || []).find((r) => !r.passed) || {}).area
      if (!(await fix(phaseName, d.round, d.setting, text, failingArea))) return false
    }
  }

  phase('Verify')
  if (!(await verifyLoop('Verify'))) return { number: n, outcome: 'blocked', reason: 'verify loop exhausted' }

  // ── PR + review loop (re-review checks the previous findings and the new commits) ──
  let review = null
  async function reviewLoop() {
    let previous = []
    for (;;) {
      const pr = await op(n, 'Review', 'ksf_pr_open', { number: n, summary: summaries.join('\n') })
      const r = await agent(
        `${mark(n)}${ctx}\nReview PR #${pr.pr} (head ${pr.headSha}). Diff: \`git -C ${worktree} diff origin/${develop}...HEAD\`. Ticket: ksf_ticket_brief.\n` +
          (previous.length
            ? `This is a re-review. Previously reported findings (check each is fixed; do not re-report fixed ones, do not invent new nitpicks):\n${previous.map((f) => `- [${f.id}] ${f.severity} ${f.file}: ${f.title}`).join('\n')}\n`
            : '') +
          `Report only validated findings that must change before merge. Set risk_level from what you saw (the deterministic score can only be raised by you).`,
        { agentType: 'ksf:reviewer', model: models.reviewer.model, effort: models.reviewer.effort, schema: REVIEW, label: `review #${n}`, phase: 'Review' },
      )
      if (!r) throw new StepError('the reviewer did not return')
      const blocking = r.findings.filter((f) => f.severity !== 'low')
      const passed = blocking.length === 0
      await op(n, 'Review', 'ksf_verdict', { number: n, kind: 'review', passed, summary: passed ? r.summary : `${blocking.length} finding(s): ${blocking.map((f) => f.id).join(', ')}` })
      review = r
      if (passed) return true
      const d = await op(n, 'Review', 'ksf_loop_failed', { number: n, loop: 'review_fix', signature: blocking.map((f) => f.id).sort().join(',') })
      if (d.action === 'blocked') return false
      const what = `Review findings to fix:\n${blocking.map((f) => `- [${f.id}] (${f.severity}) ${f.file}${f.line ? `:${f.line}` : ''} — ${f.title}\n  Fix: ${f.fix}`).join('\n')}`
      const area = areas.find((a) => blocking.some((f) => (areaConfig[a].paths || []).some((p) => f.file.startsWith(p.replace(/\*.*$/, '')))))
      if (!(await fix('Review', d.round, d.setting, what, area))) return false
      if (!(await verifyLoop('Review'))) return false
      previous = blocking
    }
  }

  phase('Review')
  if (!(await reviewLoop())) return { number: n, outcome: 'blocked', reason: 'review loop exhausted' }

  // ── risk + preview QA loop ──
  phase('Test')
  const scoreRisk = () =>
    op(n, 'Test', 'ksf_risk', {
      number: n,
      model_level: review.risk_level,
      model_reason: review.risk_reason || '',
      security_findings: review.findings.filter((f) => f.security).map((f) => ({ severity: f.severity, title: f.title })),
    })
  let risk = await scoreRisk()
  log(`#${n} risk ${risk.level}${risk.reasons && risk.reasons.length ? `: ${risk.reasons.join('; ')}` : ''}`)

  for (;;) {
    await op(n, 'Test', 'ksf_ticket_move', { number: n, to: 'In Test', reason: 'review passed' })
    const q = await agent(
      `${mark(n)}${ctx}\nJob 2 — PREVIEW TEST. Start the preview with ksf_preview (number ${n}, action "up"). If it reports no compose file, run the app locally from the worktree as CLAUDE.md describes.\n` +
        `Run the hidden holdout tests with ksf_holdout_run (number ${n}). Then check EVERY acceptance criterion against the running app and record evidence (command + response, or a screenshot path under ${root}/.ksf/evidence/${n}/).\n` +
        (holdout && holdout.manual && holdout.manual.length ? `Criteria flagged for manual checking: ${holdout.manual.join('; ')}\n` : '') +
        `Then explore around the criteria for 5–10 minutes (edge cases, errors, empty states). Report problems outside the criteria in "bugs" — they become separate tickets and do not fail this one.`,
      { agentType: 'ksf:qa', model: models.qa.model, effort: models.qa.effort, schema: QA, label: `qa preview #${n}`, phase: 'Test' },
    )
    if (!q) throw new StepError('QA did not return')
    const failed = q.criteria.filter((x) => !x.passed)
    const passed = failed.length === 0 && q.criteria.length > 0
    await op(n, 'Test', 'ksf_verdict', { number: n, kind: 'qa', passed, summary: passed ? q.summary : `failed: ${failed.map((x) => x.id).join(', ')}` })
    await op(n, 'Test', 'ksf_workpad', { number: n, status: 'In Test', passed: q.criteria.filter((x) => x.passed).map((x) => x.id), log: [`QA ${passed ? 'passed' : 'failed'}: ${q.summary.slice(0, 160)}`] })
    for (const b of q.bugs) {
      const t = await op(n, 'Test', 'ksf_ticket_create', {
        title: b.title,
        body: `Found by QA while testing #${n}.\n\n## Actual\n${b.actual}\n\n## Expected\n${b.expected}\n\n## Steps\n${b.steps}\n\n## Acceptance criteria\n- [ ] AC1 (api): Given the steps above, When they are repeated, Then ${b.expected}`,
        labels: ['type:bug', 'source:qa', `priority:${b.severity === 'high' ? 'P1' : 'P2'}`],
      })
      log(`#${n}: QA found a bug outside the criteria → #${t.number} (Backlog)`)
    }
    if (passed) break
    const d = await op(n, 'Test', 'ksf_loop_failed', { number: n, loop: 'qa_fix', signature: failed.map((x) => x.id).sort().join(',') })
    if (d.action === 'blocked') return { number: n, outcome: 'blocked', reason: 'QA loop exhausted' }
    await op(n, 'Test', 'ksf_ticket_move', { number: n, to: 'In Progress', reason: `QA failed: ${failed.map((x) => x.id).join(', ')}` })
    const what = `QA failed these acceptance criteria on the preview:\n${failed.map((x) => `- ${x.id}: ${x.evidence}`).join('\n')}`
    if (!(await fix('Test', d.round, d.setting, what))) return { number: n, outcome: 'blocked', reason: 'QA fix failed' }
    if (!(await verifyLoop('Test'))) return { number: n, outcome: 'blocked', reason: 'verify loop exhausted' }
    if (!(await reviewLoop())) return { number: n, outcome: 'blocked', reason: 'review loop exhausted' }
    risk = await scoreRisk()
  }

  // ── merge gate (CI + review + QA for the same head SHA, risk policy) ──
  phase('Merge')
  const g = await op(n, 'Merge', 'ksf_merge_gate', { number: n })
  await op(n, 'Merge', 'ksf_preview', { number: n, action: 'down' }).catch(() => null)
  if (g.merged) return { number: n, outcome: 'merged', reason: g.reason, sha: g.sha, risk: risk.level }
  if (!/needs a human merge/.test(g.reason)) await op(n, 'Merge', 'ksf_ticket_block', { number: n, reason: `Merge gate refused: ${g.reason}` })
  return { number: n, outcome: /needs a human merge/.test(g.reason) ? 'needs_human_merge' : 'blocked', reason: g.reason, risk: risk.level }
}

async function safeRun(n, claimed) {
  try {
    return await runTicket(n, claimed)
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    log(`#${n}: pipeline error — ${reason}`)
    await op(n, 'Merge', 'ksf_ticket_block', { number: n, reason: `Pipeline error: ${reason}` }).catch(() => null)
    return { number: n, outcome: 'error', reason }
  }
}

// ───────────────────────── entry ─────────────────────────
// {ticket} runs one ticket. {next} runs the next one. {all} keeps up to pipeline.max_parallel tickets in flight:
// picking and claiming is strictly sequential (no two slots ever take the same ticket), the tickets themselves
// run concurrently, each in its own worktree with its own preview port. A free slot is refilled as soon as a
// ticket finishes — which may also unlock tickets that depended on it.

const a = args && typeof args === 'object' ? args : {}
const results = []
if (a.ticket) {
  results.push(await safeRun(Number(a.ticket)))
} else {
  const max = a.all ? Math.max(1, Math.min(Number(a.max) || 10, 50)) : 1
  const active = new Map() // ticket number -> promise of its result
  let started = 0
  let stop = false
  let idleReason = ''
  while (true) {
    let claimedOne = false
    if (!stop && started < max) {
      phase('Claim')
      const running = [...active.keys()]
      const nx = await op(0, 'Claim', 'ksf_next', running.length ? { running } : {})
      if (nx.ticket && !active.has(nx.ticket)) {
        const n = nx.ticket
        started++
        claimedOne = true
        let claimed
        try {
          claimed = await op(n, 'Claim', 'ksf_claim', { number: n })
        } catch (e) {
          // claim failed (e.g. intent gap) — safeRun records and blocks it like any other pipeline error
          claimed = undefined
        }
        const p = (claimed ? safeRun(n, claimed) : safeRun(n)).then((r) => {
          active.delete(n)
          results.push(r)
          if (r.outcome === 'error') stop = true // the same error would likely repeat on the next ticket
          return r
        })
        active.set(n, p)
        if (active.size > 1) log(`running ${active.size} tickets in parallel: ${[...active.keys()].map((x) => `#${x}`).join(', ')}`)
      } else {
        idleReason = nx.reason || 'nothing runnable'
      }
    }
    if (claimedOne) continue // try to fill another slot right away
    if (!active.size) break
    await Promise.race(active.values()) // wait for a slot (or for a dependency to be done)
  }
  if (!results.length) log(`nothing to run: ${idleReason}`)
  else if (idleReason && !stop && started < max) log(`nothing to run: ${idleReason}`)
  if (a.all && started >= max) log(`stopped after ${max} tickets (max); run again for more`)
}
return { results }
