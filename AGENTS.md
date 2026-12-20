# Mandatory instructions for Codex, Antigravity and repository-aware AI coding agents

These instructions apply to every implementation task in this repository. A task is incomplete until its repository-backed dashboard record is updated accurately.

## Before changing code
1. Read `AGENTS.md`, `ARCHITECTURE.md`, `DESIGN.md`, `dashboard/roadmap.json` and `dashboard/progress.json`.
2. Identify exactly one assigned stable `step.id`. Read its acceptance checks and `dependencies`. Do not alter approved architectural decisions without the human's consent.
3. Inspect relevant source files, actual existing behaviour and prior task decisions. Preserve working features.
4. Acquire the latest optimistic-concurrency token: `node scripts/agent-update.mjs --snapshot` (returns revision and SHA-256 hash).

## Completing a task
1. Implement only the assigned component and necessary dependencies. Run actual checks; never invent test passes, files, links, results or commits.
2. Write a small JSON patch file with these fields as applicable: `status`, `checks` (object keyed by acceptance-item IDs), `notes`, `summary`, `filesChanged` (repository-relative paths), `tests` (array of `{name,result,details}` with result `passed|failed|not_run`), `issues` (string array), `commitRef`.
3. If marking `done`, all acceptance checks must be true, the summary and changed-file list must be nonempty, the commit marker must be present, and at least one test must actually have passed with no failed tests. If work is incomplete, use `progress` and list blockers truthfully.
4. **Never set or overwrite `humanReview`**. The agent update CLI and normal task API prohibit this field. Any substantive implementation edit reverts a previous approval to `pending`, while preserving the historic review event.
5. Update the repository JSON through the concurrency-safe CLI, not manual overwrite:
   `node scripts/agent-update.mjs --task layout-header --patch-file /path/to/patch.json --revision 0 --hash <hash-from-snapshot>`.
   Replace task ID, revision and hash with current values. If conflict occurs, reread the latest file, reconcile changes, and retry with the new token; never force overwrite a stale version.
6. Include **both implementation changes and `dashboard/progress.json` in the same Git commit**. Add exact commit-message trailer `Task-ID: <step.id>`.
   Record `commitRef: "task:<step.id>"` **before** the commit. The dashboard resolves the commit hash from the trailer after the commit exists; self-referential commit hashes are not required.
7. Report which files changed, tests actually executed, known limitations and the task ID. Never claim human approval or deployment.

## Review authority
- Only the human review UI, using a session-only secret printed in the local server terminal, may set `humanReview` to `approved` or `changes_requested` (with reason). Coding agents must leave it `pending` and must never invoke human-review endpoints on the user's behalf.
- The review/import/reset HTTP APIs require a server-generated human key that is never saved in the repository or browser storage. Agents are forbidden to request or use it. Agents with unrestricted local filesystem control cannot be cryptographically prevented from tampering with a JSON file; this is a mandatory workflow and API permission separation, not a secure identity boundary. Run with trusted agents, use Git history and review diffs.

## Sync & safety
- The on-disk `dashboard/progress.json` is authoritative. No `localStorage` copies, silent reset, or direct file rewrites.
- File writes use same-directory atomic rename, an advisory `.lock`, validation, and optimistic revision+hash checks. Agents must use the CLI so they participate in the lock protocol.
- Preserve all task histories, review notes and human decisions. Never erase them to make a green progress bar.
- Do not expose the local server to public networks, commit secrets, or modify V2/V3 without approval.
