export class InvalidData extends Error { constructor(message, status=422){super(message);this.name='InvalidData';this.status=status;} }
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const str=(x,max=12000)=>typeof x==='string'&&x.length<=max;
const relpath=x=>str(x,300)&&x.length>0&&!x.startsWith('/')&&!x.startsWith('\\')&&!/^[A-Za-z]:/.test(x)&&!x.split(/[\\/]/).includes('..')&&!/[\r\n\0]/.test(x);
const statuses=new Set(['todo','progress','done']);
const reviews=new Set(['pending','approved','changes_requested']);
const results=new Set(['passed','failed','not_run']);
function fail(message){throw new InvalidData(message)}
export function validateRoadmap(data){
 if(!plain(data)||data.schemaVersion!==1||!plain(data.project)||!Array.isArray(data.phases)||!Array.isArray(data.steps)||!data.steps.length||data.steps.length>500)fail('Invalid roadmap schema');
 const ids=new Set(), phaseIds=new Set();
 for(const p of data.phases){if(!plain(p)||!str(p.id,80)||!str(p.name,120)||phaseIds.has(p.id))fail('Invalid roadmap phase');phaseIds.add(p.id)}
 for(const s of data.steps){if(!plain(s)||!str(s.id,80)||!str(s.title,180)||!str(s.brief,10000)||!str(s.phase,80)||!phaseIds.has(s.phase)||ids.has(s.id)||!Array.isArray(s.tasks)||s.tasks.length>80||!Array.isArray(s.dependencies))fail('Invalid roadmap step');ids.add(s.id);const subIds=new Set();for(const t of s.tasks){if(!plain(t)||!str(t.id,120)||!str(t.text,1500)||subIds.has(t.id))fail('Invalid acceptance item');subIds.add(t.id)}}
 for(const s of data.steps)for(const d of s.dependencies)if(!ids.has(d)||d===s.id)fail('Invalid roadmap dependency');
 return data;
}
export function validateRecord(rec,step){
 if(!plain(rec)||!statuses.has(rec.status)||!reviews.has(rec.humanReview)||!plain(rec.checks)||!str(rec.notes)||!str(rec.summary,20000)||!Array.isArray(rec.filesChanged)||rec.filesChanged.length>200||!rec.filesChanged.every(relpath)||!str(rec.commitRef,180)||!Array.isArray(rec.tests)||rec.tests.length>120||!Array.isArray(rec.issues)||rec.issues.length>120||!rec.issues.every(x=>str(x,2000))||!Array.isArray(rec.history)||rec.history.length>10000)fail(`Invalid progress record for ${step.id}`);
 for(const [k,v] of Object.entries(rec.checks))if(!step.tasks.some(t=>t.id===k)||typeof v!=='boolean')fail(`Invalid checklist item ${k}`);
 for(const t of rec.tests)if(!plain(t)||!str(t.name,200)||!t.name||!results.has(t.result)||!str(t.details??'',2000))fail('Invalid test evidence');
 for(const h of rec.history){if(!plain(h)||!str(h.at,40)||!str(h.actor,30)||!str(h.action,50)||!str(h.message??'',3000)||!str(h.commitRef??'',180))fail('Invalid history entry')}
 return rec;
}
export function validateProgress(data,roadmap){
 if(!plain(data)||data.schemaVersion!==1||!Number.isSafeInteger(data.revision)||data.revision<0||!(data.updatedAt===null||str(data.updatedAt,40))||!plain(data.records))fail('Invalid progress document');
 const ids=new Set(roadmap.steps.map(s=>s.id));
 for(const k of Object.keys(data.records))if(!ids.has(k))fail('Unknown task ID in progress: '+k);
 for(const step of roadmap.steps){if(!plain(data.records[step.id]))fail('Missing task record: '+step.id);validateRecord(data.records[step.id],step)}
 return data;
}
export function validatePatch(patch,step,actor){
 if(!plain(patch))fail('Patch must be a JSON object');
 const allow=actor==='agent'?['status','checks','notes','summary','filesChanged','tests','issues','commitRef']:['status','checks','notes'];
 if(!Object.keys(patch).length||Object.keys(patch).some(k=>!allow.includes(k)))fail('Forbidden or unsupported task update fields (humanReview can only be changed by human review endpoint)');
 if('status'in patch&&!statuses.has(patch.status))fail('Invalid status');
 if('notes'in patch&&!str(patch.notes))fail('Invalid notes');
 if('summary'in patch&&!str(patch.summary,20000))fail('Invalid summary');
 if('commitRef'in patch&&!str(patch.commitRef,180))fail('Invalid commit reference');
 if('filesChanged'in patch&&(!Array.isArray(patch.filesChanged)||patch.filesChanged.length>200||!patch.filesChanged.every(relpath)))fail('Invalid changed-files list');
 if('issues'in patch&&(!Array.isArray(patch.issues)||patch.issues.length>120||!patch.issues.every(x=>str(x,2000))))fail('Invalid issues list');
 if('tests'in patch&&(!Array.isArray(patch.tests)||patch.tests.length>120||patch.tests.some(t=>!plain(t)||!str(t.name,200)||!t.name||!results.has(t.result)||!str(t.details??'',2000))))fail('Invalid verification results');
 if('checks'in patch){if(!plain(patch.checks)||Object.entries(patch.checks).some(([k,v])=>!step.tasks.some(t=>t.id===k)||typeof v!=='boolean'))fail('Invalid checklist patch')}
 return patch;
}
export function ensureDoneEvidence(record,step){
 if(record.status!=='done')return;
 if(!step.tasks.every(t=>record.checks[t.id]===true))fail('All acceptance checks must be verified before marking Done');
 if(!record.summary.trim()||!record.filesChanged.length||!record.commitRef.trim()||!record.tests.some(t=>t.result==='passed')||record.tests.some(t=>t.result==='failed'))fail('Done requires summary, changed files, commit marker, at least one passed verification and no failed verification');
}
export function validateReview(review,reason){if(!reviews.has(review))fail('Invalid review status');if(!str(reason??'',3000))fail('Invalid review note');if(review==='changes_requested'&&!String(reason??'').trim())fail('Changes requested requires an explanatory note')}
