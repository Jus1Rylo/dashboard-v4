# Fieldnotes — Repository-Backed Multi-Agent Build & Review Workbench

A local, zero-dependency build coordination and human-review workbench for software, UI/UX, and 2D game repositories. **The Git repository owns all state.** AI coding agents (Claude Code, Codex, Antigravity) and human developers read and update the same tracked JSON records (`dashboard/roadmap.json` and `dashboard/progress.json`) enforced by SHA-256 optimistic concurrency and session-gated human sign-off.

No `node_modules`, database, cloud account, `localStorage` state, or build step is required.

## Quickstart

Requires **Node.js 20 or newer**.

```bash
git clone https://github.com/Jus1Rylo/dashboard-v4.git
cd dashboard-v4
npm start
```

Open **http://127.0.0.1:4173/dashboard/** in your browser.

At startup, the terminal prints a session-only **`HUMAN REVIEW KEY`**. Keep that terminal running—the browser prompts for the key only when you approve an agent's completed task, request changes, import a backup, or reset statuses.

Run the automated test suite (`node:test`, zero dependencies):

```bash
npm test
```

## Why Fieldnotes Exists

When multiple AI coding agents work inside a repository, plain Markdown checklists break down: concurrent runs overwrite each other silently, and agents mark tasks "done" before a human has verified the UI or playtested the build.

Fieldnotes solves this with four repository-native primitives:

1. **Optimistic SHA-256 Concurrency (`HTTP 409 Conflict`):** Every browser or CLI write must supply the current integer `revision` and full-file `SHA-256` digest of `dashboard/progress.json`, guarded by a lock file and atomic temp-file rename. Stale writes are rejected rather than silently merged.
2. **Evidence-Gated `Done` Status:** A task cannot be marked `done` unless all stable acceptance checks are `true`, `summary` and `filesChanged` are recorded, `commitRef` is set, and at least one verification test passed with zero failures.
3. **Human-in-the-Loop Sign-Off (`humanReview`):** Agents cannot touch `humanReview` via the CLI or `/api/task`. Only a human holding the ephemeral terminal review key can stamp `approved` or `changes_requested` via `/api/review`—and any later code/evidence edit automatically resets `humanReview` back to `pending`.
4. **Trailer-Based Git Commit Resolution:** Agents record `"commitRef": "task:<step-id>"` before committing with trailer `Task-ID: <step-id>`. The workbench resolves the live commit hash, diff stats, patch preview, and GitHub link directly from Git history.

## Workbench Layout

- **Repository Command Ledger:** Displays the live project title, `rev · sha256` concurrency token (click to copy snapshot info), Server-Sent Events sync status, `Focus next` jump action, and JSON snapshot export/import.
- **Operational Triage Strip:** Immediately surfaces tasks **Awaiting Human Sign-Off**, **Active / In-Progress Work** (plus the next unblocked step), and overall check verification progress above the fold—no decorative hero banners.
- **Bilateral Spec-vs-Proof Task Sheets:** Each task opens into a paired **Galley Specification** column (status controls, acceptance checklist with stable IDs, dependency chips) beside its **Proof & Sign-Off Slip** (agent implementation summary, changed files, test pass/fail badges, Git commit diff inspector, human review stamp controls, working notes, and live context-aware agent prompt generator).

## Agent CLI Workflow

1. **Read current concurrency token:**

```bash
npm run agent:snapshot
```

2. **Prepare a truthful evidence patch (`patch.json`):**

```json
{
  "status": "done",
  "checks": {
    "arch-audit-01": true,
    "arch-audit-02": true,
    "arch-audit-03": true,
    "arch-audit-04": true
  },
  "summary": "Audited baseline modules, routes, and rollback procedure.",
  "filesChanged": ["ARCHITECTURE.md", "dashboard/progress.json"],
  "commitRef": "task:arch-audit",
  "tests": [
    { "name": "npm test", "result": "passed", "details": "10/10 node:test checks green" }
  ],
  "issues": []
}
```

3. **Apply atomically with revision and SHA-256 hash:**

```bash
node scripts/agent-update.mjs --task arch-audit --patch-file patch.json --revision <rev> --hash <sha256>
```

4. **Commit code and `dashboard/progress.json` together:**

```bash
git add ARCHITECTURE.md dashboard/progress.json
git commit -m "Document baseline architecture audit" -m "Task-ID: arch-audit"
```

## HTTP API (Loopback `127.0.0.1` Only)

| Route | Method | Purpose |
| :--- | :--- | :--- |
| `/api/state` | `GET` | Current roadmap, progress, `revision`, and `SHA-256` tokens |
| `/api/events` | `GET` | Server-Sent Events stream on `roadmap.json` / `progress.json` changes |
| `/api/context?taskId=...` | `GET` | Live `ARCHITECTURE.md`, `DESIGN.md`, `AGENTS.md`, task & dependency context |
| `/api/commit?taskId=...` | `GET` | Resolve recorded `Task-ID` commit, diff stats, and patch preview from Git |
| `/api/task` | `PATCH` | Update task status, checks, or notes (`humanReview` forbidden) |
| `/api/review` | `POST` | Human-only approval or change request (`X-Human-Review-Key` required) |
| `/api/import` | `POST` | Human-only validated backup import preserving local audit trail |
| `/api/reset` | `POST` | Human-only status/checklist reset preserving historical audit trail |

## Safety & Scope Boundaries

- **Local trusted workbench:** The HTTP server binds exclusively to `127.0.0.1`. Do not expose the write API directly to untrusted public networks.
- **Operational review gate:** The session review key prevents accidental or automated agent self-approval via the CLI/API; treat it alongside Git diff review as operational workflow enforcement rather than an OS-level sandbox against unrestricted local processes.

## License

Licensed under the [MIT License](./LICENSE).
