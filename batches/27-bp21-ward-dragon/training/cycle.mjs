import {fork} from 'node:child_process';
import fs from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=dirname(fileURLToPath(import.meta.url)),p=(...a)=>join(root,...a),pad=x=>String(x).padStart(2,'0');
const N=Number(process.argv[2]||24);
assert(N>0&&N<=24);
const log=(...a)=>console.log(new Date().toISOString(),...a);
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const save=(f,v,locked=true)=>{
 const str=JSON.stringify(v,null,2)+'\n';
 if(locked&&fs.existsSync(f)){assert.equal(fs.readFileSync(f,'utf8'),str,f);return}
 fs.mkdirSync(dirname(f),{recursive:true});fs.writeFileSync(f+'.tmp',str);
 for(let attempt=0;;attempt++){
  try{fs.renameSync(f+'.tmp',f);break}
  catch(e){
   if(!['EPERM','EBUSY','EACCES'].includes(e.code)||attempt>=60)throw e;
   Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,50+attempt*5);
  }
 }
};
const freeze=name=>{
 const h=hash(p(name)),file=p('frozen',h+'.mjs');fs.mkdirSync(dirname(file),{recursive:true});
 if(!fs.existsSync(file))fs.copyFileSync(p(name),file);assert.equal(h,hash(file));return h;
};
const children=[],slots=[];
function child(i){
 if(children[i])return children[i];
 const c=fork(p('worker.mjs'),[],{stdio:['ignore','inherit','inherit','ipc'],windowsHide:true});
 c.on('message',r=>{
   const ix=i*8+r.slot,slot=slots[ix]; slots[ix]=null;
   if(!slot)return;
   if(r.error)slot.reject(Error(r.error));else slot.resolve(r.i);
 });
 c.on('exit',(code)=>{if(!c.stopped){console.error('unexpected worker exit',code);process.exit(2)}});
 children[i]=c;return c;
}
function stop(){for(const c of children.splice(0)){c.stopped=true;c.disconnect()}}
process.on('exit',stop);
function dispatch(ix,job){
 return new Promise((resolve,reject)=>{
   const c=child(Math.floor(ix/8));
   slots[ix]={resolve,reject};
   c.send({slot:ix%8,job});
 });
}
const records=[],allReviews=[];
const total=(rs,f)=>rs.reduce((sum,r)=>sum+Number(f(r)),0);
function stats(rs){
 const a=rs.filter(x=>x.winner===0),m=(x,k)=>x.metrics[k],c=(k,prop)=>total(rs,x=>m(x,k)[prop]);
 const midMulti=total(rs,x=>m(x,'mid').sameCardTurns>0),bigMulti=total(rs,x=>m(x,'big').sameCardTurns>0);
 const dragonWins=total(rs,x=>x.winner===1),n=rs.length;
 return {n,wins:a.length,first:a.filter(x=>x.first===0).length,second:a.filter(x=>x.first===1).length,
   dragonWins,midMulti,bigMulti,looks:c('mid','looks'),paid:c('mid','discountPlays'),hits:c('big','hits'),face:c('big','faceDamage'),board:c('big','boardDamage'),
   earlyLoss:total(rs,x=>x.winner===1&&x.turn<=13),
   both:total(rs,x=>x.metrics.turns.some(y=>y.mid.looks>0&&y.big.hits>0)),
   score:(dragonWins*4+midMulti+bigMulti+c('mid','discountPlays')*0.15+c('big','faceDamage')*.025)/n};
}
const state=(round,phase,complete,sa,sb)=>save(p('status.json'),{updated:new Date().toISOString(),round,phase,complete,total:200*(round-1)+(phase==='bot'?100:0)+complete,sa,sb,records},false);
function review(round,phase,index,gs,sa,sb){
 const stats10=stats(gs),s=stats10;
 const aNote=s.earlyLoss>=3?'优先核查前期交换和起手断费。':s.bigMulti>=3?'查看进化嘉鲁蜜儿的首发伤害，提前估计直伤并压低对方血量。':s.midMulti>=3?'检查是否可提前拆掉烈绝和国度，减少对面从 EX 接出的新动作。':'复看进化顺序、场地空位和觉醒前打脸机会。';
 const bNote=s.midMulti<2?'预留可支付的第二次自伤，取 EX 时检查能否继续自伤。':s.bigMulti<2?'检查墓场低费绝杰与进化顺序，争取将自伤留在进化后。':s.dragonWins<5?'已能连触发，复核解盾与打脸的分配。':'保持连锁，复核同回合能否多打一次或提前结束。';
 const note={round,phase,index,sa,sb,from:gs[0].game,to:gs.at(-1).game,stats:s,aNote,bNote:phase==='agents'?bNote:'按原生人机预设验收，不干预龙方。',wardLosses:gs.filter(g=>g.winner===1).map(g=>g.game),dragonLosses:gs.filter(g=>g.winner===0).map(g=>g.game)};
 save(p('results',pad(round),'reviews',phase+'-'+pad(index)+'.json'),note);
 allReviews.push(note);
}
async function play(config,phase,start,size,sb){
 const {round,sa,policyA,policyB}=config;
 const jobs=Array.from({length:size},(_,i)=>{
   const game=start+i,first=(game-1)%2;
   const seed=phase==='bot'?'ward-1222-bot-block'+Math.ceil(round/20)+':'+Math.ceil(game/2):
       'ward-1222-r'+round+(game<=40?'-pair:'+Math.ceil(((game-1)%20+1)/2):'-drill:'+Math.ceil((game-40)/2));
   return {round,phase,game,first,sa,sb,seed,policyA,policyB:phase==='bot'?null:policyB};
 });
 const f=job=>p('results',pad(round),phase,String(job.game).padStart(3,'0')+'.json.gz');
 const todo=jobs.filter(j=>!fs.existsSync(f(j)));
 let count=start-1+size-todo.length;
 if(todo.length)state(round,phase,count,sa,sb);
 async function loop(index){
   while(todo.length){
     const job=todo.shift();const i=await dispatch(index,job);
     assert.equal(i,job.game);assert(fs.existsSync(f(job)));
     state(round,phase,++count,sa,sb);
     if(count%10===0) log('DONE',round,phase,count,'A',sa,'B',sb);
   }
 }
 await Promise.all(Array.from({length:Math.min(todo.length,N)},(_,i)=>loop(i)));
 return jobs.map(job=>{
   const {summary,replay,trace}=JSON.parse(gunzipSync(fs.readFileSync(f(job))));
   for(const k of Object.keys(job))assert.equal(job[k],summary[k]);
   assert.equal(replay.inputs.length,trace.length);
   assert.equal(summary.winner,replay.info.result.winner);
   assert.equal(replay.options.seed,job.seed);
   return summary;
 });
}
async function train(){
 const hashes=Object.fromEntries(['ward.json','dragon.json','match.mjs','metrics.mjs','worker.mjs','../ward-training/runtime.cjs','../../../../.tools/sve-next/packages/gui/restrictions/10_26_JPN.json'].map(name=>[name,hash(p(name))]));
 save(p('manifest.json'),{hashes,revision:'664335902db628e5ca017f9895ae81755c047667',preset:'medium-next-macro',strength:1,rounds:100,perStage:100});
 let best=0;const validation=[];
 for(let round=1;round<=100;round++){
  if((round-1)%20===0)best=round-1;
  const file=p('results',pad(round),'plan.json');
  const config=fs.existsSync(file)?read(file):{round,sa:(round-1)%20,trial:1+((round-1)+Math.floor((round-1)/20))%5,policyA:freeze('a.mjs'),policyB:freeze('b.mjs')};
  const [A,B]=await Promise.all([config.policyA,config.policyB].map(h=>import(pathToFileURL(p('frozen',h+'.mjs')).href)));
  assert(A.styles.length>=20&&B.styles.length>=6);
  save(file,config);
  const {sa,trial}=config,duel=[],active=[];
  let style=trial;
  for(let j=0;j<10;j++){
   if(j>=4){
     const recent=allReviews.at(-1).stats;
     if(j===4)style=trial;
     else if(j===5)style=recent.midMulti<3?2:3;
     else if(j===6)style=recent.bigMulti<3?3:recent.dragonWins<5?4:5;
     else if(j===7)style=recent.midMulti+recent.bigMulti<4?1:5;
     else {
       const score=k=>stats(duel.filter(x=>x.sb===k)).score;
       const tested=[...new Set(active.filter(Boolean))];
       style=tested.sort((x,y)=>score(y)-score(x)||x-y)[0];
     }
   }
   const sb=j<2?0:j<4?trial:style;
   const gs=await play(config,'agents',10*j+1,10,sb);
   review(round,'agents',j+1,gs,sa,sb);active.push(sb);duel.push(...gs);
  }
  save(p('results',pad(round),'agents.json'),{...config,a:A.styles[sa],b:B.styles,active,duel:stats(duel),old:stats(duel.slice(0,20)),matched:stats(duel.slice(20,40)),drill:stats(duel.slice(40))});
  const bot=await play(config,'bot',1,100,null);
  for(let i=0;i<10;i++)review(round,'bot',i+1,bot.slice(i*10,i*10+10),sa,null);
  validation.push(bot);
  const prior=validation[best],base=stats(prior),h=stats(bot);
  const flip=who=>bot.filter((x,i)=>x.winner===who&&prior[i].winner!==who).map(x=>x.game);
  const rec={round,sa,description:A.styles[sa],trial,dragon:B.styles[trial],active,agents:stats(duel),bot:h,prior:best+1,plus:flip(0),minus:flip(1)};
  if(h.wins-base.wins>=2&&h.first>=base.first-1&&h.second>=base.second-2)best=round-1;
  rec.keep=best+1;
  records.push(rec);
  save(p('results',pad(round),'summary.json'),rec);
  state(round,'bot',100,sa,null);
  log('ROUND',round,rec.agents.wins,h.wins,'keep',best+1);
  stop();
 }
 assert.equal(allReviews.length,2000);
 save(p('complete.json'),{records,keep:best+1,games:20000,reviews:2000});
}
train().then(()=>{log('FINISHED');process.exit(0)}).catch(e=>{fs.writeFileSync(p('error.log'),String(e.stack));console.error(e.stack);process.exit(1)});
