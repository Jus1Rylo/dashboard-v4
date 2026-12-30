# Mandatory instructions for Claude Code, Codex, Antigravity, and repository-aware AI coding agents

These instructions apply to every implementation task managed through this repository's Fieldnotes workbench. A task is incomplete until its repository-backed progress record is updated accurately.

## Before changing code
1. Read `AGENTS.md`, `ARCHITECTURE.md`, `DESIGN.md`, `dashboard/roadmap.json`, and `dashboard/progress.json`.
2. Identify exactly one assigned stable `step.id`. Read its acceptance checks and `dependencies`. Do not alter approved architectural decisions without human consent.
3. Inspect relevant source files, actual existing behavior, and prior task notes. Preserve working features.
4. Acquire the latest optimistic-concurrency token: `node scripts/agent-update.mjs --snapshot` (returns `revision`, `hash`, and `taskIds`).

## Completing a task
1. Implement only the assigned task and necessary dependencies. Run actual checks or tests; never invent test passes, file paths, links, metrics, or commits.
2. Write a small JSON patch file with applicable fields: `status`, `checks` (object keyed by stable acceptance IDs), `notes`, `summary`, `filesChanged` (repository-relative paths), `tests` (array of `{name, result, details}` where `result` is `passed | failed | not_run`), `issues` (string array), and `commitRef`.
3. If marking `done`, every acceptance check must be `true`, `summary` and `filesChanged` must be non-empty, `commitRef` must be present, and at least one test must have `passed` with zero `failed` tests. If work is incomplete or blocked, set `status: "progress"` and record blockers truthfully in `issues`.
4. **Never set or overwrite `humanReview`**. Both `scripts/agent-update.mjs` and `/api/task` reject `humanReview`. Any substantive implementation edit reverts a prior approval back to `pending` while preserving the audit history.
5. Update `dashboard/progress.json` exclusively through the concurrency-safe CLI:
   `node scripts/agent-update.mjs --task <step.id> --patch-file /path/to/patch.json --revision <rev> --hash <sha256>`
   If a `CONFLICT` occurs, run `--snapshot` again, reconcile changes cleanly, and retry with the new token. Never manually overwrite `progress.json`.
6. Include **both implementation changes and `dashboard/progress.json` in the same Git commit** with the commit trailer `Task-ID: <step.id>`, having recorded `commitRef: "task:<step.id>"` beforehand.
7. Report changed files, tests executed, known limitations, and the `Task-ID`. Wait for human code review or playtest approval.
