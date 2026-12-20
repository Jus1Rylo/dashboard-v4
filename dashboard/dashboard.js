/* FIELDNOTES V2 — Repository-backed UI. Never store authoritative state in the browser. */
let PROJECT={},PHASES=[],STEPS=[],lookup={};
let progressDoc={records:{}},revision=-1,hash='',roadmapHash='';
const VALID_STATUSES=['todo','progress','done'];
const LABELS={todo:'To Do',progress:'In Progress',done:'Done'};
const state={phase:'architecture',filter:'all',search:'',open:'arch-audit'};
let humanReviewKey=null;
let toastTimer,writePending=false,dirtyNotes=new Map(),noteTimer=null,pendingConflict=null,refreshQueued=false,online=true;
const safeText=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const recordFor=id=>progressDoc.records[id]||{status:'todo',checks:{},notes:'',humanReview:'pending',summary:'',filesChanged:[],commitRef:'',tests:[],issues:[],history:[]};
function counts(steps=STEPS){
 const records=steps.map(s=>recordFor(s.id)),done=records.filter(r=>r.status==='done').length,progress=records.filter(r=>r.status==='progress').length;
 const tasks=steps.reduce((n,s)=>n+s.tasks.length,0),checked=steps.reduce((n,s)=>n+s.tasks.filter(t=>recordFor(s.id).checks[t.id]===true).length,0);
 return {done,progress,todo:steps.length-done-progress,total:steps.length,tasks,checked,percent:steps.length?Math.round(done/steps.length*100):0};
}
function icon(name,size=18) {
  const paths = {
    check:'<path d="m4 9 4 4 8-8"/>',
    copy:'<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    chevron:'<path d="m6 9 6 6 6-6"/>',
    arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
    up:'<path d="M12 19V5m-6 6 6-6 6 6"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
    upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4"/>',
    search:'<circle cx="11" cy="11" r="7"/><path d="m16.2 16.2 4 4"/>',
    folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10H3z"/>',
    spark:'<path d="m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7zM19 17l.7 1.3L21 19l-1.3.7L19 21l-.7-1.3L17 19l1.3-.7z"/>',
    notes:'<path d="M5 3h14a2 2 0 0 1 2 2v11l-5 5H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M16 21v-5h5M7 8h10M7 12h7"/>',
    circle:'<circle cx="12" cy="12" r="9"/>',
    warning:'<path d="m12 3 10 18H2L12 3Zm0 7v4m0 4h.01"/>',
    reset:'<path d="M3 12a9 9 0 1 0 2-5M3 4v5h5"/>',
    close:'<path d="M5 5 19 19M19 5 5 19"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    file:'<path d="M6 2h8l5 5v15H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM14 2v6h5"/>',
    cursor:'<path d="m4 3 8 18 2.5-7.5L22 11 4 3Z"/>'
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||paths.circle}</svg>`;
}

function renderSidebar() {
  const c = counts();
  document.getElementById('sidebar-content').innerHTML = `
    <div class="brand"><div class="brand-symbol"><span></span><span></span><span></span><span></span></div>
      <div class="brand-word"><strong>FIELDNOTES<span class="brand-period">.</span></strong><small>THE BUILD WORKSPACE</small></div></div>
    <div class="sidebar-section-label">YOUR ROADMAP <span>${String(PHASES.length).padStart(2,'0')} PHASES</span></div>
    <nav class="phase-nav" aria-label="Build phases">
      <button type="button" class="nav-row nav-row--all ${state.phase==='all'?'is-active':''}" data-phase="all" ${state.phase==='all'?'aria-current="page"':''}>
        <span class="nav-glyph">${icon('folder',18)}</span><span class="nav-name">All build steps</span><span class="nav-counter">${c.done}/${c.total}</span>
      </button>
      ${PHASES.map((phase,i)=>{
        const part = counts(STEPS.filter(s=>s.phase===phase.id));
        const active = state.phase===phase.id;
        return `<button type="button" class="nav-row ${active?'is-active':''}" data-phase="${phase.id}" ${active?'aria-current="page"':''}>
          <span class="nav-number">${String(i+1).padStart(2,'0')}</span>
          <span class="nav-info"><span class="nav-name">${safeText(phase.name)}</span><span class="nav-mini-track"><span data-progress-width="${part.percent}"></span></span></span>
          <span class="nav-counter">${part.done}/${part.total}</span>
        </button>`;
      }).join('')}
    </nav>
    <div class="sidebar-end">
      <div class="sidebar-info"><span class="sidebar-info-icon">${icon('spark',18)}</span>
        <p>One step at a time.<br><span>Every decision, in one place.</span></p>
      </div>
      <div class="sidebar-foot">PORTFOLIO V4 <span>·</span> LOCAL FIRST</div>
    </div>`;
  document.querySelectorAll('[data-progress-width]').forEach(el=>{el.style.width=el.dataset.progressWidth+'%'});
  document.getElementById('mobile-phase').innerHTML = `<option value="all" ${state.phase==='all'?'selected':''}>All phases</option>${PHASES.map((p,i)=>`<option value="${p.id}" ${state.phase===p.id?'selected':''}>${String(i+1).padStart(2,'0')} · ${safeText(p.name)}</option>`).join('')}`;
}

function renderSummary() {
  const c = counts();
  const bar = document.getElementById('overall-bar');
  bar.style.width = `${c.percent}%`;
  bar.parentElement.setAttribute('aria-valuenow',String(c.percent));
  document.getElementById('progress-percent').textContent = `${c.percent}%`;
  document.getElementById('progress-done').textContent = String(c.done);
  document.getElementById('progress-active').textContent = String(c.progress);
  document.getElementById('progress-checks').textContent = `${c.checked}/${c.tasks}`;
  document.getElementById('progress-descriptor').textContent = `${c.done} of ${c.total} build steps completed`;
  const next = STEPS.find(s=>recordFor(s.id).status==='progress') || STEPS.find(s=>recordFor(s.id).status==='todo');
  document.getElementById('next-step-label').textContent = next ? next.title : 'Every step completed';
  const focusButton = document.getElementById('focus-next');
  if (focusButton) focusButton.disabled = !next;
}

function renderPanelHeader() {
  const phase = PHASES.find(p=>p.id===state.phase);
  const phaseNumber = phase ? PHASES.indexOf(phase)+1 : 0;
  const panel = document.getElementById('panel-header');
  panel.innerHTML = `<div class="panel-heading">
    <div class="panel-context"><span class="eyebrow">${phase ? `PHASE ${String(phaseNumber).padStart(2,'0')} / ${String(PHASES.length).padStart(2,'0')}`:'THE COMPLETE ROADMAP'}</span>
      <span class="small-divider"></span><span class="eyebrow eyebrow--faded">${phase?safeText(phase.short):'ALL PHASES'}</span></div>
    <div class="panel-top-row"><div><h2>${phase?safeText(phase.name):'Every build step'}<span class="heading-period">.</span></h2>
      <p class="phase-description">${phase?safeText(phase.description):'Everything you need to plan, build, test and ship Portfolio V4.'}</p></div>
      <button class="next-button" id="focus-next" type="button">Focus next step ${icon('arrow',17)}</button></div></div>
    <div class="control-bar"><label class="search-wrap">${icon('search',17)}<span class="sr-only">Search build steps</span>
      <input id="search-input" type="search" placeholder="Find a step or task…" autocomplete="off" value="${safeText(state.search)}"></label>
      <div class="filter-tabs" role="group" aria-label="Filter by status">
        ${[['all','All'],['todo','To Do'],['progress','In Progress'],['done','Done']].map(([key,label])=>`<button type="button" data-filter="${key}" class="filter-tab ${state.filter===key?'is-selected':''}" aria-pressed="${state.filter===key}">${label}</button>`).join('')}
      </div></div>`;
  const next = STEPS.some(s=>recordFor(s.id).status!=='done');
  panel.querySelector('#focus-next').disabled = !next;
}

function cardMarkup(step){
 const rec=recordFor(step.id),complete=step.tasks.filter(t=>rec.checks[t.id]===true).length;
 const open=state.open===step.id,phase=PHASES.find(p=>p.id===step.phase),phaseNum=PHASES.indexOf(phase)+1;
 const evidence=rec.status==='done'||rec.summary||rec.filesChanged.length||rec.tests.length||rec.issues.length||rec.commitRef;
 const reviewLabel={pending:'Pending review',approved:'Approved',changes_requested:'Changes requested'}[rec.humanReview]||'Pending review';
 return `<article class="step-card ${open?'is-open':''}" id="step-${step.id}" aria-labelledby="name-${step.id}">
  <div class="card-overline"><span class="step-number">${String(STEPS.indexOf(step)+1).padStart(2,'0')}</span><span class="meta-label">${safeText(phase.short)} <span class="meta-separator">/</span> ${String(phaseNum).padStart(2,'0')}</span><span class="card-output">${safeText(step.output)}</span></div>
  <button class="card-opener" type="button" data-open="${step.id}" aria-expanded="${open}" aria-controls="details-${step.id}"><span class="card-copy"><span class="card-title" id="name-${step.id}">${safeText(step.title)}</span><span class="step-summary">${safeText(step.summary)}</span></span><span class="card-end"><span class="status-pill status-pill--${rec.status}"><span class="status-dot"></span>${LABELS[rec.status]}</span><span class="card-task-count">${complete}/${step.tasks.length} tasks</span><span class="chevron-circle">${icon('chevron',17)}</span></span></button>
  ${open?`<div class="card-detail" id="details-${step.id}"><div class="card-detail-left">
   <div class="detail-section-heading"><span>BUILD STATUS</span><span class="detail-hint">Saved to progress.json</span></div>
   <div class="status-options" role="group" aria-label="Status for ${safeText(step.title)}">${VALID_STATUSES.map(status=>`<button type="button" class="status-option ${rec.status===status?'is-active':''}" data-status="${status}" data-id="${step.id}" aria-pressed="${rec.status===status}">${status==='done'?icon('check',14):''}${LABELS[status]}</button>`).join('')}</div>
   <div class="detail-section-heading heading-spaced"><span>ACCEPTANCE CHECKLIST</span><span class="detail-hint">${complete} of ${step.tasks.length} verified</span></div>
   <div class="checklist">${step.tasks.map(t=>`<label class="check-row ${rec.checks[t.id]===true?'checked':''}"><input type="checkbox" data-check="${step.id}" data-item="${t.id}" ${rec.checks[t.id]===true?'checked':''}><span class="custom-check" aria-hidden="true">${icon('check',13)}</span><span>${safeText(t.text)}</span></label>`).join('')}</div>
   <p class="status-rule">Done requires real implementation evidence and verification. Task checks and status are tracked separately from human approval.</p>
   <div class="detail-section-heading heading-spaced"><span>DEPENDENCIES</span></div>
   <div class="dependency-line">${step.dependencies.length?step.dependencies.map(id=>{const d=lookup[id];return `<button type="button" class="dependency-tag" data-jump="${id}">${safeText(d?.title||id)} · ${safeText(recordFor(id).status)}</button>`}).join(''):'None — can be started independently.'}</div>
   </div><div class="card-detail-right">
   <div class="note-heading">${icon('notes',16)}<label for="notes-${step.id}">NOTES & DECISIONS</label><span class="note-saved" id="saved-${step.id}" aria-live="polite">Repository</span></div>
   <textarea class="notes-textarea" id="notes-${step.id}" data-notes="${step.id}" maxlength="12000" placeholder="Document an architectural decision, idea, issue or link…">${safeText(dirtyNotes.has(step.id)?dirtyNotes.get(step.id):rec.notes)}</textarea>
   ${evidence?`<section class="evidence-block" aria-label="Implementation evidence"><div class="evidence-heading">IMPLEMENTATION EVIDENCE</div>
    <p class="evidence-summary">${safeText(rec.summary||'No implementation summary recorded.')}</p>
    <div class="evidence-label">Changed files</div>${rec.filesChanged.length?`<ul class="evidence-list">${rec.filesChanged.map(f=>`<li><code>${safeText(f)}</code></li>`).join('')}</ul>`:'<p class="evidence-empty">No changed files recorded.</p>'}
    <div class="evidence-label">Verification</div>${rec.tests.length?`<ul class="evidence-list">${rec.tests.map(t=>`<li><span class="test-pill test-${t.result}">${safeText(t.result)}</span> ${safeText(t.name)}${t.details?` — ${safeText(t.details)}`:''}</li>`).join('')}</ul>`:'<p class="evidence-empty">No tests recorded.</p>'}
    <div class="evidence-label">Outstanding issues</div>${rec.issues.length?`<ul class="evidence-list">${rec.issues.map(i=>`<li>${safeText(i)}</li>`).join('')}</ul>`:'<p class="evidence-empty">None recorded.</p>'}
    <div class="commit-row"><span>Commit: <code>${safeText(rec.commitRef||'Not recorded')}</code></span>${rec.commitRef?`<button class="commit-button" data-commit="${step.id}" type="button">Inspect commit ↗</button>`:''}</div>
    <div class="review-panel"><span class="review-badge review-${rec.humanReview}">${safeText(reviewLabel)}</span>${rec.status==='done'?`<div class="review-actions"><button type="button" class="review-approve" data-review="approved" data-id="${step.id}">Approve</button><button type="button" class="review-request" data-review="changes_requested" data-id="${step.id}">Request changes</button></div>`:'<p class="evidence-empty">Review becomes available when implementation is Done.</p>'}</div>
    ${rec.history.length?`<details class="history-details"><summary>Task history (${rec.history.length})</summary><ul>${[...rec.history].reverse().slice(0,15).map(h=>`<li><strong>${safeText(h.actor)} · ${safeText(h.action)}</strong><span>${safeText(h.at)}</span><p>${safeText(h.message||'')}</p></li>`).join('')}</ul></details>`:''}
   </section>`:''}
   <div class="prompt-box"><div class="prompt-top"><span class="prompt-icon">${icon('spark',19)}</span><div><strong>AI build prompt</strong><span>Live repo context, dependencies & acceptance criteria</span></div></div><div class="prompt-actions"><button type="button" data-preview="${step.id}" class="prompt-preview-btn">Preview prompt ${icon('arrow',15)}</button><button type="button" data-copy="${step.id}" class="copy-button">${icon('copy',16)} Copy prompt</button></div></div>
   </div></div>`:''}
 </article>`;
}
function renderCards(){
 let all=STEPS.filter(s=>state.phase==='all'||s.phase===state.phase);
 if(state.filter!=='all')all=all.filter(s=>recordFor(s.id).status===state.filter);
 const needle=state.search.trim().toLowerCase();
 if(needle)all=all.filter(s=>[s.title,s.summary,s.output,...s.tasks.map(t=>t.text)].join(' ').toLowerCase().includes(needle));
 document.getElementById('results-label').textContent=`${all.length} STEP${all.length===1?'':'S'} SHOWN`;
 const root=document.getElementById('cards-root');
 if(!all.length){root.innerHTML=`<div class="empty-state">${icon('search',30)}<h3>No steps found</h3><p>Try a different search or status filter.</p><button type="button" data-clear="true">Clear filters ${icon('arrow',16)}</button></div>`;return;}
 root.innerHTML=state.phase==='all'?PHASES.map((phase,i)=>{const inPhase=all.filter(s=>s.phase===phase.id);return !inPhase.length?'':`<section class="phase-group" aria-label="${safeText(phase.name)}"><div class="group-heading"><span>${String(i+1).padStart(2,'0')} / ${safeText(phase.name)}</span><span>${inPhase.length} STEPS</span></div>${inPhase.map(cardMarkup).join('')}</section>`}).join(''):all.map(cardMarkup).join('');
}
function renderActivity(){
 const host=document.getElementById('recent-activity');if(!host)return;
 const rows=STEPS.flatMap(s=>recordFor(s.id).history.map(h=>({...h,title:s.title,id:s.id}))).sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,4);
 if(!rows.length){host.hidden=true;host.innerHTML='';return;}
 host.hidden=false;host.innerHTML=`<div class="activity-heading"><strong>RECENT REPOSITORY UPDATES</strong><span>${rows.length} latest events</span></div><div class="activity-list">${rows.map(h=>`<button type="button" data-jump="${h.id}"><span><strong>${safeText(h.title)}</strong><small>${safeText(h.actor)} · ${safeText(h.action)}</small></span><time>${safeText(h.at.slice(0,16).replace('T',' '))}</time></button>`).join('')}</div>`;
}
function renderAll(){if(!STEPS.length)return;renderSidebar();renderSummary();renderPanelHeader();renderCards();renderActivity();updateSyncState();}
function syncUi(){renderSidebar();renderSummary();renderCards();renderActivity();}
function notify(message){const toast=document.getElementById('toast');toast.textContent=message;toast.classList.add('is-visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('is-visible'),3500);}
function updateSyncState(){const el=document.getElementById('save-indicator');if(!el)return;const msg=pendingConflict?'Conflict · action required':!online?'Repository connection lost':writePending||dirtyNotes.size?'Saving to repository…':`Repo synced · r${revision}`;el.textContent=msg;el.classList.toggle('save-indicator--error',!!pendingConflict||!online);}
function setBanner(message,conflict=false){const el=document.getElementById('sync-banner');el.hidden=false;document.getElementById('sync-message').textContent=message;document.getElementById('retry-change').hidden=!conflict;updateSyncState();}
function clearBanner(){pendingConflict=null;document.getElementById('sync-banner').hidden=true;updateSyncState();}
function applySnapshot(s,{preserveInput=false}={}){
 const focused=preserveInput?document.activeElement:null;
 const focusId=focused?.dataset?.notes;const pos=focusId?focused.selectionStart:0;
 PROJECT=s.roadmap.project;PHASES=s.roadmap.phases;STEPS=s.roadmap.steps;lookup=Object.fromEntries(STEPS.map((step,i)=>[step.id,{...step,index:i+1}]));
 progressDoc=s.progress;revision=s.revision;hash=s.hash;roadmapHash=s.roadmapHash;online=true;
 if(state.phase!=='all'&&!PHASES.some(p=>p.id===state.phase))state.phase=PHASES[0]?.id||'all';
 if(!lookup[state.open])state.open=STEPS[0]?.id||null;
 renderAll();
 if(focusId&&lookup[focusId]){const element=document.getElementById('notes-'+focusId);if(element){element.focus({preventScroll:true});element.setSelectionRange(Math.min(pos,element.value.length),Math.min(pos,element.value.length));}}
}
async function getState(){const r=await fetch('/api/state',{cache:'no-store'});const data=await r.json();if(!r.ok)throw Error(data.error||'Could not read repository state');return data;}
async function refreshRepository(force=false){
 if((writePending||dirtyNotes.size||pendingConflict)&&!force){refreshQueued=true;return;}
 try{const s=await getState();online=true;if(s.hash!==hash||s.roadmapHash!==roadmapHash)applySnapshot(s);else updateSyncState();refreshQueued=false;return s;}
 catch(e){online=false;setBanner(`Repository sync unavailable: ${e.message}`);throw e}
}
async function writeAction(endpoint,payload){
 if(writePending){notify('An update is already saving. Please retry.');return false;}
 if(pendingConflict){notify('Resolve the repository conflict before making new changes.');return false;}
 writePending=true;updateSyncState();
 try{
  if(['/api/review','/api/import','/api/reset'].includes(endpoint)&&!humanReviewKey){
   humanReviewKey=window.prompt('Human review key required. Copy the key printed in the local server terminal:');
   if(!humanReviewKey){writePending=false;updateSyncState();return false;}
  }
  const headers={'Content-Type':'application/json'};
  if(['/api/review','/api/import','/api/reset'].includes(endpoint))headers['X-Human-Review-Key']=humanReviewKey;
  const r=await fetch(endpoint,{method:endpoint==='/api/task'?'PATCH':'POST',headers,body:JSON.stringify({...payload,expectedRevision:revision,expectedHash:hash})});
  const data=await r.json();
  if(r.status===409){pendingConflict={endpoint,payload};setBanner('Someone changed the repository since your last load. Your edit was NOT saved. Review the latest state, or explicitly retry your edit.',true);notify('Conflict: edit not saved');return false;}
  if(!r.ok){if(r.status===403&&endpoint!=='/api/task')humanReviewKey=null;throw Error(data.error||'Repository update rejected');}
  applySnapshot(data,{preserveInput:true});clearBanner();notify('Saved to progress.json');return true;
 }catch(e){notify('Save failed: '+e.message);setBanner('Your change was not saved: '+e.message);return false}
 finally{writePending=false;updateSyncState();if(refreshQueued&&!pendingConflict&&!dirtyNotes.size)refreshRepository().catch(()=>{});}
}
function jumpToCard(id){const step=lookup[id];if(!step)return;state.phase=step.phase;state.filter='all';state.search='';state.open=id;renderAll();document.getElementById('step-'+id)?.scrollIntoView({behavior:'smooth',block:'start'});}
function setStatus(id,status){writeAction('/api/task',{taskId:id,patch:{status}});}
function toggleCheck(id,item,checked){writeAction('/api/task',{taskId:id,patch:{checks:{[item]:checked}}});}
async function getContext(id){const r=await fetch('/api/context?taskId='+encodeURIComponent(id),{cache:'no-store'});const data=await r.json();if(!r.ok)throw Error(data.error||'Context unavailable');return data;}
function buildPrompt(c){
 const s=c.task,r=c.record;
 return `ROLE: Senior frontend engineer and UI/UX designer working in this existing Git repository.\n\nPROJECT\n${JSON.stringify(PROJECT,null,2)}\n\nYOUR ONE TASK: ${s.title}\nID: ${s.id}\nPhase: ${PHASES.find(p=>p.id===s.phase)?.name}\nDeliverable: ${s.output}\nDescription: ${s.summary}\nImplementation brief: ${s.brief}\nCurrent status: ${r.status}; human review: ${r.humanReview}\nCurrent implementation summary: ${r.summary||'Not recorded'}\nKnown unresolved issues:\n${r.issues.length?r.issues.map(x=>'- '+x).join('\n'):'- None recorded'}\nTask notes and decisions:\n${r.notes||'No task notes recorded.'}\n\nACCEPTANCE CRITERIA (IDs are stable; only mark verified checks as true):\n${s.tasks.map(t=>`- [${r.checks[t.id]?'x':' '}] ${t.id}: ${t.text}`).join('\n')}\n\nDEPENDENCIES (real repository progress):\n${c.dependencies.length?c.dependencies.map(d=>`- ${d.step.id}: ${d.step.title}; status=${d.record.status}; review=${d.record.humanReview}; notes=${d.record.notes||'none'}`).join('\n'):'- None'}\n\nARCHITECTURE.md (current on disk)\n${c.architecture}\n\nDESIGN.md (current on disk)\n${c.design}\n\nAGENTS.md (mandatory repository rules)\n${c.agents}\n\nMANDATORY HANDOFF\n1. Read the actual repo files and inspect the affected component. Do not invent missing content.\n2. Implement only this step; follow constraints in AGENTS.md and preserve working features.\n3. Execute actual relevant tests. Log files changed, tested checks, verification outcomes and outstanding issues.\n4. Update progress.json via scripts/agent-update.mjs with current revision/hash; never alter humanReview or bypass conflicts.\n5. Include progress.json and implementation in the same commit, with trailer "Task-ID: ${s.id}", and commitRef "task:${s.id}".\n6. Report files changed, tests actually run and any remaining limitations. Wait for human approval.`;
}
async function copyText(text){try{await navigator.clipboard.writeText(text);notify('Agent prompt copied');return;}catch{}const t=document.createElement('textarea');t.value=text;t.style.position='fixed';t.style.opacity='0';document.body.appendChild(t);t.select();const ok=document.execCommand('copy');t.remove();notify(ok?'Agent prompt copied':'Select and copy the prompt from Preview');}
async function openPrompt(id,copy=false){try{const context=await getContext(id),prompt=buildPrompt(context);if(copy){await copyText(prompt);return;}document.getElementById('prompt-modal-title').textContent=context.task.title;document.getElementById('prompt-modal-text').value=prompt;document.getElementById('prompt-dialog').showModal();}catch(e){notify('Prompt unavailable: '+e.message);}}
async function inspectCommit(id){
 try{const r=await fetch('/api/commit?taskId='+encodeURIComponent(id));const data=await r.json();if(!r.ok)throw Error(data.error);
 const content=document.getElementById('commit-content');
 content.innerHTML=`<p><strong>${data.found?'Commit found in repository':'Commit not resolved'}</strong></p><p class="commit-detail">${safeText(data.ref||'No marker recorded')}</p>${data.found?`<p class="commit-detail">${safeText(data.hash)}</p><p>${safeText(data.subject)}</p>${data.link?`<p><a href="${safeText(data.link)}" target="_blank" rel="noopener noreferrer">Open commit on GitHub ↗</a></p>`:''}${data.stats?`<p class="evidence-label">Changed files and statistics</p><pre class="git-diff">${safeText(data.stats)}</pre>`:''}${data.diffPreview?`<details><summary>Inspect diff preview (up to 26KB)</summary><pre class="git-diff">${safeText(data.diffPreview)}</pre></details>`:''}`:`<p>${safeText(data.message||'Commit not found')}</p>`}`;
 document.getElementById('commit-dialog').showModal();
 }catch(e){notify('Could not inspect commit: '+e.message)}
}
function showReview(id,review){const dialog=document.getElementById('review-dialog');dialog.dataset.taskId=id;dialog.dataset.review=review;
 document.getElementById('review-title').textContent=review==='approved'?'Approve implementation':'Request further changes';
 document.getElementById('review-message').textContent=review==='approved'?'Confirm you reviewed the implementation and its verification evidence.':'Explain what must be corrected before approval.';
 const notes=document.getElementById('review-notes');notes.value='';notes.required=review==='changes_requested';dialog.showModal();}
async function confirmReview(e){e.preventDefault();const d=document.getElementById('review-dialog'),id=d.dataset.taskId,review=d.dataset.review,reason=document.getElementById('review-notes').value;
 if(review==='changes_requested'&&!reason.trim()){notify('Please explain the requested changes');return;}
 d.close();await writeAction('/api/review',{taskId:id,review,reason});}
async function exportBackup(){const blob=new Blob([JSON.stringify(progressDoc,null,2)+'\n'],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`portfolio-v4-progress-r${revision}.json`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Repository progress snapshot downloaded');}
async function importBackup(file){if(!file)return;try{if(file.size>500000)throw Error('File too large');const backup=JSON.parse(await file.text());if(!confirm('Import repository progress from this file? This will replace current statuses and evidence; existing local audit history will be retained.'))return;await writeAction('/api/import',{backup});}catch(e){notify('Import failed: '+e.message)}}
function queueNote(id,value){dirtyNotes.set(id,value);document.getElementById('saved-'+id).textContent='Pending…';updateSyncState();clearTimeout(noteTimer);noteTimer=setTimeout(flushNotes,650);}
async function flushNotes(){if(!dirtyNotes.size)return;if(writePending){noteTimer=setTimeout(flushNotes,600);return;}
 const [id,value]=dirtyNotes.entries().next().value;
 // Keep unsaved draft if write rejected, for an explicit retry after conflict.
 const ok=await writeAction('/api/task',{taskId:id,patch:{notes:value}});
 if(ok&&dirtyNotes.get(id)===value)dirtyNotes.delete(id);
 if(ok&&dirtyNotes.size)noteTimer=setTimeout(flushNotes,200);
 else updateSyncState();
}
function handleClick(e){
 const phase=e.target.closest('[data-phase]');if(phase){state.phase=phase.dataset.phase;state.filter='all';state.search='';state.open=STEPS.find(s=>state.phase==='all'||s.phase===state.phase)?.id||null;renderAll();window.scrollTo({top:0,behavior:'smooth'});return;}
 const filter=e.target.closest('[data-filter]');if(filter){state.filter=filter.dataset.filter;renderPanelHeader();renderCards();return;}
 const opener=e.target.closest('[data-open]');if(opener){state.open=state.open===opener.dataset.open?null:opener.dataset.open;renderCards();return;}
 const status=e.target.closest('[data-status]');if(status){setStatus(status.dataset.id,status.dataset.status);return;}
 const jump=e.target.closest('[data-jump]');if(jump){jumpToCard(jump.dataset.jump);return;}
 const preview=e.target.closest('[data-preview]');if(preview){openPrompt(preview.dataset.preview);return;}
 const copy=e.target.closest('[data-copy]');if(copy){openPrompt(copy.dataset.copy,true);return;}
 if(e.target.closest('#modal-copy')){copyText(document.getElementById('prompt-modal-text').value);return;}
 const review=e.target.closest('button[data-review][data-id]');if(review){showReview(review.dataset.id,review.dataset.review);return;}
 const commit=e.target.closest('[data-commit]');if(commit){inspectCommit(commit.dataset.commit);return;}
 if(e.target.closest('[data-clear]')){state.filter='all';state.search='';renderPanelHeader();renderCards();return;}
 if(e.target.closest('#focus-next')){const next=STEPS.find(s=>recordFor(s.id).status==='progress')||STEPS.find(s=>recordFor(s.id).status==='todo');if(next)jumpToCard(next.id);return;}
 if(e.target.closest('#export-progress')){exportBackup();return;}
 if(e.target.closest('#import-progress')){document.getElementById('import-file').click();return;}
 if(e.target.closest('#reset-progress')){if(confirm('Reset all progress statuses and checklists? Historical events and review decisions remain in the audit trail.'))writeAction('/api/reset',{});return;}
 if(e.target.closest('#refresh-repo')){pendingConflict=null;dirtyNotes.clear();clearBanner();refreshRepository(true).then(()=>notify('Loaded latest repository state')).catch(()=>{});return;}
 if(e.target.closest('#retry-change')){const conflict=pendingConflict;if(!conflict)return;pendingConflict=null;dirtyNotes.clear();clearBanner();refreshRepository(true).then(()=>writeAction(conflict.endpoint,conflict.payload)).catch(()=>{});return;}
 if(e.target.closest('#modal-close')){document.getElementById('prompt-dialog').close();return;}
 if(e.target.closest('#commit-close')){document.getElementById('commit-dialog').close();return;}
 if(e.target.closest('#review-cancel')){document.getElementById('review-dialog').close();return;}
}
document.addEventListener('click',handleClick);
document.addEventListener('change',e=>{
 if(e.target.matches('input[data-check]'))toggleCheck(e.target.dataset.check,e.target.dataset.item,e.target.checked);
 if(e.target.id==='mobile-phase'){state.phase=e.target.value;state.filter='all';state.search='';state.open=STEPS.find(s=>state.phase==='all'||s.phase===state.phase)?.id;renderAll();}
});
document.addEventListener('input',e=>{
 if(e.target.id==='search-input'){state.search=e.target.value;renderCards();}
 if(e.target.matches('textarea[data-notes]'))queueNote(e.target.dataset.notes,e.target.value);
});
document.getElementById('import-file').addEventListener('change',async e=>{await importBackup(e.target.files?.[0]);e.target.value='';});
document.getElementById('review-form').addEventListener('submit',confirmReview);
for(const name of ['prompt-dialog','review-dialog','commit-dialog'])document.getElementById(name).addEventListener('click',e=>{if(e.target===e.currentTarget)e.currentTarget.close();});
async function start(){try{applySnapshot(await getState());const events=new EventSource('/api/events');events.addEventListener('change',()=>refreshRepository().catch(()=>{}));events.addEventListener('error',()=>{ /* fallback poll continues */});setInterval(()=>refreshRepository().catch(()=>{}),2500);}catch(e){setBanner('Unable to load repository dashboard: '+e.message);}}
start();
