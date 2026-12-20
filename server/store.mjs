import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash,randomBytes} from 'node:crypto';
import {validateRoadmap,validateProgress,validatePatch,validateReview,ensureDoneEvidence,InvalidData} from './validation.mjs';
const sha=raw=>createHash('sha256').update(raw).digest('hex');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export class Conflict extends Error{constructor(message,latest){super(message);this.name='Conflict';this.status=409;this.latest=latest;}}
export function createStore(root){
 const dir=path.join(root,'dashboard'),progressFile=path.join(dir,'progress.json'),roadmapFile=path.join(dir,'roadmap.json'),lockFile=path.join(dir,'progress.json.lock');
 function snapshot(){
  let roadmap,progress,raw,roadmapRaw;
  try{roadmapRaw=fs.readFileSync(roadmapFile,'utf8');roadmap=validateRoadmap(JSON.parse(roadmapRaw));raw=fs.readFileSync(progressFile,'utf8');progress=validateProgress(JSON.parse(raw),roadmap)}
  catch(e){if(e instanceof InvalidData)throw e;throw new InvalidData('Repository files unreadable or invalid: '+e.message,503)}
  return {roadmap,progress,revision:progress.revision,hash:sha(raw),roadmapHash:sha(roadmapRaw)};
 }
 async function withLock(fn){
  let fd;
  for(let i=0;i<160;i++){
   try{fd=fs.openSync(lockFile,'wx',0o600);fs.writeSync(fd,`${process.pid}\n${new Date().toISOString()}\n`);break}
   catch(e){if(e.code!=='EEXIST')throw e;
    try{const st=fs.statSync(lockFile);if(Date.now()-st.mtimeMs>30000){fs.unlinkSync(lockFile);continue}}catch{}
    await wait(25);
   }
  }
  if(fd===undefined)throw new InvalidData('Progress file is locked by another process. Retry shortly.',503);
  try{return await fn()}finally{try{fs.closeSync(fd)}catch{}try{fs.unlinkSync(lockFile)}catch{}}
 }
 function atomicWrite(file,obj){
  const tmp=path.join(path.dirname(file),`.${path.basename(file)}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`);
  let fd;
  try{
   fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,JSON.stringify(obj,null,2)+'\n','utf8');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
   fs.renameSync(tmp,file);
   try{const df=fs.openSync(path.dirname(file),'r');fs.fsyncSync(df);fs.closeSync(df)}catch{};
  }finally{if(fd!==undefined)try{fs.closeSync(fd)}catch{}try{fs.unlinkSync(tmp)}catch{}}
 }
 function addHistory(rec,{actor,action,message='',previousStatus,previousReview}){
  rec.history.push({at:new Date().toISOString(),actor,action,message,previousStatus,previousReview,commitRef:rec.commitRef||''});
 }
 async function modify({expectedRevision,expectedHash,taskId,patch,actor='human',review,reason=''}){
  return withLock(()=>{
   const latest=snapshot();
   if(!Number.isSafeInteger(expectedRevision)||typeof expectedHash!=='string')throw new InvalidData('Expected revision and SHA-256 hash are required');
   if(expectedRevision!==latest.revision||expectedHash!==latest.hash)throw new Conflict('The repository changed after you loaded this task. Refresh to see the latest version, then explicitly retry your edit.',{revision:latest.revision,hash:latest.hash});
   const step=latest.roadmap.steps.find(x=>x.id===taskId);
   if(!step)throw new InvalidData('Unknown task ID');
   const rec=latest.progress.records[taskId];
   const previousStatus=rec.status,previousReview=rec.humanReview;
   if(actor==='review'){
    validateReview(review,reason);
    if(review==='approved'&&rec.status!=='done')throw new InvalidData('Only an implemented (Done) task may be approved');
    if(review==='approved')ensureDoneEvidence(rec,step);
    rec.humanReview=review;
    addHistory(rec,{actor:'human',action:'review:'+review,message:reason,previousStatus,previousReview});
   }else{
    validatePatch(patch,step,actor);
    if(patch.checks)rec.checks={...rec.checks,...patch.checks};
    if(patch.status==='done')for(const t of step.tasks)rec.checks[t.id]=true;
    if(patch.status==='todo')for(const t of step.tasks)rec.checks[t.id]=false;
    for(const key of ['status','notes','summary','filesChanged','tests','issues','commitRef'])if(Object.hasOwn(patch,key))rec[key]=patch[key];
    if(patch.checks&&!Object.hasOwn(patch,'status')){
     const checked=step.tasks.filter(t=>rec.checks[t.id]===true).length;
     rec.status=(checked===step.tasks.length&&step.tasks.length>0&&rec.summary&&rec.tests.some(t=>t.result==='passed')&&rec.commitRef&&rec.filesChanged.length)?'done':checked>0?'progress':rec.status==='done'?'progress':rec.status;
    }
    ensureDoneEvidence(rec,step);
    // Any implementation edit invalidates an earlier approval, but preserves the historic approval event.
    const material=Object.keys(patch).some(k=>k!=='notes');
    if(material&&rec.humanReview!=='pending')rec.humanReview='pending';
    addHistory(rec,{actor,action:'task_update',message:Object.keys(patch).join(', '),previousStatus,previousReview});
   }
   latest.progress.revision++;
   latest.progress.updatedAt=new Date().toISOString();
   validateProgress(latest.progress,latest.roadmap);
   atomicWrite(progressFile,latest.progress);
   return snapshot();
  });
 }
 async function reset({expectedRevision,expectedHash}){
  return withLock(()=>{
   const latest=snapshot();
   if(expectedRevision!==latest.revision||expectedHash!==latest.hash)throw new Conflict('Repository changed before reset. Refresh and retry.',{revision:latest.revision,hash:latest.hash});
   for(const rec of Object.values(latest.progress.records)){
    const previousStatus=rec.status,previousReview=rec.humanReview;
    rec.status='todo';rec.checks={};rec.humanReview='pending';
    addHistory(rec,{actor:'human',action:'reset_progress',message:'Status and checks reset by user; prior evidence and review history preserved',previousStatus,previousReview});
   }
   latest.progress.revision++;latest.progress.updatedAt=new Date().toISOString();
   validateProgress(latest.progress,latest.roadmap);atomicWrite(progressFile,latest.progress);
   return snapshot();
  });
 }
 async function importBackup({expectedRevision,expectedHash,backup}){
  return withLock(()=>{
   const latest=snapshot();
   if(expectedRevision!==latest.revision||expectedHash!==latest.hash)throw new Conflict('Repository changed before import. Refresh and retry.',{revision:latest.revision,hash:latest.hash});
   if(!backup||backup.schemaVersion!==1||!backup.records)throw new InvalidData('Import must be a progress.json schemaVersion 1 document');
   validateProgress(backup,latest.roadmap);
   for(const step of latest.roadmap.steps){
    const current=latest.progress.records[step.id],incoming=backup.records[step.id];
    ensureDoneEvidence(incoming,step);
    // preserve existing history, including reviews; import cannot erase local audit trail.
    const known=new Set(current.history.map(h=>JSON.stringify(h)));
    incoming.history=[...current.history,...incoming.history.filter(h=>!known.has(JSON.stringify(h)))];
    addHistory(incoming,{actor:'human',action:'import_backup',message:'Human imported a repository progress snapshot',previousStatus:current.status,previousReview:current.humanReview});
   }
   backup.revision=latest.revision+1;backup.updatedAt=new Date().toISOString();
   validateProgress(backup,latest.roadmap);atomicWrite(progressFile,backup);
   return snapshot();
  });
 }
 return {snapshot,modify,reset,importBackup,withLock,progressFile,roadmapFile};
}
