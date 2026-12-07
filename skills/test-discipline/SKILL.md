---
name: test-discipline
description: KSF test discipline for every developer — test-first per criterion, never edit existing tests, verify before claiming done, fix root causes, evidence over assertion.
---

# Test discipline

## Red → green → refactor
1. Write one test for one acceptance criterion. Run it. **See it fail for the right reason** (the feature is missing — not a typo or import error).
2. Write the minimum code to pass it. Run it. Green.
3. Clean up with the tests green. Next criterion.

## Rules
- **Add tests; never edit or delete existing ones.** A guard blocks it. An existing test that is now wrong means the ticket changes agreed behaviour — stop and report `NEEDS_CONTEXT` with the test name and why.
- **No skipped, focused or commented-out tests** (`.skip`, `.only`, `xit`, `@Disabled`) in a commit.
- **Test behaviour, not implementation**: through the public API of the unit or the HTTP surface. Mock only what you do not own (external services, time, randomness).
- **Deterministic**: no sleeps, no real network, fixed clocks and seeds. A flaky test is a bug.
- **Verify before you claim**: run `ksf_verify` and read its output. "Should pass" is not evidence. Report DONE only when it passes.
- **Fix root causes.** When something fails, find why before changing code. Three failed fixes in a row → stop and question the approach, not the fourth patch.
- Hidden holdout tests also gate the ticket. You cannot see them; build to the acceptance criteria exactly and they will pass.
