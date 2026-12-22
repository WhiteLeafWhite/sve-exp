import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join,dirname} from 'node:path';
import assert from 'node:assert/strict';
import rt from '../ward-training/runtime.cjs';
const engine=rt.createEngine({cards:rt.ALL_CARDS,scripts:rt.ALL_SCRIPTS});
const root=dirname(fileURLToPath(import.meta.url));
const json=file=>JSON.parse(fs.readFileSync(join(root,file),'utf8').replace(/^\uFEFF/,''));
const limits=json('../../../../.tools/sve-next/packages/gui/restrictions/10_26_JPN.json');
const deckNames=[];
const decks=['ward','dragon'].map(name=>{
  const data=json(name+'.json');
  deckNames.push(data.name);
  const expand=zone=>Object.entries(zone).flatMap(([id,n])=>Array(n).fill(id));
  const deck={leader:data.leader,main:expand(data.main),evolve:expand(data.evolve)};
  assert.equal(deck.main.length,40);assert.equal(deck.evolve.length,10);
  assert.deepEqual(engine.validateDeck(deck,{deckRestrictions:true}),[]);
  const cnt={};
  for(const code of [...deck.main,...deck.evolve]){
    const id=engine.db.ofPrinting(code).id;
    assert(!/^BP(2[2-9]|[3-9]\d)-/.test(id));cnt[id]=(cnt[id]||0)+1;
  }
  for(const {card} of limits.banned) assert(!cnt[card]);
  for(const {card} of limits.limited) assert((cnt[card]||0)<=1);
  return deck;
});
export function play(job,A,B,measure){
 const {round,phase,game,seed,first,sa,sb}=job, native=phase==='bot';
 const options={seed,decks,deckNames,controllers:['medium','medium'],deckRestrictions:true,format:'standard',restrictionList:'10_26_JPN',showEveryMainPhase:true,askEveryQuickWindow:true,manualActions:false,turnOrder:first?'player2':'player1'};
 const botSeeds=[seed+':A',seed+':B'];
 const bots=botSeeds.map((s,i)=>rt.createPresetBot(engine,'medium-next-macro',s,1));
 assert.equal(bots[0].cheat,false);assert.equal(bots[1].cheat,false);
 const g=engine.newGame({seed,players:decks,config:rt.configOf(options)});
 const inputs=[],replay={format:'sve-replay',version:1,options,training:{...job,botSeeds},inputs};
 const trace=[],counts=[{forced:0,rule:0,bot:0},{forced:0,rule:0,bot:0}];
 while (g.decision){
   assert(inputs.length<3500);
   const d=g.decision,by=d.player,f=rt.forcedAnswer(d);
   let ans=f,why='',mode='forced';
   if(!f){
     if(!(by===1&&native)){
       const view=g.view(by);
       const choices=rt.enumerateAnswers(view.decision,350).answers;
       if(choices.length){
         const dec=(by?B:A).chooseAgentAction(view,{choices,round,style:by?sb:sa});
         if(dec){
          ans=dec.answer;why=dec.reason||'';mode='rule';
          assert(choices.includes(ans)||choices.some(v=>JSON.stringify(v)===JSON.stringify(ans)),'out of list');
         }
       }
     }
     if(!ans){ans=bots[by].decide(g);mode='bot'}
   }
   const error=rt.validateAnswer(d,ans);
   assert.equal(error,null,JSON.stringify({by,n:inputs.length,ans,error}));
   counts[by][mode]++;
   const events=g.act(ans,by);
   inputs.push({input:ans,by});
   trace.push([mode,why,events.filter(e=>e.type==='leaderDefenseChanged').map(e=>[e.player,e.defense])]);
 }
 assert(g.result);
 for(const b of bots)assert.equal(b.stats?.simulationFailures??0,0);
 if(native)assert(counts[1].bot>0&&!counts[1].rule);
 const v=g.view(0);
 replay.info={turn:v.turn,result:g.result};
 const metrics=measure(engine,rt,replay);
 const summary={...job,winner:g.result.winner,turn:v.turn,hp:v.players.map(p=>p.leaderDefense),counts,metrics};
 return {summary,replay,trace};
}
export {engine,rt,root,decks};
