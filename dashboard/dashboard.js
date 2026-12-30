/* Fieldnotes — Repository-backed operational workbench. Authoritative state lives strictly in dashboard/*.json. */
let PROJECT = {}, PHASES = [], STEPS = [], lookup = {};
let progressDoc = { records: {} }, revision = -1, hash = '', roadmapHash = '';
const VALID_STATUSES = ['todo', 'progress', 'done'];
const LABELS = { todo: 'To Do', progress: 'In Progress', done: 'Done' };
const REVIEW_LABELS = { pending: 'Awaiting sign-off', approved: 'Approved', changes_requested: 'Changes requested' };
const state = { phase: 'architecture', filter: 'all', search: '', open: 'arch-audit' };

let humanReviewKey = null;
let toastTimer, writePending = false, dirtyNotes = new Map(), noteTimer = null, pendingConflict = null, refreshQueued = false, online = true;

const safeText = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const recordFor = id => progressDoc.records[id] || { status: 'todo', checks: {}, notes: '', humanReview: 'pending', summary: '', filesChanged: [], commitRef: '', tests: [], issues: [], history: [] };
const needsReview = rec => (rec.status === 'done' && rec.humanReview !== 'approved') || rec.humanReview === 'changes_requested';

function counts(steps = STEPS) {
  const records = steps.map(s => recordFor(s.id));
  const done = records.filter(r => r.status === 'done').length;
  const progress = records.filter(r => r.status === 'progress').length;
  const review = records.filter(needsReview).length;
  const approved = records.filter(r => r.status === 'done' && r.humanReview === 'approved').length;
  const tasks = steps.reduce((n, s) => n + s.tasks.length, 0);
  const checked = steps.reduce((n, s) => n + s.tasks.filter(t => recordFor(s.id).checks[t.id] === true).length, 0);
  return {
    done,
    progress,
    review,
    approved,
    todo: steps.length - done - progress,
    total: steps.length,
    tasks,
    checked,
    percent: steps.length ? Math.round((done / steps.length) * 100) : 0
  };
}

function icon(name, size = 16) {
  const paths = {
    check: '<path d="m4.5 12.5 4.5 4.5 10.5-10.5"/>',
    copy: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
    external: '<path d="M7 17 17 7M9 7h8v8"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m16.2 16.2 4.3 4.3"/>',
    layers: '<path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Zm-9 9 9 4.5 9-4.5m-18 4.5 9 4.5 9-4.5"/>',
    stamp: '<path d="M9 7a3 3 0 1 1 6 0c0 2-1.5 3-1.5 5h-3C10.5 10 9 9 9 7ZM5 15h14v3H5zm1 5h12"/>',
    git: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M6 8.5v9.5M18 8.5v7M8.5 6h7"/>'
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.layers}</svg>`;
}

function nextRunnableStep() {
  return (
    STEPS.find(s => needsReview(recordFor(s.id))) ||
    STEPS.find(s => recordFor(s.id).status === 'progress') ||
    STEPS.find(s => recordFor(s.id).status === 'todo' && s.dependencies.every(d => recordFor(d).status === 'done')) ||
    STEPS.find(s => recordFor(s.id).status === 'todo')
  );
}

function renderSidebar() {
  const c = counts();
  const projectName = PROJECT.name || 'Repository Workbench';
  document.getElementById('project-name').textContent = projectName;

  document.getElementById('sidebar-content').innerHTML = `
    <div class="rail-brand">
      <span class="rail-mark">${icon('stamp', 17)}</span>
      <div class="rail-brand-copy">
        <strong>Fieldnotes</strong>
        <span>${safeText(projectName)}</span>
      </div>
    </div>
    <div class="rail-heading"><span>Build phases</span><span>${c.done}/${c.total}</span></div>
    <nav class="phase-nav" aria-label="Build phases">
      <button type="button" class="nav-row ${state.phase === 'all' ? 'is-active' : ''}" data-phase="all" ${state.phase === 'all' ? 'aria-current="page"' : ''}>
        <span class="nav-index">${icon('layers', 15)}</span>
        <span class="nav-info"><span class="nav-name">All build tasks</span></span>
        <span class="nav-counter">${c.done}/${c.total}</span>
      </button>
      ${PHASES.map((phase, i) => {
        const part = counts(STEPS.filter(s => s.phase === phase.id));
        const active = state.phase === phase.id;
        return `<button type="button" class="nav-row ${active ? 'is-active' : ''}" data-phase="${phase.id}" ${active ? 'aria-current="page"' : ''}>
          <span class="nav-index">${String(i + 1).padStart(2, '0')}</span>
          <span class="nav-info">
            <span class="nav-name">${safeText(phase.name)}</span>
            <span class="nav-mini-track"><span class="${part.percent === 100 ? 'is-complete' : ''}" data-progress-width="${part.percent}"></span></span>
          </span>
          <span class="nav-counter">${part.done}/${part.total}</span>
        </button>`;
      }).join('')}
    </nav>
    <div class="rail-footer">
      <div class="rail-ledger-note">
        <strong>Human review gate active</strong>
        Agents update <code>progress.json</code> via CLI; sign-off requires your terminal review key.
      </div>
    </div>`;

  document.querySelectorAll('[data-progress-width]').forEach(el => {
    el.style.width = `${el.dataset.progressWidth}%`;
  });

  document.getElementById('mobile-phase').innerHTML =
    `<option value="all" ${state.phase === 'all' ? 'selected' : ''}>All phases (${c.done}/${c.total})</option>` +
    PHASES.map((p, i) => {
      const part = counts(STEPS.filter(s => s.phase === p.id));
      return `<option value="${p.id}" ${state.phase === p.id ? 'selected' : ''}>${String(i + 1).padStart(2, '0')} · ${safeText(p.name)} (${part.done}/${part.total})</option>`;
    }).join('');
}

function renderTriageStrip() {
  const c = counts();
  const reviewQueue = STEPS.filter(s => needsReview(recordFor(s.id)));
  const activeQueue = STEPS.filter(s => recordFor(s.id).status === 'progress');
  const nextStep = nextRunnableStep();
  const focusBtn = document.getElementById('focus-next');
  if (focusBtn) focusBtn.disabled = !nextStep;

  const reviewHtml = reviewQueue.length
    ? `<div class="triage-list">${reviewQueue.slice(0, 2).map(s => {
        const rec = recordFor(s.id);
        return `<button type="button" class="triage-item" data-jump="${s.id}">
          <span class="triage-item-title">${safeText(s.title)}</span>
          <span class="triage-item-meta">${rec.humanReview === 'changes_requested' ? 'Fixes requested' : 'Sign off'}</span>
        </button>`;
      }).join('')}</div>`
    : `<p class="triage-empty">No completed agent submissions waiting on human review.</p>`;

  let activeHtml = '';
  if (activeQueue.length) {
    activeHtml = `<div class="triage-list">${activeQueue.slice(0, 2).map(s => {
      const rec = recordFor(s.id);
      const doneChecks = s.tasks.filter(t => rec.checks[t.id] === true).length;
      return `<button type="button" class="triage-item" data-jump="${s.id}">
        <span class="triage-item-title">${safeText(s.title)}</span>
        <span class="triage-item-meta">${doneChecks}/${s.tasks.length} checks</span>
      </button>`;
    }).join('')}</div>`;
  } else if (nextStep) {
    const idx = String(STEPS.indexOf(nextStep) + 1).padStart(2, '0');
    activeHtml = `<div class="triage-list">
      <button type="button" class="triage-item" data-jump="${nextStep.id}">
        <span class="triage-item-title">Next: ${safeText(nextStep.title)}</span>
        <span class="triage-item-meta">#${idx} ready</span>
      </button>
    </div>`;
  } else {
    activeHtml = `<p class="triage-empty">All roadmap tasks are completed and approved.</p>`;
  }

  document.getElementById('triage-strip').innerHTML = `
    <div class="triage-col">
      <div class="triage-head">
        <h2>Awaiting sign-off</h2>
        <span class="triage-badge ${reviewQueue.length ? 'triage-badge--alert' : ''}">${reviewQueue.length}</span>
      </div>
      ${reviewHtml}
    </div>
    <div class="triage-col">
      <div class="triage-head">
        <h2>Active &amp; next runnable</h2>
        <span class="triage-badge ${activeQueue.length ? 'triage-badge--active' : ''}">${activeQueue.length} active</span>
      </div>
      ${activeHtml}
    </div>
    <div class="triage-col">
      <div class="triage-head">
        <h2>Verification ledger</h2>
        <span class="triage-badge">${c.approved}/${c.total} approved</span>
      </div>
      <div class="ledger-meter">
        <div class="meter-numbers">
          <strong>${c.percent}%</strong>
          <span>${c.checked}/${c.tasks} checks · ${c.done}/${c.total} done</span>
        </div>
        <div class="progress-track" role="progressbar" aria-label="Overall build completion" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${c.percent}">
          <span id="overall-bar" data-progress-width="${c.percent}"></span>
        </div>
      </div>
    </div>`;
  const bar = document.getElementById('overall-bar');
  if (bar) bar.style.width = `${c.percent}%`;
}

function renderPanelHeader() {
  const phase = PHASES.find(p => p.id === state.phase);
  const phaseIndex = phase ? PHASES.indexOf(phase) + 1 : 0;
  const scopedSteps = STEPS.filter(s => state.phase === 'all' || s.phase === state.phase);
  const c = counts(scopedSteps);

  const filterDefs = [
    ['all', 'All', scopedSteps.length],
    ['review', 'Needs Review', c.review],
    ['progress', 'In Progress', c.progress],
    ['todo', 'To Do', c.todo],
    ['done', 'Done', c.done]
  ];

  const panel = document.getElementById('panel-header');
  panel.innerHTML = `
    <div class="panel-heading">
      <div class="panel-heading-copy">
        <div class="panel-title-row">
          <h1>${phase ? safeText(phase.name) : 'All build tasks'}</h1>
          <span class="phase-pill">${phase ? `Phase ${String(phaseIndex).padStart(2, '0')}/${String(PHASES.length).padStart(2, '0')} · ${c.done}/${c.total} done` : `${PHASES.length} phases · ${c.done}/${c.total} done`}</span>
        </div>
        <p class="phase-description">${phase ? safeText(phase.description) : 'Filter tasks, verify acceptance criteria, inspect linked Git commits, and stamp human review.'}</p>
      </div>
    </div>
    <div class="control-bar">
      <label class="search-wrap">
        ${icon('search', 15)}
        <span class="sr-only">Search tasks or check IDs</span>
        <input id="search-input" type="search" placeholder="Search tasks, check IDs, or deliverables…" autocomplete="off" value="${safeText(state.search)}">
        <span class="shortcut-key" aria-hidden="true">/</span>
      </label>
      <div class="filter-tabs" role="group" aria-label="Filter tasks by status">
        ${filterDefs.map(([key, label, count]) => `<button type="button" data-filter="${key}" class="filter-tab ${state.filter === key ? 'is-selected' : ''}" aria-pressed="${state.filter === key}"><span>${label}</span><span class="filter-count">${count}</span></button>`).join('')}
      </div>
    </div>`;
}

function cardMarkup(step) {
  const rec = recordFor(step.id);
  const complete = step.tasks.filter(t => rec.checks[t.id] === true).length;
  const open = state.open === step.id;
  const stepNum = String(STEPS.indexOf(step) + 1).padStart(2, '0');
  const hasEvidence = rec.status === 'done' || rec.summary || rec.filesChanged.length || rec.tests.length || rec.issues.length || rec.commitRef;
  const reviewLabel = REVIEW_LABELS[rec.humanReview] || 'Awaiting sign-off';
  const showReviewPill = rec.status === 'done' || rec.humanReview !== 'pending';
  const cliCmd = `node scripts/agent-update.mjs --task ${step.id} --patch-file patch.json --revision ${revision} --hash ${hash}`;

  return `<article class="step-card ${open ? 'is-open' : ''}" id="step-${step.id}" aria-labelledby="name-${step.id}">
    <button class="card-opener" type="button" data-open="${step.id}" aria-expanded="${open}" aria-controls="details-${step.id}">
      <span class="card-lead">
        <span class="step-number">${stepNum}</span>
        <span class="card-copy">
          <span class="card-title" id="name-${step.id}">${safeText(step.title)}</span>
          <span class="step-summary">${safeText(step.summary)}</span>
        </span>
      </span>
      <span class="card-end">
        <span class="deliverable-tag">${safeText(step.output)}</span>
        ${showReviewPill ? `<span class="review-badge review-${rec.humanReview}">${safeText(reviewLabel)}</span>` : ''}
        <span class="status-pill status-pill--${rec.status}"><span class="status-dot"></span>${LABELS[rec.status]}</span>
        <span class="card-task-count">${complete}/${step.tasks.length}</span>
        <span class="chevron-box">${icon('chevron', 15)}</span>
      </span>
    </button>
    ${open ? `<div class="card-detail" id="details-${step.id}">
      <div class="card-detail-left">
        <div class="section-bar">
          <h3 class="section-title">Galley specification</h3>
          <span class="section-meta">${safeText(step.id)}</span>
        </div>
        <p class="step-brief">${safeText(step.brief)}</p>

        <div class="section-bar">
          <h3 class="section-title">Task status</h3>
          <span class="section-meta">Writes to progress.json</span>
        </div>
        <div class="status-options" role="group" aria-label="Status for ${safeText(step.title)}">
          ${VALID_STATUSES.map(status => `<button type="button" class="status-option ${rec.status === status ? 'is-active' : ''}" data-status="${status}" data-id="${step.id}" aria-pressed="${rec.status === status}">${status === 'done' ? icon('check', 13) : ''}${LABELS[status]}</button>`).join('')}
        </div>

        <div class="section-bar section-bar--spaced">
          <h3 class="section-title">Acceptance checklist</h3>
          <span class="section-meta">${complete}/${step.tasks.length} verified</span>
        </div>
        <div class="checklist">
          ${step.tasks.map(t => `<label class="check-row ${rec.checks[t.id] === true ? 'checked' : ''}">
            <input type="checkbox" data-check="${step.id}" data-item="${t.id}" ${rec.checks[t.id] === true ? 'checked' : ''}>
            <span class="custom-check" aria-hidden="true">${icon('check', 12)}</span>
            <span class="check-body"><span class="check-id">${safeText(t.id)}</span><span class="check-text">${safeText(t.text)}</span></span>
          </label>`).join('')}
        </div>
        <p class="status-rule">Marking Done requires all checks true, a summary, changed files, a passed verification test, and a commit marker.</p>

        <div class="section-bar section-bar--spaced">
          <h3 class="section-title">Upstream dependencies</h3>
        </div>
        <div class="dependency-line">
          ${step.dependencies.length
            ? step.dependencies.map(id => {
                const d = lookup[id];
                const dStatus = recordFor(id).status;
                return `<button type="button" class="dependency-tag" data-jump="${id}"><span>${safeText(d?.title || id)}</span><span class="mono">· ${safeText(LABELS[dStatus] || dStatus)}</span></button>`;
              }).join('')
            : 'No blocking dependencies — ready to execute.'}
        </div>
      </div>

      <div class="card-detail-right">
        <section class="proof-card" aria-label="Agent proof and human sign-off">
          <div class="section-bar">
            <h3 class="section-title">Agent proof &amp; human sign-off</h3>
            <span class="review-badge review-${rec.humanReview}">${safeText(reviewLabel)}</span>
          </div>

          ${hasEvidence ? `
            <p class="evidence-summary">${safeText(rec.summary || 'No implementation summary recorded yet.')}</p>
            <div class="evidence-grid">
              <div>
                <h4 class="evidence-group-title">Changed files</h4>
                ${rec.filesChanged.length
                  ? `<ul class="file-pills">${rec.filesChanged.map(f => `<li><code>${safeText(f)}</code></li>`).join('')}</ul>`
                  : '<p class="evidence-empty">No changed files recorded.</p>'}
              </div>
              <div>
                <h4 class="evidence-group-title">Verification results</h4>
                ${rec.tests.length
                  ? `<ul class="evidence-list">${rec.tests.map(t => `<li><span class="test-pill test-${t.result}">${safeText(t.result)}</span> ${safeText(t.name)}${t.details ? ` — ${safeText(t.details)}` : ''}</li>`).join('')}</ul>`
                  : '<p class="evidence-empty">No test runs recorded.</p>'}
              </div>
              ${rec.issues.length ? `<div>
                <h4 class="evidence-group-title">Open issues</h4>
                <ul class="evidence-list">${rec.issues.map(i => `<li>${safeText(i)}</li>`).join('')}</ul>
              </div>` : ''}
            </div>
            <div class="commit-row">
              <span>${icon('git', 14)} Commit: <code>${safeText(rec.commitRef || 'Not recorded')}</code></span>
              ${rec.commitRef ? `<button class="btn btn--quiet" data-commit="${step.id}" type="button"><span>Inspect commit</span>${icon('external', 13)}</button>` : ''}
            </div>
          ` : `
            <p class="evidence-empty">No agent submission recorded yet. Copy the task prompt below or update via the concurrency-safe CLI:</p>
            <div class="cli-box">
              <code>${safeText(cliCmd)}</code>
              <button type="button" class="btn btn--quiet" data-copy-cli="${safeText(cliCmd)}" aria-label="Copy CLI update command">${icon('copy', 14)}</button>
            </div>
          `}

          <div class="review-panel">
            ${rec.status === 'done'
              ? `<span class="section-meta">Requires terminal review key</span>
                 <div class="review-actions">
                   <button type="button" class="btn btn--positive" data-review="approved" data-id="${step.id}">Approve</button>
                   <button type="button" class="btn" data-review="changes_requested" data-id="${step.id}">Request changes</button>
                 </div>`
              : `<p class="evidence-empty">Human approval unlocks once agent evidence marks this task Done.</p>`}
          </div>

          ${rec.history.length ? `<details class="history-details">
            <summary>Audit trail (${rec.history.length})</summary>
            <ul>${[...rec.history].reverse().slice(0, 15).map(h => `<li><strong>${safeText(h.actor)} · ${safeText(h.action)}</strong><span>${safeText(h.at)}</span>${h.message ? `<p>${safeText(h.message)}</p>` : ''}</li>`).join('')}</ul>
          </details>` : ''}
        </section>

        <div class="notes-card">
          <div class="section-bar">
            <label class="section-title" for="notes-${step.id}">Working notes &amp; decisions</label>
            <span class="section-meta" id="saved-${step.id}" aria-live="polite">Saved in repo</span>
          </div>
          <textarea class="notes-textarea" id="notes-${step.id}" data-notes="${step.id}" maxlength="12000" placeholder="Record architectural constraints, playtest observations, or edge cases…">${safeText(dirtyNotes.has(step.id) ? dirtyNotes.get(step.id) : rec.notes)}</textarea>
        </div>

        <div class="prompt-box">
          <div class="prompt-copy">
            <strong>Context-aware agent prompt</strong>
            <span>Includes live docs, dependencies &amp; check IDs</span>
          </div>
          <div class="prompt-actions">
            <button type="button" data-preview="${step.id}" class="btn">Preview</button>
            <button type="button" data-copy="${step.id}" class="btn btn--primary">${icon('copy', 14)}<span>Copy prompt</span></button>
          </div>
        </div>
      </div>
    </div>` : ''}
  </article>`;
}

function renderCards() {
  let list = STEPS.filter(s => state.phase === 'all' || s.phase === state.phase);
  if (state.filter === 'review') list = list.filter(s => needsReview(recordFor(s.id)));
  else if (state.filter !== 'all') list = list.filter(s => recordFor(s.id).status === state.filter);

  const needle = state.search.trim().toLowerCase();
  if (needle) {
    list = list.filter(s =>
      [s.id, s.title, s.summary, s.output, ...s.tasks.map(t => `${t.id} ${t.text}`)].join(' ').toLowerCase().includes(needle)
    );
  }

  document.getElementById('results-label').textContent = `${list.length} task${list.length === 1 ? '' : 's'} shown`;
  const root = document.getElementById('cards-root');
  if (!list.length) {
    root.innerHTML = `<div class="empty-state">
      ${icon('search', 26)}
      <h2>No matching tasks</h2>
      <p>Adjust your search query or status filter to view tasks in this scope.</p>
      <button type="button" class="btn" data-clear="true">Clear filters</button>
    </div>`;
    return;
  }

  root.innerHTML = state.phase === 'all'
    ? PHASES.map((phase, i) => {
        const inPhase = list.filter(s => s.phase === phase.id);
        return !inPhase.length ? '' : `<section class="phase-group" aria-label="${safeText(phase.name)}">
          <div class="group-heading">
            <h2>${String(i + 1).padStart(2, '0')} · ${safeText(phase.name)}</h2>
            <span>${inPhase.length} task${inPhase.length === 1 ? '' : 's'}</span>
          </div>
          ${inPhase.map(cardMarkup).join('')}
        </section>`;
      }).join('')
    : list.map(cardMarkup).join('');
}

function renderActivity() {
  const host = document.getElementById('recent-activity');
  if (!host) return;
  const rows = STEPS
    .flatMap(s => recordFor(s.id).history.map(h => ({ ...h, title: s.title, id: s.id })))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, 4);
  if (!rows.length) {
    host.hidden = true;
    host.innerHTML = '';
    return;
  }
  host.hidden = false;
  host.innerHTML = `
    <div class="activity-heading">
      <h2>Recent repository audit events</h2>
      <span>Latest ${rows.length}</span>
    </div>
    <div class="activity-list">
      ${rows.map(h => `<button type="button" data-jump="${h.id}">
        <span><strong>${safeText(h.title)}</strong><small>${safeText(h.actor)} · ${safeText(h.action)}</small></span>
        <time>${safeText(h.at.slice(0, 16).replace('T', ' '))}</time>
      </button>`).join('')}
    </div>`;
}

function updateSyncState() {
  const el = document.getElementById('save-indicator');
  if (el) {
    const msg = pendingConflict
      ? 'Conflict · action needed'
      : !online
      ? 'Offline'
      : writePending || dirtyNotes.size
      ? 'Saving…'
      : 'Repo synced';
    el.textContent = msg;
    el.classList.toggle('save-indicator--error', !!pendingConflict || !online);
  }
  const tokenEl = document.getElementById('token-readout');
  if (tokenEl && revision >= 0) {
    tokenEl.textContent = `r${revision} · ${hash ? hash.slice(0, 10) : 'sha256'}`;
  }
}

function renderAll() {
  if (!STEPS.length) return;
  renderSidebar();
  renderTriageStrip();
  renderPanelHeader();
  renderCards();
  renderActivity();
  updateSyncState();
}

function notify(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3400);
}

function setBanner(message, conflict = false) {
  const el = document.getElementById('sync-banner');
  el.hidden = false;
  document.getElementById('sync-message').textContent = message;
  document.getElementById('retry-change').hidden = !conflict;
  updateSyncState();
}

function clearBanner() {
  pendingConflict = null;
  document.getElementById('sync-banner').hidden = true;
  updateSyncState();
}

function applySnapshot(s, { preserveInput = false } = {}) {
  const focused = preserveInput ? document.activeElement : null;
  const focusId = focused?.dataset?.notes;
  const pos = focusId ? focused.selectionStart : 0;

  PROJECT = s.roadmap.project;
  PHASES = s.roadmap.phases;
  STEPS = s.roadmap.steps;
  lookup = Object.fromEntries(STEPS.map((step, i) => [step.id, { ...step, index: i + 1 }]));
  progressDoc = s.progress;
  revision = s.revision;
  hash = s.hash;
  roadmapHash = s.roadmapHash;
  online = true;

  if (state.phase !== 'all' && !PHASES.some(p => p.id === state.phase)) state.phase = PHASES[0]?.id || 'all';
  if (!lookup[state.open]) state.open = STEPS[0]?.id || null;
  renderAll();

  if (focusId && lookup[focusId]) {
    const element = document.getElementById('notes-' + focusId);
    if (element) {
      element.focus({ preventScroll: true });
      const clamped = Math.min(pos, element.value.length);
      element.setSelectionRange(clamped, clamped);
    }
  }
}

async function getState() {
  const r = await fetch('/api/state', { cache: 'no-store' });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || 'Could not read repository state');
  return data;
}

async function refreshRepository(force = false) {
  if ((writePending || dirtyNotes.size || pendingConflict) && !force) {
    refreshQueued = true;
    return;
  }
  try {
    const s = await getState();
    online = true;
    if (s.hash !== hash || s.roadmapHash !== roadmapHash) applySnapshot(s);
    else updateSyncState();
    refreshQueued = false;
    return s;
  } catch (e) {
    online = false;
    setBanner(`Repository sync unavailable: ${e.message}`);
    throw e;
  }
}

async function writeAction(endpoint, payload) {
  if (writePending) {
    notify('An update is already saving. Retry in a moment.');
    return false;
  }
  if (pendingConflict) {
    notify('Resolve the repository conflict banner first.');
    return false;
  }
  writePending = true;
  updateSyncState();
  try {
    if (['/api/review', '/api/import', '/api/reset'].includes(endpoint) && !humanReviewKey) {
      humanReviewKey = window.prompt('Human review key required. Paste the key printed in your local server terminal:');
      if (!humanReviewKey) {
        writePending = false;
        updateSyncState();
        return false;
      }
    }
    const headers = { 'Content-Type': 'application/json' };
    if (['/api/review', '/api/import', '/api/reset'].includes(endpoint)) headers['X-Human-Review-Key'] = humanReviewKey;
    const r = await fetch(endpoint, {
      method: endpoint === '/api/task' ? 'PATCH' : 'POST',
      headers,
      body: JSON.stringify({ ...payload, expectedRevision: revision, expectedHash: hash })
    });
    const data = await r.json();
    if (r.status === 409) {
      pendingConflict = { endpoint, payload };
      setBanner('Repository changed on disk since your last load. Your edit was NOT applied. Refresh first or explicitly retry.', true);
      notify('409 Conflict: edit not applied');
      return false;
    }
    if (!r.ok) {
      if (r.status === 403 && endpoint !== '/api/task') humanReviewKey = null;
      throw Error(data.error || 'Repository update rejected');
    }
    applySnapshot(data, { preserveInput: true });
    clearBanner();
    notify('Saved to progress.json');
    return true;
  } catch (e) {
    notify('Save failed: ' + e.message);
    setBanner('Change rejected: ' + e.message);
    return false;
  } finally {
    writePending = false;
    updateSyncState();
    if (refreshQueued && !pendingConflict && !dirtyNotes.size) refreshRepository().catch(() => {});
  }
}

function jumpToCard(id) {
  const step = lookup[id];
  if (!step) return;
  state.phase = step.phase;
  state.filter = 'all';
  state.search = '';
  state.open = id;
  renderAll();
  document.getElementById('step-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function setStatus(id, status) {
  writeAction('/api/task', { taskId: id, patch: { status } });
}

function toggleCheck(id, item, checked) {
  writeAction('/api/task', { taskId: id, patch: { checks: { [item]: checked } } });
}

async function getContext(id) {
  const r = await fetch('/api/context?taskId=' + encodeURIComponent(id), { cache: 'no-store' });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || 'Context unavailable');
  return data;
}

function buildPrompt(c) {
  const s = c.task, r = c.record;
  return `ROLE: Senior software engineer, UI/UX designer, and interactive systems developer working in this Git repository.\n\nPROJECT\n${JSON.stringify(PROJECT, null, 2)}\n\nASSIGNED TASK: ${s.title}\nID: ${s.id}\nPhase: ${PHASES.find(p => p.id === s.phase)?.name}\nDeliverable: ${s.output}\nSummary: ${s.summary}\nImplementation brief: ${s.brief}\nCurrent status: ${r.status}; human review: ${r.humanReview}\nCurrent implementation summary: ${r.summary || 'Not recorded'}\nOpen issues:\n${r.issues.length ? r.issues.map(x => '- ' + x).join('\n') : '- None recorded'}\nWorking notes & decisions:\n${r.notes || 'No task notes recorded.'}\n\nACCEPTANCE CRITERIA (stable IDs — mark true only after verification):\n${s.tasks.map(t => `- [${r.checks[t.id] ? 'x' : ' '}] ${t.id}: ${t.text}`).join('\n')}\n\nUPSTREAM DEPENDENCIES:\n${c.dependencies.length ? c.dependencies.map(d => `- ${d.step.id}: ${d.step.title}; status=${d.record.status}; review=${d.record.humanReview}`).join('\n') : '- None'}\n\nARCHITECTURE.md\n${c.architecture}\n\nDESIGN.md\n${c.design}\n\nAGENTS.md\n${c.agents}\n\nMANDATORY HANDOFF\n1. Inspect affected files before editing. Do not fabricate assets, claims, or test results.\n2. Implement only this assigned task while preserving working behavior.\n3. Run real automated checks/tests and record changed files, verification outcomes, and remaining issues.\n4. Update dashboard/progress.json via: node scripts/agent-update.mjs --task ${s.id} --patch-file <patch.json> --revision ${c.revision} --hash ${c.hash}\n5. Never modify humanReview. Commit implementation changes and dashboard/progress.json together with trailer "Task-ID: ${s.id}" and commitRef "task:${s.id}".`;
}

async function copyText(text, label = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    notify(label);
    return;
  } catch {}
  const t = document.createElement('textarea');
  t.value = text;
  t.style.position = 'fixed';
  t.style.opacity = '0';
  document.body.appendChild(t);
  t.select();
  const ok = document.execCommand('copy');
  t.remove();
  notify(ok ? label : 'Unable to copy automatically');
}

async function openPrompt(id, copy = false) {
  try {
    const context = await getContext(id);
    const prompt = buildPrompt(context);
    if (copy) {
      await copyText(prompt, 'Agent task prompt copied');
      return;
    }
    document.getElementById('prompt-modal-title').textContent = context.task.title;
    document.getElementById('prompt-modal-text').value = prompt;
    document.getElementById('prompt-dialog').showModal();
  } catch (e) {
    notify('Prompt unavailable: ' + e.message);
  }
}

async function inspectCommit(id) {
  try {
    const r = await fetch('/api/commit?taskId=' + encodeURIComponent(id));
    const data = await r.json();
    if (!r.ok) throw Error(data.error);
    const content = document.getElementById('commit-content');
    content.innerHTML = `<p><strong>${data.found ? 'Commit resolved in local Git history' : 'Commit not yet resolved'}</strong></p>
      <p class="commit-detail">${safeText(data.ref || 'No commitRef recorded')}</p>
      ${data.found
        ? `<p class="commit-detail">${safeText(data.hash)}</p>
           <p>${safeText(data.subject)}</p>
           ${data.link ? `<p><a href="${safeText(data.link)}" target="_blank" rel="noopener noreferrer">Open commit on GitHub</a></p>` : ''}
           ${data.stats ? `<h3 class="evidence-group-title">Diff statistics</h3><pre class="git-diff">${safeText(data.stats)}</pre>` : ''}
           ${data.diffPreview ? `<details class="history-details"><summary>Inspect patch preview (up to 26 KB)</summary><pre class="git-diff">${safeText(data.diffPreview)}</pre></details>` : ''}`
        : `<p class="evidence-empty">${safeText(data.message || 'Commit not found locally.')}</p>`}`;
    document.getElementById('commit-dialog').showModal();
  } catch (e) {
    notify('Could not inspect commit: ' + e.message);
  }
}

function showReview(id, review) {
  const dialog = document.getElementById('review-dialog');
  dialog.dataset.taskId = id;
  dialog.dataset.review = review;
  document.getElementById('review-title').textContent = review === 'approved' ? 'Approve implementation' : 'Request changes';
  document.getElementById('review-message').textContent = review === 'approved'
    ? 'Confirm you verified the changed files, test output, or interactive behavior.'
    : 'Describe what needs fixing before this task can be approved.';
  const notes = document.getElementById('review-notes');
  notes.value = '';
  notes.required = review === 'changes_requested';
  dialog.showModal();
}

async function confirmReview(e) {
  e.preventDefault();
  const d = document.getElementById('review-dialog');
  const id = d.dataset.taskId, review = d.dataset.review, reason = document.getElementById('review-notes').value;
  if (review === 'changes_requested' && !reason.trim()) {
    notify('Explain the requested fixes before submitting');
    return;
  }
  d.close();
  await writeAction('/api/review', { taskId: id, review, reason });
}

function exportBackup() {
  const blob = new Blob([JSON.stringify(progressDoc, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `fieldnotes-progress-r${revision}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notify('Downloaded progress.json backup');
}

async function importBackup(file) {
  if (!file) return;
  try {
    if (file.size > 500000) throw Error('Backup exceeds 500 KB limit');
    const backup = JSON.parse(await file.text());
    if (!confirm('Import progress snapshot? Current statuses and evidence will update while existing local audit history is preserved.')) return;
    await writeAction('/api/import', { backup });
  } catch (e) {
    notify('Import failed: ' + e.message);
  }
}

function queueNote(id, value) {
  dirtyNotes.set(id, value);
  const badge = document.getElementById('saved-' + id);
  if (badge) badge.textContent = 'Unsaved…';
  updateSyncState();
  clearTimeout(noteTimer);
  noteTimer = setTimeout(flushNotes, 650);
}

async function flushNotes() {
  if (!dirtyNotes.size) return;
  if (writePending) {
    noteTimer = setTimeout(flushNotes, 600);
    return;
  }
  const [id, value] = dirtyNotes.entries().next().value;
  const ok = await writeAction('/api/task', { taskId: id, patch: { notes: value } });
  if (ok && dirtyNotes.get(id) === value) dirtyNotes.delete(id);
  if (ok && dirtyNotes.size) noteTimer = setTimeout(flushNotes, 200);
  else updateSyncState();
}

function handleClick(e) {
  const phase = e.target.closest('[data-phase]');
  if (phase) {
    state.phase = phase.dataset.phase;
    state.filter = 'all';
    state.search = '';
    state.open = STEPS.find(s => state.phase === 'all' || s.phase === state.phase)?.id || null;
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const filter = e.target.closest('[data-filter]');
  if (filter) {
    state.filter = filter.dataset.filter;
    renderPanelHeader();
    renderCards();
    return;
  }
  const opener = e.target.closest('[data-open]');
  if (opener) {
    state.open = state.open === opener.dataset.open ? null : opener.dataset.open;
    renderCards();
    return;
  }
  const status = e.target.closest('[data-status]');
  if (status) {
    setStatus(status.dataset.id, status.dataset.status);
    return;
  }
  const jump = e.target.closest('[data-jump]');
  if (jump) {
    jumpToCard(jump.dataset.jump);
    return;
  }
  const preview = e.target.closest('[data-preview]');
  if (preview) {
    openPrompt(preview.dataset.preview);
    return;
  }
  const copy = e.target.closest('[data-copy]');
  if (copy) {
    openPrompt(copy.dataset.copy, true);
    return;
  }
  const copyCli = e.target.closest('[data-copy-cli]');
  if (copyCli) {
    copyText(copyCli.dataset.copyCli, 'Agent CLI command copied');
    return;
  }
  if (e.target.closest('#copy-token')) {
    copyText(`--revision ${revision} --hash ${hash}`, 'Concurrency flags copied');
    return;
  }
  if (e.target.closest('#modal-copy')) {
    copyText(document.getElementById('prompt-modal-text').value, 'Agent task prompt copied');
    return;
  }
  const review = e.target.closest('button[data-review][data-id]');
  if (review) {
    showReview(review.dataset.id, review.dataset.review);
    return;
  }
  const commit = e.target.closest('[data-commit]');
  if (commit) {
    inspectCommit(commit.dataset.commit);
    return;
  }
  if (e.target.closest('[data-clear]')) {
    state.filter = 'all';
    state.search = '';
    renderPanelHeader();
    renderCards();
    return;
  }
  if (e.target.closest('#focus-next')) {
    const next = nextRunnableStep();
    if (next) jumpToCard(next.id);
    return;
  }
  if (e.target.closest('#export-progress')) {
    exportBackup();
    return;
  }
  if (e.target.closest('#import-progress')) {
    document.getElementById('import-file').click();
    return;
  }
  if (e.target.closest('#reset-progress')) {
    if (confirm('Reset all task statuses and checklists to To Do? Audit history and prior review events are preserved.')) {
      writeAction('/api/reset', {});
    }
    return;
  }
  if (e.target.closest('#refresh-repo')) {
    pendingConflict = null;
    dirtyNotes.clear();
    clearBanner();
    refreshRepository(true).then(() => notify('Reloaded latest repository state')).catch(() => {});
    return;
  }
  if (e.target.closest('#retry-change')) {
    const conflict = pendingConflict;
    if (!conflict) return;
    pendingConflict = null;
    dirtyNotes.clear();
    clearBanner();
    refreshRepository(true).then(() => writeAction(conflict.endpoint, conflict.payload)).catch(() => {});
    return;
  }
  if (e.target.closest('#modal-close')) {
    document.getElementById('prompt-dialog').close();
    return;
  }
  if (e.target.closest('#commit-close')) {
    document.getElementById('commit-dialog').close();
    return;
  }
  if (e.target.closest('#review-cancel')) {
    document.getElementById('review-dialog').close();
    return;
  }
}

document.addEventListener('click', handleClick);

document.addEventListener('keydown', e => {
  if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
    const input = document.getElementById('search-input');
    if (input) {
      e.preventDefault();
      input.focus();
    }
  }
});

document.addEventListener('change', e => {
  if (e.target.matches('input[data-check]')) toggleCheck(e.target.dataset.check, e.target.dataset.item, e.target.checked);
  if (e.target.id === 'mobile-phase') {
    state.phase = e.target.value;
    state.filter = 'all';
    state.search = '';
    state.open = STEPS.find(s => state.phase === 'all' || s.phase === state.phase)?.id || null;
    renderAll();
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'search-input') {
    state.search = e.target.value;
    renderCards();
  }
  if (e.target.matches('textarea[data-notes]')) queueNote(e.target.dataset.notes, e.target.value);
});

document.getElementById('import-file').addEventListener('change', async e => {
  await importBackup(e.target.files?.[0]);
  e.target.value = '';
});

document.getElementById('review-form').addEventListener('submit', confirmReview);

for (const name of ['prompt-dialog', 'review-dialog', 'commit-dialog']) {
  document.getElementById(name).addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.close();
  });
}

async function start() {
  try {
    applySnapshot(await getState());
    const events = new EventSource('/api/events');
    events.addEventListener('change', () => refreshRepository().catch(() => {}));
    events.addEventListener('error', () => { /* 2.5s poll continues */ });
    setInterval(() => refreshRepository().catch(() => {}), 2500);
  } catch (e) {
    setBanner('Unable to load repository dashboard: ' + e.message);
  }
}

start();
