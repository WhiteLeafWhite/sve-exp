import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {play,root} from './match.mjs';
import {measure} from './metrics.mjs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {gzipSync} from 'node:zlib';

if(isMainThread){
 const workers=new Map();
 process.on('disconnect',()=>process.exit());
 process.on('message',({slot,job})=>{
   if(!workers.has(slot)){
      const w=new Worker(new URL(import.meta.url));
      w.on('message',reply=>process.send({slot,...reply}));
      w.on('error',e=>process.send({slot,error:e.stack}));
      workers.set(slot,w);
   }
   workers.get(slot).postMessage(job);
 });
}else{
 parentPort.on('message',async job=>{
  try{
    const policy=side=>import(pathToFileURL(join(root,'frozen',job[side]+'.mjs')).href);
    const A=await policy('policyA'), B=job.phase==='bot'?null:await policy('policyB');
    const t=Date.now();
    const result=play(job,A,B,measure);
    const dir=join(root,'results',String(job.round).padStart(2,'0'),job.phase);
    mkdirSync(dir,{recursive:true});
    const f=join(dir,String(job.game).padStart(3,'0')+'.json.gz');
    writeFileSync(f+'.tmp',gzipSync(JSON.stringify(result)));
    renameSync(f+'.tmp',f);
    parentPort.postMessage({i:job.game,ms:Date.now()-t});
  }catch(e){parentPort.postMessage({error:String(e.stack)+' '+JSON.stringify(job)})}
 });
}
