# Fieldnotes — Architecture Decisions

## Foundation
- **Repository owns the state:** `dashboard/roadmap.json` and `dashboard/progress.json` are the sole authoritative stores for phases, task definitions, implementation evidence, review status, and immutable audit history. Browser `localStorage` is never used as a state authority.
- **Zero-dependency runtime:** Runs purely on Node.js `>= 20` standard-library modules (`node:http`, `node:fs`, `node:crypto`, `node:child_process`) with a semantic HTML5, modern CSS, and vanilla ES6+ browser workbench. No bundler, database, or external runtime package is required.
- **General-purpose project schema:** Drop `dashboard/`, `server/`, `scripts/`, and the root docs into any web UI/UX, full-stack, or 2D / pixel-art game repository (`Godot 4`, `HTML5 Canvas`, or static web) and customize `dashboard/roadmap.json` for your build phases.

## Concurrency & Security Architecture
- `dashboard/roadmap.json` defines build phases, stable step IDs, stable acceptance-check IDs, deliverables, and upstream step dependencies.
- `dashboard/progress.json` tracks task status (`todo | progress | done`), verified checks, notes, agent implementation evidence (`summary`, `filesChanged`, `tests`, `issues`, `commitRef`), `humanReview` (`pending | approved | changes_requested`), and append-only `history`.
- `server/app.mjs` binds strictly to `127.0.0.1` (loopback only), enforces strict `'self'` Content-Security-Policy headers, and rejects cross-origin modification requests.
- Every write acquires an exclusive lock file (`progress.json.lock`), verifies `expectedRevision` + full-file `SHA-256` `expectedHash` (rejecting stale writes with `HTTP 409 Conflict`), and commits atomically via `fsync` + same-directory `rename`.
- External file updates made by CLI agents stream live to open browser tabs via Server-Sent Events (`/api/events`) with a 2.5-second polling fallback.
- Human review decisions (`/api/review`), backup imports (`/api/import`), and status resets (`/api/reset`) require the ephemeral `X-Human-Review-Key` printed in the local server terminal at startup. Coding agents cannot set or overwrite `humanReview`, and any subsequent code/evidence edit automatically resets `humanReview` back to `pending` while preserving prior review events in `history`.

## Commit Association Convention
- Before committing, an agent records `commitRef: "task:<step.id>"` in `dashboard/progress.json` via `scripts/agent-update.mjs`.
- The Git commit includes both the implementation changes and `dashboard/progress.json`, carrying the commit trailer `Task-ID: <step.id>`.
- `/api/commit?taskId=<step.id>` resolves the real commit hash, diff stats, and GitHub commit link dynamically from local Git history without requiring self-referential hashes.
