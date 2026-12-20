import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createStore} from './store.mjs';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {InvalidData} from './validation.mjs';
const json=(res,status,body,headers={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(JSON.stringify(body))};
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
function doc(root,name){try{return fs.readFileSync(path.join(root,name),'utf8').slice(0,18000)}catch{return `[${name} is absent from the repository. Do not assume its contents.]`}}
function git(root,args){try{return execFileSync('git',args,{cwd:root,encoding:'utf8',timeout:2500,stdio:['ignore','pipe','ignore']}).trim()}catch{return null}}
function commitInfo(root,rec,taskId){
 const ref=(rec?.commitRef||'').trim();
 if(!ref)return {found:false,ref:'',message:'No commit reference recorded'};
 let hash;
 if(/^([0-9a-f]{7,40})$/i.test(ref))hash=git(root,['rev-parse','--verify',ref+'^{commit}']);
 else if(ref===`task:${taskId}`)hash=git(root,['log','-1','--format=%H','--fixed-strings','--grep',`Task-ID: ${taskId}`]);
 if(!hash||!/^[0-9a-f]{40}$/i.test(hash))return {found:false,ref,message:'Commit not found locally. Verify the referenced commit has been made and the repository contains its history.'};
 const subject=git(root,['log','-1','--format=%s',hash])||'';
 const stats=(git(root,['show','--no-ext-diff','--format=','--stat',hash])||'').slice(0,7000);
 const diffPreview=(git(root,['show','--no-ext-diff','--format=','--unified=2',hash])||'').slice(0,26000);
 const remote=git(root,['remote','get-url','origin'])||'';
 let link=null;
 const match=remote.match(/(?:github\.com[:/])([\w.-]+\/[\w.-]+?)(?:\.git)?$/i);
 if(match)link=`https://github.com/${match[1]}/commit/${hash}`;
 return {found:true,ref,hash,subject,link,stats,diffPreview};
}
async function readBody(req){
 const chunks=[];let total=0;
 for await(const chunk of req){total+=chunk.length;if(total>500000)throw new InvalidData('Request exceeds 500KB',413);chunks.push(chunk)}
 let data;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw new InvalidData('Malformed JSON request',400)}
 if(!data||Array.isArray(data)||typeof data!=='object')throw new InvalidData('Request body must be an object',400);
 return data;
}
export function createApp(root,{reviewKey=randomBytes(18).toString('base64url')}={}){
 const store=createStore(root);
 const authorizeHuman=req=>{
  const provided=req.headers['x-human-review-key'];
  if(typeof provided!=='string'||provided.length!==reviewKey.length||!timingSafeEqual(Buffer.from(provided),Buffer.from(reviewKey)))throw new InvalidData('Human review key required or incorrect. Copy the key from the local server terminal.',403);
 };
 const subscribers=new Set();
 let lastFingerprint='';
 const notify=()=>{let value;try{const s=store.snapshot();value=s.hash+':'+s.roadmapHash}catch{value='invalid'}if(value===lastFingerprint)return;lastFingerprint=value;for(const res of subscribers)try{res.write('event: change\ndata: {}\n\n')}catch{subscribers.delete(res)}};
 const watch=fs.watch(path.join(root,'dashboard'),{persistent:false},(_event,name)=>{if(['roadmap.json','progress.json'].includes(name))notify()});
 const interval=setInterval(notify,1500);interval.unref();
 const server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://localhost');
  try{
   // UI only listens on loopback; reject cross-origin browser writes.
   if(['POST','PATCH','PUT','DELETE'].includes(req.method)){
    if(req.headers.origin){const origin=new URL(req.headers.origin);if(!['localhost','127.0.0.1','[::1]'].includes(origin.hostname))throw new InvalidData('Cross-origin modification forbidden',403)}
    if(req.headers['sec-fetch-site']==='cross-site')throw new InvalidData('Cross-site modification forbidden',403);
    if(!(req.headers['content-type']||'').startsWith('application/json'))throw new InvalidData('Content-Type must be application/json',415);
   }
   if(req.method==='GET'&&u.pathname==='/'){res.writeHead(302,{Location:'/dashboard/'});res.end();return}
   if(req.method==='GET'&&u.pathname==='/api/state'){
    const s=store.snapshot();json(res,200,s);return;
   }
   if(req.method==='GET'&&u.pathname==='/api/context'){
    const s=store.snapshot();const id=u.searchParams.get('taskId');const step=s.roadmap.steps.find(x=>x.id===id);
    if(!step)throw new InvalidData('Unknown task');
    const deps=step.dependencies.map(key=>({step:s.roadmap.steps.find(x=>x.id===key),record:s.progress.records[key]}));
    json(res,200,{task:step,record:s.progress.records[id],dependencies:deps,architecture:doc(root,'ARCHITECTURE.md'),design:doc(root,'DESIGN.md'),agents:doc(root,'AGENTS.md'),revision:s.revision,hash:s.hash});return;
   }
   if(req.method==='GET'&&u.pathname==='/api/commit'){
    const s=store.snapshot();const id=u.searchParams.get('taskId');if(!s.progress.records[id])throw new InvalidData('Unknown task');json(res,200,commitInfo(root,s.progress.records[id],id));return;
   }
   if(req.method==='GET'&&u.pathname==='/api/events'){
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no','X-Content-Type-Options':'nosniff'});
    res.write('event: ready\ndata: {}\n\n');subscribers.add(res);
    const beat=setInterval(()=>{if(!res.destroyed)res.write(': heartbeat\n\n')},15000);
    req.on('close',()=>{clearInterval(beat);subscribers.delete(res)});return;
   }
   if(req.method==='POST'&&u.pathname==='/api/reset'){
    authorizeHuman(req);const b=await readBody(req);
    const s=await store.reset({expectedRevision:b.expectedRevision,expectedHash:b.expectedHash});notify();json(res,200,s);return;
   }
   if(req.method==='POST'&&u.pathname==='/api/import'){
    authorizeHuman(req);const b=await readBody(req);
    const s=await store.importBackup({expectedRevision:b.expectedRevision,expectedHash:b.expectedHash,backup:b.backup});notify();json(res,200,s);return;
   }
   if(req.method==='PATCH'&&u.pathname==='/api/task'){
    const b=await readBody(req);
    const s=await store.modify({expectedRevision:b.expectedRevision,expectedHash:b.expectedHash,taskId:b.taskId,patch:b.patch,actor:'human'});notify();json(res,200,s);return;
   }
   if(req.method==='POST'&&u.pathname==='/api/review'){
    authorizeHuman(req);const b=await readBody(req);
    const s=await store.modify({expectedRevision:b.expectedRevision,expectedHash:b.expectedHash,taskId:b.taskId,review:b.review,reason:b.reason||'',actor:'review'});notify();json(res,200,s);return;
   }
   const staticNames={'/dashboard/':'index.html','/dashboard/index.html':'index.html','/dashboard/dashboard.css':'dashboard.css','/dashboard/dashboard.js':'dashboard.js'};
   if(req.method==='GET'&&Object.hasOwn(staticNames,u.pathname)){
    const filename=staticNames[u.pathname],p=path.join(root,'dashboard',filename);
    const content=fs.readFileSync(p);res.writeHead(200,{'Content-Type':mime[path.extname(p)]||'application/octet-stream','Content-Length':content.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'"});res.end(content);return;
   }
   json(res,404,{error:'Not found'});
  }catch(e){json(res,e.status||500,{error:e.message||'Internal error',...(e.latest?{latest:e.latest}:{})})}
 });
 server.on('close',()=>{watch.close();clearInterval(interval);for(const res of subscribers)res.end();subscribers.clear()});
 return {server,store,reviewKey};
}
