#!/usr/bin/env node
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath}from 'node:url';import {createStore}from '../server/store.mjs';
const args=process.argv.slice(2);const val=k=>{const i=args.indexOf(k);return i<0?undefined:args[i+1]};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');const store=createStore(root);
try{
 if(args.includes('--snapshot')){
  const s=store.snapshot();console.log(JSON.stringify({revision:s.revision,hash:s.hash,taskIds:s.roadmap.steps.map(t=>t.id)},null,2));
 }else{
  const taskId=val('--task'),input=val('--patch-file'),expectedRevision=Number(val('--revision')),expectedHash=val('--hash');
  if(!taskId||!input||!expectedHash||!Number.isInteger(expectedRevision))throw Error('Usage: node scripts/agent-update.mjs --task <id> --patch-file <path.json> --revision <n> --hash <sha256>. Run --snapshot first.');
  const patch=JSON.parse(fs.readFileSync(path.resolve(input),'utf8'));
  const s=await store.modify({taskId,patch,expectedRevision,expectedHash,actor:'agent'});
  console.log(JSON.stringify({taskId,revision:s.revision,hash:s.hash,status:s.progress.records[taskId].status,review:s.progress.records[taskId].humanReview},null,2));
 }
}catch(e){console.error(e.status===409?`CONFLICT: ${e.message}`:`ERROR: ${e.message}`);process.exitCode=1}
