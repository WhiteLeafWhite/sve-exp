// Audit explicit end-of-turn decisions to save BP20-067 in the dragon seat.
// The .json.gz outputs are per-round observations, never used by either seat.
import fs from 'node:fs';
import {join} from 'node:path';
import {gunzipSync,gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {engine,rt,root} from './match.mjs';
const [start=1,end=100]=process.argv.slice(2).map(Number);
const read=f=>JSON.parse(gunzipSync(fs.readFileSync(f)));
const dir=join(root,'saved');
fs.mkdirSync(dir,{recursive:true});
const nation='BP20-067';
const decision=(move,[mode,reason])=>move.by===1&&mode==='rule'&&move.input?.action?.type==='endMainPhase'&&/留.*国度/.test(reason);
function audit({trace,summary,replay},sources){
 const moves=replay.inputs;
 assert.equal(trace.length,moves.length);
 const saved=new Map();
 let declared=0,withoutOption=0;
 if(moves.some((m,i)=>decision(m,trace[i]))){
  const o=replay.options,g=engine.newGame({seed:o.seed,players:o.decks,config:rt.configOf(o)});
  for(const [i,m] of moves.entries()){
   if(decision(m,trace[i])){
    declared++;
    const v=g.view(1),actions=v.decision.actions;
    const candidates=v.players[1].field.filter(c=>c.def===nation&&actions.some(a=>a.type==='activate'&&a.card===c.id&&a.ability===1));
    if(!candidates.length)withoutOption++;
    for(const c of candidates){
     if(!saved.has(c.id))saved.set(c.id,{id:c.id,ended:[],activated:null,grave:null,used:[]});
     saved.get(c.id).ended.push(i+1);
    }
   }
   const a=m.input.action;
   if(m.by===1&&a?.type==='activate'&&a.ability===1&&saved.has(a.card))saved.get(a.card).activated=i+1;
   for(const event of g.act(m.input,m.by)){
    if(event.type!=='cardsMoved')continue;
    for(const c of event.moves)if(c.owner===1&&saved.has(c.card)&&c.from?.zone==='field'&&c.to?.zone==='cemetery'){
     assert.equal(c.def,nation);
     saved.get(c.card).grave=c.newCard;
    }
   }
  }
  assert.deepEqual(g.result,replay.info.result);
  assert.equal(g.view(1).turn,replay.info.turn);
  for(const item of saved.values())if(item.activated){
   for(const t of sources.turns)for(const d of t.details){
    if(d.source!==nation||d.origin!=='heldField'||!d.effect||d.input<item.activated||
        !(d.sourceId===item.id||item.grave&&d.sourceId===item.grave))continue;
    assert.ok(t.prefix>item.ended.at(-1));
    const effects=t.details.filter(x=>x.instance===d.instance&&x.kind===d.kind&&x.effect);
    item.used.push({n:d.input,kind:d.kind,effect:d.effect,ordinal:effects.indexOf(d)+1,count:effects.length,turn:t.dragonTurn});
   }
  }
 }
 return {game:summary.game,style:summary.sb,declared,withoutOption,cards:[...saved.values()]};
}
assert.ok(Number.isInteger(start)&&start>=1&&Number.isInteger(end)&&end<=100&&end>=start);
for(let r=start;r<=end;r++){
 const key=String(r).padStart(2,'0'),base=join(root,'results',key);
 const out=join(dir,key+'.json.gz');
 if(fs.existsSync(out))continue;
 const sources=read(join(base,'agents-sources.json.gz'));
 const rows=[];
 for(let i=21;i<=100;i++){
  const record=read(join(base,'agents',String(i).padStart(3,'0')+'.json.gz'));
  rows.push(audit(record,sources[i-1]));
 }
 fs.writeFileSync(out+'.tmp',gzipSync(JSON.stringify(rows)));
 fs.renameSync(out+'.tmp',out);
 if(r%10===0||start===end||r===end)console.log('Checked through',r);
}
