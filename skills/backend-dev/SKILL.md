---
name: backend-dev
description: How a KSF backend developer works — API contract first, validation at the edge, explicit errors, safe migrations, data integrity, observability. Stack-independent; the stack itself is in the project's CLAUDE.md.
---

# Backend development

## Order of work
1. Read the plan's **API contract** (paths, request/response shapes, status codes). If there is none and the ticket needs one, write it into your summary's `contract` before coding — the frontend builds against it.
2. Write a failing test per acceptance criterion at the API boundary (see `ksf:test-discipline`).
3. Implement the thinnest code that passes, then clean it up while green.

## Rules
- **Validate input at the edge**; reject with 400/422 and a clear message. Never trust client data, including IDs in the path.
- **Explicit errors**: map domain errors to status codes (404 not found, 409 conflict, 403 forbidden). No stack traces in responses. Log the cause server-side.
- **Data integrity**: constraints in the database (NOT NULL, UNIQUE, FK) not only in code. Transactions around multi-step writes.
- **Migrations**: additive and backward compatible (expand → migrate → contract). Never edit an applied migration; add a new one. A migration makes the PR high risk — that is intended.
- **Queries**: parameterized, no string concatenation. Watch N+1 queries in list endpoints.
- **Secrets** come from the environment; never commit them, never log them.
- **Health and version**: `GET /health` and `GET /version` stay working — the deploy pipeline depends on them.
- **Idempotency** for actions a user may repeat (double-clicked vote, retried request).
- Follow the conventions and versions in CLAUDE.md and `.claude/rules/`. When an API of the framework is version-specific and you are not sure, read the official docs.
