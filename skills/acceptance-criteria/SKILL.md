---
name: acceptance-criteria
description: Writing and testing KSF acceptance criteria — Given/When/Then with a verification type (ui, api, unit), observable outcomes, one behaviour each. Shared by the architect (writing) and QA (turning them into holdout tests).
---

# Acceptance criteria

Format, exactly (ksf-mcp parses it):
```
- [ ] AC<n> (<ui|api|unit>): Given <state>, When <action>, Then <observable outcome>
```

## Good criteria
- **Observable**: the Then is something a user or an API client can see — a response body, a status code, text on the screen, a persisted change visible through the product. Not "the service calls X".
- **One behaviour per criterion.** Split "and" in the Then.
- **Concrete data**: "Given a poll with options Pizza and Sushi" beats "Given a poll".
- **Cover the edges that matter**: invalid input, empty state, permission denied, the duplicate action — each as its own criterion when the ticket owns it.
- **Verification type**: `api` — checked over HTTP against the running app; `ui` — checked in a browser; `unit` — only for pure logic with no observable surface. Prefer `api`/`ui`.

## Bad → good
- "Voting works" → `AC1 (api): Given a poll with options Pizza and Sushi, When a user POSTs a vote for Pizza, Then GET /polls/{id} shows Pizza with 1 vote`
- "Handles errors" → `AC3 (api): Given a closed poll, When a user votes, Then the response is 409 with an error message`

## For QA: criteria → holdout tests
- One test (or test case) per criterion, named after it (`AC1 …`).
- Test from the outside: HTTP calls for `api`, browser automation for `ui` when the project has it, the public function for `unit`.
- Arrange the Given through the product's own API, not by writing to the database, unless the criterion is about storage.
- The test must fail before the feature exists and pass after — assert the Then precisely, not "status < 500".
