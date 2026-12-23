import fs from 'node:fs';
import os from 'node:os';
import {setTimeout as wait} from 'node:timers/promises';
import {gz,init,snap,act} from './lib.mjs';
import assert from 'node:assert/strict';
try {os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const getFile=name=>new URL(name,import.meta.url);
const read=name=>JSON.parse(fs.readFileSync(getFile(name),'utf8').replace(/^\uFEFF/,''));
const shield=c=>c.type==='follower'&&!c.boxed&&!c.abilitiesLost&&!!c.keywords?.includes('ward');
const inspect=(v,target)=>{
 const [P,Q]=v.players, big=Q.field.find(c=>c.id===target);
 return {turn:v.turn,hp:P.leaderDefense,opp:Q.leaderDefense,pp:P.playPoints,maxPP:P.maxPlayPoints,
   enemyNext:Math.min(10,Q.maxPlayPoints+1),wards:P.field.filter(shield).map(c=>c.id),
   horizontal:P.field.filter(c=>shield(c)&&c.engaged).length,
   big:!big?null:{def:big.def,evolved:!!big.evolvedWith,attack:big.attack,defense:big.defense,engaged:!!big.engaged,muted:!!big.abilitiesLost},
   revealed:Q.ex.filter(c=>!c.hidden).map(c=>c.def),oppHand:Q.hand.length};
};
const cache=new Map();
function sample(r,n){
 const key=r+'.'+n;
 if(!cache.has(key))cache.set(key,gz(r,n,'bot'));
 return cache.get(key);
}
async function block(blockId){
 const rows=read('candidates-'+blockId+'.json'),work=new Map();
 for(const item of rows){
  const x=sample(item.a,item.n),y=sample(item.b,item.n);
  assert.deepEqual(x.replay.options,y.replay.options);
  assert.deepEqual(x.replay.training.botSeeds,y.replay.training.botSeeds);
  assert.deepEqual(x.replay.inputs.slice(0,item.idx),y.replay.inputs.slice(0,item.idx));
  assert.notDeepEqual(x.replay.inputs[item.idx],y.replay.inputs[item.idx]);
  for(const s of ['a','b']){
   const key=item[s]+'.'+item.n;
   if(!work.has(key))work.set(key,[]);
   work.get(key).push({item,s});
  }
 }
 for(const [key,tasks] of work){
  const rec=cache.get(key),g=init(rec.replay);
  for(const [j,{input,by}]of rec.replay.inputs.entries()){
   const v=g.view(0);
   if(tasks.every(({item})=>v.turn>item.turn+1))break;
   const actions=[];
   for(const {item,s}of tasks){
    if(j<item.idx)continue;
    if(j===item.idx){
      const before=inspect(v,item.target);
      item[s+'Data']={before,snapshot:snap(g),first:act(g,input,true),win:rec.summary.winner===0?1:0,endTurn:rec.summary.turn,finalHp:rec.summary.hp,actions:[],kill:null};
    }
    const data=item[s+'Data'];
    if(v.turn===item.turn&&by===0){
      if(input.action?.type!=='pass')data.actions.push([j+1,act(g,input,true)]);
      if(v.players[1].field.some(c=>c.id===item.target))actions.push(data);
    }
   }
   assert.equal(g.decision.player,by);
   g.act(input,by);
   const v2=g.view(0);
   for(const {item,s}of tasks){
    if(j<item.idx)continue;
    const data=item[s+'Data'];
    if(actions.includes(data)&&!v2.players[1].field.some(c=>c.id===item.target))data.kill=j+1;
    if(v.turn===item.turn&&(v2.turn!==v.turn||g.result)){
      data.out=inspect(v2,item.target);
      data.terminal=!!g.result;
    }
    if(v.turn===item.turn+1&&(v2.turn!==v.turn||g.result)){
      data.next=inspect(v2,item.target);
      data.nextEnd=!!g.result;
    }
   }
  }
  await wait(15);
 }
 for(const x of rows){
  assert.deepEqual(x.aData.before,x.bData.before);
  assert.deepEqual(x.aData.snapshot,x.bData.snapshot);
 }
 fs.writeFileSync(getFile('evidence-'+blockId+'.json'),JSON.stringify(rows));
 console.log('verified',blockId,rows.length,'paired lines via',work.size,'archived replay prefixes');
 cache.clear();
}
for(const b of process.argv.slice(2).map(Number))await block(b);
process.exit(0);

