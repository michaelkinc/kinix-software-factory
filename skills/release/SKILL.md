---
name: release
description: Release develop (staging) to master (production) — release gate, release card with the semver version, the human's confirmation, release PR, tag, GitHub Release, production deploy; or roll production back. Use when the human asks for a release ("pusť release", "ship it", "rollback"), or when you suggest one.
argument-hint: "[--dry-run | --rollback | --major]"
---

# /ksf:release

## `--rollback`
Production goes back to the previous release tag. Explain what will happen (which tag is live now, which one comes back), then call `ksf_rollback` — Claude Code asks the human to confirm. Then create a bug ticket (`type:bug`, `release-blocker`, `source:staging`, P0) for what broke, via `ksf_ticket_create`, and offer to approve it.

## Release
1. **Card.** `ksf_release_plan` (`major: true` only if the human explicitly asked for a major version). Show:

   ```
   Release vX.Y.Z  (last: vA.B.C)          staging: develop @ abc1234 — checks <state>
   Features: …   Fixes: …   Technical: …
   Gate: ✅ open  |  ❌ <each problem>
   ```
2. **Gate closed** → explain each problem and what fixes it (a release-blocker to finish, a failing staging deploy to look at, a ticket in test to finish or park). Stop.
3. `--dry-run` → stop after the card.
4. **Confirmation.** Ask: "Release vX.Y.Z to production?" Only after an explicit yes, call `ksf_release_execute` with exactly the version on the card. Claude Code asks the human to confirm the call as well.
5. **After the merge**: production deploys via the project's GitHub Actions on the Mac mini (readback of `/version`, smoke test, automatic rollback). Report the release URL and the merge SHA. Check the deploy run with `gh run list --branch master --limit 1` and report its result when it finishes.
6. **Offer `/ksf:retro`** — every release ends with that offer.

## When to suggest a release (you, unprompted)
A story-map milestone is complete · `release.suggest_after` Done tickets since the last release · a `release-blocker` was fixed. One sentence why, then the card on a yes.
