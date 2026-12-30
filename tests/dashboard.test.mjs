import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createApp} from '../server/app.mjs';
import {createStore} from '../server/store.mjs';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
function fixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fieldnotes-'));
 fs.mkdirSync(path.join(root,'dashboard'));
 for(const n of ['roadmap.json','progress.json','dashboard.js','dashboard.css','index.html'])fs.copyFileSync(path.join(source,'dashboard',n),path.join(root,'dashboard',n));
 for(const n of ['ARCHITECTURE.md','DESIGN.md','AGENTS.md'])fs.copyFileSync(path.join(source,n),path.join(root,n));
 return root;
}
async function boot(root){
 const {server,reviewKey,store}=createApp(root);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base=`http://127.0.0.1:${server.address().port}`;
 return {base,reviewKey,store,close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections?.()})};
}
async function get(base,uri='/api/state'){const r=await fetch(base+uri);return {status:r.status,data:await r.json()}}
async function send(base,uri,method,body,key){const r=await fetch(base+uri,{method,headers:{'Content-Type':'application/json',...(key?{'X-Human-Review-Key':key}:{})},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}}
const args=(s,taskId,patch)=>({expectedRevision:s.revision,expectedHash:s.hash,taskId,patch});
function agentDone(s,id='arch-audit'){
 const step=s.roadmap.steps.find(x=>x.id===id);
 return {status:'done',checks:Object.fromEntries(step.tasks.map(t=>[t.id,true])),summary:'Implemented and verified file-backed changes.',filesChanged:['index.html','dashboard/progress.json'],commitRef:`task:${id}`,tests:[{name:'node --test',result:'passed',details:'Test executed successfully'}],issues:[]};
}
function cleanup(root){try{fs.rmSync(root,{recursive:true,force:true})}catch{}}

test('serves dashboard assets and validated repository roadmap/progress; no localStorage authority',async t=>{
 const root=fixture();const app=await boot(root);t.after(async()=>{await app.close();cleanup(root)});
 for(const uri of ['/dashboard/','/dashboard/dashboard.css','/dashboard/dashboard.js']){const r=await fetch(app.base+uri);assert.equal(r.status,200);assert.ok((await r.text()).length>500)}
 const {data,status}=await get(app.base);assert.equal(status,200);assert.equal(data.roadmap.steps.length,27);assert.equal(Object.keys(data.progress.records).length,27);assert.equal(data.revision,0);
 const js=fs.readFileSync(path.join(root,'dashboard/dashboard.js'),'utf8');assert.equal(js.includes('localStorage.'),false);assert.equal(js.includes('EventSource'),true);
});

test('human task edits use atomic repository writes and persist across server restart',async t=>{
 const root=fixture();let app=await boot(root);
 const s=(await get(app.base)).data;
 const updated=await send(app.base,'/api/task','PATCH',args(s,'arch-audit',{notes:'Decision: preserve baseline; zero dependencies'}));
 assert.equal(updated.status,200);assert.equal(updated.data.progress.records['arch-audit'].notes,'Decision: preserve baseline; zero dependencies');
 assert.equal(updated.data.revision,1);
 assert.equal(fs.existsSync(path.join(root,'dashboard/progress.json.lock')),false);
 assert.deepEqual(fs.readdirSync(path.join(root,'dashboard')).filter(n=>n.endsWith('.tmp')),[]);
 await app.close();app=await boot(root);t.after(async()=>{await app.close();cleanup(root)});
 const reloaded=(await get(app.base)).data;assert.equal(reloaded.revision,1);assert.equal(reloaded.progress.records['arch-audit'].notes,'Decision: preserve baseline; zero dependencies');
});

test('rejects stale/concurrent edits instead of silently losing updates',async t=>{
 const root=fixture(),app=await boot(root);t.after(async()=>{await app.close();cleanup(root)});
 const s=(await get(app.base)).data;
 const changes=await Promise.all([
  send(app.base,'/api/task','PATCH',args(s,'arch-audit',{notes:'Agent A'})),
  send(app.base,'/api/task','PATCH',args(s,'arch-audit',{notes:'Agent B'}))
 ]);
 assert.deepEqual(changes.map(x=>x.status).sort(),[200,409]);
 const latest=(await get(app.base)).data;assert.equal(latest.revision,1);assert.ok(['Agent A','Agent B'].includes(latest.progress.records['arch-audit'].notes));
 assert.equal(latest.progress.records['arch-audit'].history.length,1);
 const sameRevNewHash=await send(app.base,'/api/task','PATCH',{...args(latest,'arch-audit',{notes:'stale hash'}),expectedHash:s.hash});
 assert.equal(sameRevNewHash.status,409);
});

test('external atomic edits are visible in API and streamed via SSE',async t=>{
 const root=fixture(),app=await boot(root);t.after(async()=>{await app.close();cleanup(root)});
 const raw=fs.readFileSync(path.join(root,'dashboard/progress.json'),'utf8');const doc=JSON.parse(raw);
 const old=(await get(app.base)).data;
 const text='Changed outside the browser';doc.records['arch-audit'].notes=text;
 const tmp=path.join(root,'dashboard','.progress.external.tmp');fs.writeFileSync(tmp,JSON.stringify(doc,null,2)+'\n');fs.renameSync(tmp,path.join(root,'dashboard/progress.json'));
 const updated=(await get(app.base)).data;assert.equal(updated.progress.records['arch-audit'].notes,text);assert.notEqual(updated.hash,old.hash);
 const stale=await send(app.base,'/api/task','PATCH',args(old,'arch-audit',{notes:'do not overwrite'}));assert.equal(stale.status,409);
 const ac=new AbortController();const response=await fetch(app.base+'/api/events',{signal:ac.signal});assert.equal(response.status,200);const reader=response.body.getReader();const first=await reader.read();assert.match(new TextDecoder().decode(first.value),/event: ready/);ac.abort();
});

test('human review requires a non-repository key, is independent and stays audit logged',async t=>{
 const root=fixture(),app=await boot(root);t.after(async()=>{await app.close();cleanup(root)});
 let s=(await get(app.base)).data;
 const unqualified=await send(app.base,'/api/review','POST',{expectedRevision:s.revision,expectedHash:s.hash,taskId:'arch-audit',review:'approved'});assert.equal(unqualified.status,403);
 const early=await send(app.base,'/api/review','POST',{expectedRevision:s.revision,expectedHash:s.hash,taskId:'arch-audit',review:'approved'},app.reviewKey);assert.equal(early.status,422);
 const agent=await app.store.modify({...args(s,'arch-audit',agentDone(s)),actor:'agent'});s=agent;
 assert.equal(s.progress.records['arch-audit'].status,'done');assert.equal(s.progress.records['arch-audit'].humanReview,'pending');
 const forbidden=await send(app.base,'/api/task','PATCH',args(s,'arch-audit',{humanReview:'approved'}));assert.equal(forbidden.status,422);
 await assert.rejects(app.store.modify({...args(s,'arch-audit',{humanReview:'approved'}),actor:'agent'}),/Forbidden/);
 const approved=await send(app.base,'/api/review','POST',{expectedRevision:s.revision,expectedHash:s.hash,taskId:'arch-audit',review:'approved',reason:'Inspected implementation and test output'},app.reviewKey);
 assert.equal(approved.status,200);s=approved.data;assert.equal(s.progress.records['arch-audit'].humanReview,'approved');
 assert.equal(s.progress.records['arch-audit'].history.at(-1).action,'review:approved');
 const reopened=await app.store.modify({...args(s,'arch-audit',{status:'progress',summary:'New change after approval'}),actor:'agent'});
 assert.equal(reopened.progress.records['arch-audit'].humanReview,'pending');
 assert.ok(reopened.progress.records['arch-audit'].history.some(h=>h.action==='review:approved'));
 const requested=await send(app.base,'/api/review','POST',{expectedRevision:reopened.revision,expectedHash:reopened.hash,taskId:'arch-audit',review:'changes_requested',reason:'Fix keyboard focus states'},app.reviewKey);
 assert.equal(requested.status,200);assert.equal(requested.data.progress.records['arch-audit'].humanReview,'changes_requested');
});

test('rejects invalid JSON, unverified Done, malformed records, invalid paths and restores safely',async t=>{
 const root=fixture(),app=await boot(root);t.after(async()=>{await app.close();cleanup(root)});
 const s=(await get(app.base)).data;
 const unverified=await send(app.base,'/api/task','PATCH',args(s,'arch-audit',{status:'done'}));assert.equal(unverified.status,422);
 const traversal=await app.store.modify({...args(s,'arch-audit',{filesChanged:['../../secret.txt']}),actor:'agent'}).then(()=>null,e=>e);
 assert.equal(traversal.status,422);
 const badReview=await send(app.base,'/api/review','POST',{expectedRevision:s.revision,expectedHash:s.hash,taskId:'arch-audit',review:'changes_requested',reason:''},app.reviewKey);assert.equal(badReview.status,422);
 const malformed=await fetch(app.base+'/api/task',{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{invalid'});assert.equal(malformed.status,400);
 const invalid=await send(app.base,'/api/task','PATCH',{...args(s,'arch-audit',{checks:{unknown:true}})});assert.equal(invalid.status,422);
 const file=path.join(root,'dashboard/progress.json');const original=fs.readFileSync(file,'utf8');fs.writeFileSync(file,'{broken');
 const broken=await get(app.base);assert.equal(broken.status,503);fs.writeFileSync(file,original);
 assert.equal((await get(app.base)).status,200);
});

test('context-aware prompts derive true docs, dependencies, issues and acceptance IDs',async t=>{
 const root=fixture(),app=await boot(root);t.after(async()=>{await app.close();cleanup(root)});
 const response=await get(app.base,'/api/context?taskId=layout-header');assert.equal(response.status,200);
 const context=response.data;assert.equal(context.task.title,'Header / responsive navigation');assert.ok(context.dependencies.some(d=>d.step.id==='layout-document'));
 assert.match(context.architecture,/Fieldnotes/);assert.match(context.design,/Galley Workbench/);assert.match(context.agents,/Mandatory instructions/);
 assert.ok(context.task.tasks.every(t=>t.id&&t.text));
 const missing=await get(app.base,'/api/context?taskId=__NOPE__');assert.equal(missing.status,422);
});

test('import and reset require human key, preserve history and reject stale import',async t=>{
 const root=fixture(),app=await boot(root);t.after(async()=>{await app.close();cleanup(root)});
 let s=(await get(app.base)).data;
 const good=await send(app.base,'/api/task','PATCH',args(s,'arch-audit',{notes:'Original user note'}));assert.equal(good.status,200);s=good.data;
 const old=JSON.parse(JSON.stringify(s.progress));
 const rejectReset=await send(app.base,'/api/reset','POST',{expectedRevision:s.revision,expectedHash:s.hash});assert.equal(rejectReset.status,403);
 const reset=await send(app.base,'/api/reset','POST',{expectedRevision:s.revision,expectedHash:s.hash},app.reviewKey);assert.equal(reset.status,200);s=reset.data;
 assert.ok(s.progress.records['arch-audit'].history.some(h=>h.action==='reset_progress'));
 const stale=await send(app.base,'/api/import','POST',{expectedRevision:1,expectedHash:good.data.hash,backup:old},app.reviewKey);assert.equal(stale.status,409);
 const restored=await send(app.base,'/api/import','POST',{expectedRevision:s.revision,expectedHash:s.hash,backup:old},app.reviewKey);assert.equal(restored.status,200);
 assert.equal(restored.data.progress.records['arch-audit'].notes,'Original user note');
 assert.ok(restored.data.progress.records['arch-audit'].history.some(h=>h.action==='reset_progress'));
 assert.ok(restored.data.progress.records['arch-audit'].history.some(h=>h.action==='import_backup'));
});

test('agent CLI updates the same file using optimistic concurrency and rejects self-approval',async t=>{
 const root=fixture();const {execFileSync,spawnSync}=await import('node:child_process');
 const serverRoot=path.join(root,'server'),scriptRoot=path.join(root,'scripts');fs.mkdirSync(serverRoot);fs.mkdirSync(scriptRoot);
 for(const f of ['store.mjs','validation.mjs'])fs.copyFileSync(path.join(source,'server',f),path.join(serverRoot,f));
 fs.copyFileSync(path.join(source,'scripts/agent-update.mjs'),path.join(scriptRoot,'agent-update.mjs'));
 fs.writeFileSync(path.join(root,'package.json'),'{"type":"module"}\n');
 t.after(()=>cleanup(root));
 const cli=path.join(scriptRoot,'agent-update.mjs');
 const snapshot=JSON.parse(execFileSync(process.execPath,[cli,'--snapshot'],{encoding:'utf8'}));assert.equal(snapshot.revision,0);
 const s=createStore(root).snapshot();
 const patch=agentDone(s);
 const patchFile=path.join(root,'agent-patch.json');fs.writeFileSync(patchFile,JSON.stringify(patch));
 const changed=JSON.parse(execFileSync(process.execPath,[cli,'--task','arch-audit','--patch-file',patchFile,'--revision',String(snapshot.revision),'--hash',snapshot.hash],{encoding:'utf8'}));
 assert.equal(changed.status,'done');assert.equal(changed.review,'pending');
 assert.equal(createStore(root).snapshot().progress.records['arch-audit'].commitRef,'task:arch-audit');
 const stale=spawnSync(process.execPath,[cli,'--task','arch-audit','--patch-file',patchFile,'--revision','0','--hash',snapshot.hash],{encoding:'utf8'});
 assert.notEqual(stale.status,0);assert.match(stale.stderr,/CONFLICT/);
 fs.writeFileSync(patchFile,JSON.stringify({humanReview:'approved'}));
 const selfApproval=spawnSync(process.execPath,[cli,'--task','arch-audit','--patch-file',patchFile,'--revision','1','--hash',changed.hash],{encoding:'utf8'});
 assert.notEqual(selfApproval.status,0);assert.match(selfApproval.stderr,/Forbidden/);
});

test('external file atomic rename triggers a live SSE change event',async t=>{
 const root=fixture(),app=await boot(root);t.after(async()=>{await app.close();cleanup(root)});
 const abort=new AbortController(),response=await fetch(app.base+'/api/events',{signal:abort.signal});
 assert.equal(response.status,200);const reader=response.body.getReader();await reader.read();
 const sourceDoc=JSON.parse(fs.readFileSync(path.join(root,'dashboard/progress.json'),'utf8'));
 sourceDoc.records['arch-audit'].notes='External AI edit, atomic rename';
 const tmp=path.join(root,'dashboard','.incoming.tmp');fs.writeFileSync(tmp,JSON.stringify(sourceDoc));fs.renameSync(tmp,path.join(root,'dashboard/progress.json'));
 let event='';const timeout=setTimeout(()=>abort.abort(),2400);
 try{while(!event.includes('event: change')){const piece=await reader.read();if(piece.done)break;event+=new TextDecoder().decode(piece.value)}}finally{clearTimeout(timeout);abort.abort()}
 assert.match(event,/event: change/);
});
