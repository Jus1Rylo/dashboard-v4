# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Indie developers, UI/UX engineers, and 2D / pixel-art game creators working locally alongside repository-aware AI coding agents (such as Claude Code, Codex, and Antigravity) who need a single source of truth for multi-step build progress, verification evidence, and human sign-off.

## Product Purpose

Fieldnotes is a local, zero-dependency, repository-backed build and human-review workbench. It turns multi-phase software, UI/UX, and 2D game roadmaps into structured tasks with stable acceptance criteria, concurrency-safe agent updates, Git commit resolution, and human playtest/code review gates.

## Positioning

Unlike browser-only checklists or cloud trackers, all authoritative state lives directly inside the Git repository (`dashboard/roadmap.json` and `dashboard/progress.json`) enforced by revision + full-file SHA-256 optimistic concurrency (`HTTP 409` on stale writes), atomic file locks, `Task-ID` commit-trailer resolution, and an ephemeral terminal-printed review key so coding agents can submit test evidence without ever being able to approve their own work.

## Operating Context

Runs locally on `127.0.0.1` via Node.js 20+ built-in modules alongside a code editor, terminal, or game engine (e.g., Godot 4 or HTML5 Canvas). Developers switch to the browser workbench between agent runs to check tasks awaiting human review, inspect changed files and test results, verify linked Git commits, or copy a live context-rich task prompt for the next step.

## Capabilities and Constraints

- Zero external `node_modules` or runtime dependencies (Node.js `>= 20` standard library only, vanilla HTML/CSS/JS frontend, strict Content-Security-Policy with `'self'` only—no external Google Fonts or CDN assets).
- Live repository sync via Server-Sent Events (`/api/events`) with 2.5-second polling fallback and explicit conflict resolution (`Refresh repository` vs. `Reload & retry my edit`).
- Separate actor permissions: agents update implementation evidence via `scripts/agent-update.mjs`; human approval (`approved` / `changes_requested`), backup import, and progress reset require the session-only `X-Human-Review-Key`.
- Operational workbench layout: pending human reviews, active agent work, acceptance checklists, and Git commit evidence must surface immediately without decorative marketing hero banners.

## Brand Commitments

- Name: **Fieldnotes** — general-purpose open-source multi-agent & human-review build workbench (decoupled from any single portfolio version).
- Voice: Direct, technical, calm, and honest—controls name exact actions and repository effects (`progress.json`, `SHA-256`, `Task-ID`, human review gate).

## Evidence on Hand

- Working Node.js loopback server (`server/app.mjs`, `server/store.mjs`, `server/validation.mjs`), agent concurrency CLI (`scripts/agent-update.mjs`), automated test suite (`tests/dashboard.test.mjs`), and repository schema (`dashboard/roadmap.json`, `dashboard/progress.json`).
- No external adoption metrics, user counts, or third-party testimonials—never fabricate claims.

## Product Principles

1. **Repository owns the truth:** Browser memory never overrides `roadmap.json` or `progress.json`; every write is atomic and concurrency-checked.
2. **Agents propose, humans approve:** Automated test passes and implementation summaries prepare a task for review, never bypass human inspection or playtesting.
3. **Workbench over brochure:** Open directly into actionable queues, active tasks, evidence, and prompts rather than marketing banners.
4. **Zero-dependency durability:** Run anywhere Node 20+ exists without build steps, bundlers, or external network calls.

## Accessibility & Inclusion

WCAG 2.2 AA contrast (`>= 4.5:1` text, `>= 3:1` UI controls), full keyboard operability, native `<dialog>` focus management, visible `:focus-visible` outlines, `>= 44x44px` mobile touch targets, and `prefers-reduced-motion` compliance.
