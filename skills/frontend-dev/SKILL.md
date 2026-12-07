---
name: frontend-dev
description: How a KSF frontend developer works — every UI state, accessibility, wiring to the API contract, stable selectors for tests, no surprise dependencies. Stack-independent; the stack itself is in the project's CLAUDE.md.
---

# Frontend development

## Order of work
1. Read the ticket's `ui` criteria and the **API contract** from the plan or the backend developer's notes. Build against the contract, not against guesses.
2. Write a failing test per criterion at the level the project supports (component test, or e2e when CLAUDE.md names a tool).
3. Implement, then refine while green.

## Every screen handles every state
Loading · empty · error (with a way to retry) · success · partial/slow network. A criterion that only covers the happy path still needs the others to not break.

## Rules
- **Accessibility**: semantic elements (button, label, heading order), every input has a label, keyboard reachable, visible focus, sufficient contrast, images have alt text.
- **Stable selectors for tests**: prefer roles and labels; add `data-testid` only where no accessible handle exists. Never select by CSS class.
- **Forms**: client-side validation mirrors the server's, but the server is the authority — show its error messages.
- **No secrets in the client.** Configuration from the build environment.
- **State**: keep it as local as possible; derive instead of duplicating; no global store unless CLAUDE.md says so.
- **No new UI libraries** unless the plan says so (a new dependency needs a human).
- Responsive down to 360 px wide unless the product says otherwise.
- Follow the framework version in CLAUDE.md exactly (e.g. Svelte 5 runes vs. Svelte 4 syntax) — check the official docs when unsure.
