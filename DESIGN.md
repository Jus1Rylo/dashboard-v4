# Fieldnotes — Design System & Visual Tokens

## Visual Identity
- **Concept:** Proofreader's Galley Workbench — an operational surface built for inspecting multi-agent code & 2D game milestones, acceptance checklists, Git commit evidence, and human sign-off gates without decorative marketing banners.
- **Mode:** Operate — task orientation, state clarity, tabular scanability, and bilateral comparison lead.

## Color Palette & Roles
- **Press Charcoal Phase Rail:**
  - `--rail-bg`: `#15181e` (fixed `268px` navigation rail)
  - `--rail-surface`: `#20252e` (active phase pill & rail note card)
  - `--rail-border`: `#2e3542` (structural rail dividers)
  - `--rail-ink`: `#f3f5f8` / `--rail-muted`: `#aeb6c4` (WCAG AA `>= 7.9:1` on rail)
- **Mineral Press-Stone Workspace:**
  - `--bg-canvas`: `#eceff3` (page ground)
  - `--bg-sheet`: `#ffffff` (primary galley cards, command ledger, dialogs)
  - `--bg-proof`: `#f4f6f9` (paired right-hand agent proof column & code boxes)
  - `--bg-subtle`: `#e2e6ee` (segmented controls, filter tracks, step badges)
  - `--border`: `#cfd5e0` / `--border-strong`: `#adb6c6` (hairline rules; single elevation mechanism on cards)
- **Ink & Semantic Accents:**
  - `--ink`: `#15181e` (`17.4:1`), `--ink-secondary`: `#3f4652` (`9.4:1`), `--ink-muted`: `#58606e` (`6.3:1`, meeting `>= 4.5:1` including placeholders)
  - `--accent` (Rubrication Vermilion): `#b83321` (`5.94:1` with `#ffffff` button text) reserved for primary actions (`Focus next`, `Copy prompt`), `:focus-visible` outlines, conflict banners, and `Awaiting sign-off` / `Changes requested` review badges.
  - `--positive` (Archival Forest): `#1c6640` (`6.92:1` with `#ffffff`) reserved for verified checks, passed tests, `Done` / `Approved` stamps, and live repo sync status.
  - `--warning-ink` / `--warning-soft`: `#78490b` on `#fdf2de` (`6.8:1`) for `In Progress` tasks.

## Typography & Numeric Rhythm
- **UI Sans (`--font-sans`):** System workhorse UI sans stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`) on a fixed `rem` scale (`0.75rem`, `0.8125rem`, `0.875rem`, `0.9375rem`, `1.0625rem`, `1.375rem`) — no fluid `clamp()` headings.
- **Technical Monospace (`--font-mono`):** Used strictly for code, file paths, CLI commands, stable check IDs (`arch-audit-01`), Git commit refs, and `rev · sha256` tokens.
- **Tabular Numerals:** `font-variant-numeric: tabular-nums` enforced across all counters, check ratios, percentages, timestamps, and phase indices.

## Layout & Component Discipline
- **First Viewport:** Sticky `56px` repository command ledger (`rev · sha256`, sync pill, backup controls, `Focus next`) -> 3-column operational triage strip (`Awaiting sign-off`, `Active & next runnable`, `Verification ledger`) -> search (`/` shortcut) + status/review filter tabs -> bilateral Spec-vs-Proof task sheets.
- **Bilateral Galley Sheet:** Expanded tasks pair the left-hand **Galley Specification** (brief, status toggle, checklist with check IDs, upstream dependencies) beside the right-hand **Agent Proof & Human Sign-Off** slip (changed files, verification pills, Git commit diff modal trigger, review approval stamps, autosaving notes, and live context-aware prompt generator).
- **Accessibility & Motion:** Native `<dialog>` modals, `>= 44x44px` mobile touch targets below `680px`, single-column collapse below `980px`, `150-200ms` state transitions, and full `prefers-reduced-motion: reduce` support.
