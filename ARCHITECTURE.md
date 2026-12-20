# Portfolio V4 — Architecture decisions

## Approved foundation
- Portfolio V4 is an independent version. Preserve V2/V3 source and assets without modification.
- Public-facing portfolio: semantic HTML5, modular CSS, and vanilla JavaScript ES6+, using static multi-page routes where needed.
- Database and sign-in are not required for the portfolio. Do not introduce React, Next.js, or large animation libraries without a demonstrated need and human approval.
- Preserve any existing optional 3D tour with a usable fallback; no invented case studies or outcomes.
- Build order: Architecture & Setup → Design System → Core Layout → Page Sections → Case Studies → Polish & QA.
- Deployment is subject to explicit human approval; no implicit push/deploy operations.

## Dashboard state architecture
- `dashboard/roadmap.json` defines phases, immutable task IDs, acceptance items (stable IDs), and task dependencies.
- `dashboard/progress.json` is the only authoritative task-status, implementation evidence, review, decision, and history store.
- `server/` is a Node.js standard-library loopback-only server. The dashboard UI reads live JSON through `/api/state` and writes via validated `/api/task` and `/api/review` requests.
- Human and agent writes use revision + SHA-256 hash optimistic concurrency, a shared lock file, and same-directory atomic rename. All repository-aware agents must use `scripts/agent-update.mjs` rather than direct JSON overwrites.
- Changes from external agents are pushed via server-sent events; browser polling provides a fallback. Browser `localStorage` is not used as a state store.
- The server is for **trusted local development only**, not intended for public deployment or multi-user remote access. Do not expose the local write API to the internet.

## Commit association convention
- An agent records `commitRef: "task:<task-id>"` in progress **before** committing.
- The same commit MUST contain the code changes, the `progress.json` update, and a commit-message trailer `Task-ID: <task-id>`.
- The server resolves that trailer through local Git history when the human selects “Inspect commit”. This avoids embedding a commit's own SHA-1/SHA-256 ID in its own contents.
- If a commit is not present or no `.git` directory exists, the UI displays the unresolved reference truthfully.
