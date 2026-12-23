import {engine,rt,root} from '../match.mjs';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {join} from 'node:path';
const read=f=>JSON.parse(gunzipSync(fs.readFileSync(join(root,'results',f))));
const gz=(r,n,phase='bot')=>read(String(r).padStart(2,'0')+'/'+phase+'/'+String(n).padStart(3,'0')+'.json.gz');
const all=(r,phase='bot')=>read(String(r).padStart(2,'0')+'/'+phase+'-archive.gz');
const init=r=>engine.newGame({seed:r.options.seed,players:r.options.decks,config:rt.configOf(r.options)});
function resume(r,t){
 const g=init(r);
 for(const {input,by}of r.inputs.slice(0,t)){g.act(input,by)}
 return g;
}
function card(c,long=false){return c?(long?c.id+' '+engine.db.ofPrinting(c.def).names.cn:c.def)+(c.attack!=null?' '+c.attack+'/'+c.defense+(c.engaged?'E':''):'')+(c.evolvedWith?'↑':''):null}
function act(g,i,long=false){
 const v=g.view(g.decision.player);
 const where=id=>[...v.players.flatMap(p=>[p.leader,...p.field,...p.ex,...p.hand,...p.cemetery,...p.evolveDeck]),...v.resolution].find(c=>!c?.hidden&&c?.id===id);
 const key=id=>where(id)?.type==='leader'?'face':card(where(id),long)??id;
 const a=i.action;
 if(a)return a.type+' '+(a.type==='attack'?key(a.attacker)+' → '+key(a.target):a.card?key(a.card)+(a.superEvolve?' SEP':''):'');
 return i.type+' '+(i.cards?i.cards.map(c=>key(c)).join(','):JSON.stringify(i));
}
function snap(g,long=false){
 const v=g.view(0),p=v.players;
 return ['T'+v.turn,...p.map((s,i)=>[s.leaderDefense,s.playPoints,s.maxPlayPoints,s.evolutionPoints,s.field.map(c=>card(c,long)).join(' | '),s.ex.map(c=>card(c,long)).join(' | '),i?s.hand.length:s.hand.map(c=>card(c,long)).join(' | ')])];
}
function diff(a,b){
 return a.inputs.findIndex(({input},i)=>JSON.stringify(input)!==JSON.stringify(b.inputs[i]?.input));
}
function test(r1,r2,n,phase='bot',second=n){
 const o=gz(r1,n,phase),v=gz(r2,second,phase),at=diff(o.replay,v.replay);
 if(at<0)return;
 const g=resume(o.replay,at),x=g.view(0),[p,q]=x.players;
 const row={r1,r2,n,at,win:[o.summary.winner,v.summary.winner],hp:[o.summary.hp,v.summary.hp],turn:[o.summary.turn,v.summary.turn],
 status:snap(g),old:act(g,o.replay.inputs[at].input),mod:act(g,v.replay.inputs[at].input),why:o.trace[at][1],newwhy:v.trace[at][1]};
 return row
}
export {engine,rt,root,gz,all,init,resume,card,act,snap,diff,test};
