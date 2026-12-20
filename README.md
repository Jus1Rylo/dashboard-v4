# FIELDNOTES V2 — Repository-backed Website Build Dashboard

A complete, local, no-dependency build dashboard based on the original FIELDNOTES design. **The repository owns the state.** Codex, Antigravity and other repository-aware agents update the same records that the human browser interface reads. No localStorage, database, third-party service, account or build step is needed.

## Requirements

- Node.js **20 or newer**, with npm (no packages to install).
- A local machine with this folder extracted. Git is recommended to associate real commits with tasks, but the dashboard works before a Git repository exists.

## Start — Windows PowerShell

```powershell
cd path\to\fieldnotes-repo-dashboard
node --version
npm start
```

Open **http://127.0.0.1:4173/dashboard/** in your browser. Keep the PowerShell window open while working. The server prints a **HUMAN REVIEW KEY**; copy it only when the browser asks you to approve work, request changes, import progress or reset statuses. The key is generated at startup and not saved to the repository or browser storage.

On macOS or Linux, use `cd /path/to/fieldnotes-repo-dashboard && npm start`. Stop with `Ctrl+C`.

To run automated validation:

```sh
npm test
```

The app has no `node_modules` or runtime dependencies. `npm install` is not required.

## How it works

- `dashboard/roadmap.json` defines 6 phases, 27 stable-ID steps, 119 stable-ID acceptance checks, scope and dependencies.
- `dashboard/progress.json` is authoritative for implementation state, checks, notes, evidence, commit reference, human review and immutable task history. Initially every task is To Do and pending human review; no work is falsely claimed as complete.
- `dashboard/index.html`, `dashboard/dashboard.css` and `dashboard/dashboard.js` preserve the original FIELDNOTES layout, navigation, filters, focus-next, prompt preview/copy, responsive behaviour and progress indicator.
- `server/app.mjs` exposes the dashboard and a same-origin API bound to `127.0.0.1` only. The browser receives external agent changes through server-sent events and also polls every 2.5 seconds if the stream is unavailable.
- All writes are validated and performed using a lock file, optimistic revision + full-file SHA-256 hash and atomic same-directory `rename`. A stale write gets HTTP `409 Conflict` and is **not applied**. The UI presents an explicit **Refresh repository** or **Reload & retry my edit** choice.
- Only the human review, import and reset API endpoints accept a session-only review key. Agents cannot change `humanReview` through the task API or CLI. **Important:** Agents with unrestricted OS access can still tamper with files; treat the workflow, review key, and Git audit as operational protection, not a cryptographic security sandbox.
- The dashboard can run without an existing Git repository, but commit inspection will show that the reference is unresolved until an actual matching commit exists.

### Using the dashboard

1. Select a build phase in the sidebar (on mobile use the phase selector).
2. Expand a task card and use the status buttons, stable acceptance checklist, and notes field. Notes automatically save through the server.
3. Choose **Copy prompt** or **Preview prompt** to get a live, task-specific agent prompt. Prompts read actual `ARCHITECTURE.md`, `DESIGN.md`, `AGENTS.md`, task dependencies, acceptance criteria, current status, notes and issues from the repo each time.
4. After agents update the implementation, inspect the **Implementation evidence** section: summary, changed files, verification results, issues, and commit marker. Choose **Inspect commit** to resolve a matching local Git commit and, when an origin GitHub remote exists, open it in GitHub.
5. Approve or request changes using the human review dialog and the review key from the server terminal. Approval is separate from `status: done`.
6. **Export backup** downloads the exact progress JSON. **Import** can restore a matching progress document, preserving the existing audit trail. **Reset progress statuses** clears statuses and checks while preserving evidence and audit history; both actions require the human review key.

## Agent workflow — Codex / Antigravity

**Agents MUST read `AGENTS.md` first.** Both agents need access to the same repository working tree, or a Git clone that is regularly synchronised via commit/push/pull. If the agents operate in separate clones, files will not magically update until their Git changes are exchanged.

Check the current concurrency token before implementing:

```sh
npm run agent:snapshot
```

Example output (values are illustrative):

```json
{"revision":0,"hash":"<sha256 from command>","taskIds":["arch-audit","arch-files"]}
```

After completing **and verifying** task `layout-header`, prepare a JSON patch file (e.g. `header-update.json`) with truthful evidence:

```json
{
  "status": "done",
  "checks": {
    "layout-header-01": true,
    "layout-header-02": true,
    "layout-header-03": true,
    "layout-header-04": true,
    "layout-header-05": true
  },
  "summary": "Implemented and verified the responsive header in the existing portfolio.",
  "filesChanged": ["index.html", "css/components.css", "js/navigation.js", "dashboard/progress.json"],
  "commitRef": "task:layout-header",
  "tests": [
    {"name":"Responsive navigation interaction test", "result":"passed", "details":"Only use this when the test was really executed."}
  ],
  "issues": []
}
```

Only include files that **actually** changed and checks actually verified. Run:

```sh
node scripts/agent-update.mjs --task layout-header --patch-file header-update.json --revision <revision-from-snapshot> --hash <hash-from-snapshot>
```

If the command reports a conflict, read the latest snapshot and reconcile; **never force-write progress.json**. The CLI will never accept an agent update with `humanReview`.

Finally, include both the code and `dashboard/progress.json` in **the same commit**, using a trailer:

```sh
git add index.html css/ js/ dashboard/progress.json
git commit -m "Implement responsive portfolio header" -m "Task-ID: layout-header"
```

**Commit-ref rule:** `"commitRef":"task:layout-header"` is saved before the commit; after committing the server resolves it using `git log --grep='Task-ID: layout-header'`. No self-referential Git hash is embedded in the commit. If multiple commits concern the same task, commit inspection chooses the latest matching one. The `history` list retains previous updates and review decisions.

## API reference (local use only)

| Route | Method | Purpose |
|---|---|---|
| `/api/state` | GET | Current roadmap, progress, revision, SHA-256 token |
| `/api/events` | GET | Server-sent events when source files change |
| `/api/context?taskId=...` | GET | Real repo docs + task/dependency context for prompts |
| `/api/commit?taskId=...` | GET | Resolve recorded task commit from local Git history |
| `/api/task` | PATCH | Update task status, checks or notes (no humanReview) |
| `/api/review` | POST | Human-only approval or changes request; key required |
| `/api/import` | POST | Human-only validated backup import; key required |
| `/api/reset` | POST | Human-only status reset preserving audit history; key required |

A modifying request must include `expectedRevision` (integer) and `expectedHash` (full file SHA-256 from `/api/state`). Stale tokens are rejected as HTTP 409. The API never silently merges stale writes. HTTP 403 is returned when a human-only operation lacks the review key. Malformed or invalid documents are rejected rather than silently replaced.

## Project integration

This ZIP is the complete **dashboard application**, not a replacement for your portfolio's existing website files. To manage `portfolio-v4` in its own Git repo, copy the delivered `dashboard/`, `server/`, `scripts/`, `tests/`, `package.json`, `AGENTS.md` and the documentation files into the **portfolio repository root** and run `npm start` there. Merge `AGENTS.md` with any existing agent rules. Leave `portfolio-v2` and `portfolio-v3` intact. The server uses its own current project root as the repository root.

The included `ARCHITECTURE.md` and `DESIGN.md` capture the previously discussed Portfolio V4 decisions. Update them through the same Git workflow when you approve design changes. The task prompts always read the newest versions.

## Limitations / expected boundaries

- **Local trusted tool:** the HTTP write API binds to `127.0.0.1`. Do not publish it publicly or use it for untrusted multi-user remote access.
- **Same repository required:** automatic refresh detects changes to files on the server's local disk. Separate clones require normal Git push/pull before updates appear.
- **Review key:** this lightweight human gate is not strong OS-level protection against agents that can control the machine, read the server process, or edit files directly. Use trusted agents and Git review history.
- **File locking:** cooperating writers must use the supplied CLI/API. Arbitrary noncooperating processes that ignore locks may still race in a narrow interval; the SHA check detects stale changes before the transaction and the mandatory agent workflow prevents this in normal operation.
- **Git commit link:** the dashboard resolves an actual commit after you commit it. An uncommitted task marker is displayed as unresolved; no hashes are fabricated.
- **Static file opening:** opening `dashboard/index.html` via `file://` does not work, intentionally. Run `npm start` so browser changes can reach the repository through validated API calls.
