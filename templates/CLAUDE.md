# {{Project name}}

{{One paragraph: what the product is and for whom. Details: docs/PRODUCT.md.}}

This repository is run by Kinix Software Factory. The main session is the chief of development (`ksf:chief`); code changes happen through tickets and `/ksf:run`.

## Stack (exact versions)
- Runtime: {{e.g. Node 24.7}}
- Backend: {{framework + version}}
- Frontend: {{framework + version}}
- Database: {{engine + version}}
- Tests: {{unit/integration tool}} · e2e: {{tool or "none"}}

## Layout
```
server/   {{backend}}
web/      {{frontend}}
docs/     product, architecture, ADRs, story map
.ksf/     factory config (ksf.yml) and notes
```

## Commands
| What | Command |
|---|---|
| install | {{…}} |
| dev | {{…}} |
| test | {{…}} |
| lint + typecheck | {{…}} |
| run in a container | `docker compose up --build` (port `${KSF_PORT:-8080}`) |

## Conventions
- {{the few rules from the ADRs every change must follow}}
- `GET /health` and `GET /version` (git SHA + build time) must always work — deploys depend on them.

## Watch out for
- {{version pitfalls the model may not know, each with a link to the official docs}}
