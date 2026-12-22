// Offline only. Native SVE NEXT replay metrics for wEE8K4, Dragoncraft in seat 1.
// Counters are by dragon turn. Each instance ID identifies one field object.
// SP01-028 and BP20-R09 resolve to BP05-052 and BP05-053 in engine events.
import assert from 'node:assert/strict';

const DRAGON = 1;
const MID = 'BP15-057', BIG = 'BP05-052', EVOLVED = 'BP05-053';
const newMid = () => ({
  plays:0, triggers:0, looks:0, look2:0, seen:0, takes:0, discounts:0,
  exPlays:0, discountPlays:0, sources:{}, taken:{}, played:{},
});
const newBig = () => ({
  plays:0, evolves:0, triggers:0, hits:0, face:0, board:0, faceDamage:0, boardDamage:0, sources:{},
});
const add = (obj,key,n=1) => { obj[key]=(obj[key]??0)+n; };

function aggregate(turns,kind) {
  const isMid=kind==='mid';
  const total=isMid?newMid():newBig();
  const field=isMid?'looks':'hits';
  const peak=isMid?'maxLooks':'maxHits';
  const single=isMid?'maxSameCardLooks':'maxSameCardHits';
  const keys=Object.keys(total);
  Object.assign(total,{multiTurns:0,[peak]:0,sameCardTurns:0,[single]:0});
  for(const row of turns){
    const group=row[kind];
    for(const key of keys){
      if(typeof group[key]==='number') total[key]+=group[key];
      else for(const [id,n] of Object.entries(group[key])) add(total[key],id,n);
    }
    const max=Math.max(0,...Object.values(group.instances).map(x=>x[field]));
    group[single]=max;
    total[peak]=Math.max(total[peak],group[field]);
    total[single]=Math.max(total[single],max);
    if(group[field]>=2) total.multiTurns++;
    if(max>=2) total.sameCardTurns++;
  }
  return total;
}

export function measure(engine,rt,replay) {
  assert.equal(replay.format,'sve-replay');
  assert.equal(replay.version,1);
  assert.ok(replay.info?.result,'Only completed games can be measured');
  const opts=replay.options;
  const game=engine.newGame({seed:opts.seed,players:opts.decks,config:rt.configOf(opts)});
  const leader=game.view(DRAGON).players[0].leader.id;
  const turns=[];
  let row=null,lookSource=null,dragonPP=0;
  // References expire on a change of zone. Never equate two copies with the same def.
  const damageOrigin=new Map(), looked=new Map(), fromEX=new Map(), resolving=new Map();
  const bigOnField=new Set(), playedFollowers=new Set();
  const instance=(kind,id) => row[kind].instances[id]??=(kind==='mid'?newMid():newBig());
  const count=(kind,id,key,n=1)=>{
    add(row[kind],key,n);
    add(instance(kind,id),key,n);
  };
  const record=(kind,id,key,def)=>{
    add(row[kind][key],def);
    add(instance(kind,id)[key],def);
  };

  for(const [i,{input,by}] of replay.inputs.entries()){
    assert.equal(game.decision?.player,by,'Wrong seat at input '+(i+1));
    for(const ev of game.act(input,by)){
      if(ev.type==='playPointsChanged' && ev.player===DRAGON) dragonPP=ev.playPoints;
      if(ev.type==='turnStarted'){
        damageOrigin.clear();looked.clear();fromEX.clear();resolving.clear();lookSource=null;
        row=null;
        if(ev.player===DRAGON){
          row={turn:ev.turn,dragonTurn:turns.length+1,prefix:i+1,
            mid:{...newMid(),instances:{}},big:{...newBig(),instances:{}}};
          turns.push(row);
        }
        continue;
      }
      if(!row) continue;
      if(ev.type==='cardsMoved'){
        for(const m of ev.moves){
          if(m.owner!==DRAGON)continue;
          if(m.to.zone==='field' && m.def===BIG) bigOnField.add(m.newCard);
          if(m.to.zone==='field' && playedFollowers.delete(m.card))
            instance(m.def===MID?'mid':'big',m.newCard).plays++;
          // The only deck identities joined here are the cards already seen by seat 1
          // via this actual look. Deck -> EX is distinct from generating a Fang token.
          if(m.from?.zone==='deck' && looked.has(m.card)){
            const id=looked.get(m.card);
            looked.delete(m.card);
            if(m.to.zone==='ex'){
              count('mid',id,'takes');
              record('mid',id,'taken',m.def);
              const card=engine.db.ofPrinting(m.def);
              const discount=card.traits.includes('絶傑');
              if(discount)count('mid',id,'discounts');
              fromEX.set(m.newCard,{id,discount,cost:card.cost});
            }
          }
          if(m.from?.zone==='ex' && fromEX.has(m.card)){
            const origin=fromEX.get(m.card);
            fromEX.delete(m.card);
            if(m.to.zone==='resolution' && m.reason==='play')
              resolving.set(m.newCard,{...origin,pp:dragonPP});
          }
        }
      }
      if(ev.type==='cardPlayed' && ev.player===DRAGON){
        if(ev.def===MID)row.mid.plays++;
        if(ev.def===BIG)row.big.plays++;
        if(ev.def===MID||ev.def===BIG)playedFollowers.add(ev.card);
        if(ev.from==='ex' && resolving.has(ev.card)){
          const {id,discount,cost,pp}=resolving.get(ev.card);
          resolving.delete(ev.card);
          count('mid',id,'exPlays');
          record('mid',id,'played',ev.def);
          // Actual payment, capped at 0 PP. Track play only after targets and costs.
          if(discount && pp-dragonPP===Math.max(0,cost-3) && pp-dragonPP<cost)
            count('mid',id,'discountPlays');
        }
      }
      if(ev.type==='evolved' && bigOnField.has(ev.card)) count('big',ev.card,'evolves');
      if(ev.type==='damageDealt' && ev.kind==='ability' && ev.amount>0){
        damageOrigin.set(ev.target,ev.by?.def??'unknown');
        // The batch array repeats prior damage events, so inspect the event itself only.
        if(ev.by?.controller===DRAGON && ev.by.def===EVOLVED){
          const id=ev.source??ev.by.card;
          const zone=ev.target===leader?'face':'board';
          count('big',id,'hits');
          count('big',id,zone);
          count('big',id,zone+'Damage',ev.amount);
        }
      }
      if(ev.type==='abilityTriggered' && ev.player===DRAGON && ev.ability===1){
        const kind=ev.sourceDef===MID?'mid':ev.sourceDef===EVOLVED?'big':null;
        if(kind){
          count(kind,ev.source,'triggers');
          record(kind,ev.source,'sources',damageOrigin.get(ev.source)??'unknown');
        }
      }
      if(ev.type==='abilityPlayed'){
        lookSource=ev.player===DRAGON && ev.sourceDef===MID && ev.ability===1?ev.source:null;
      }
      if(ev.type==='cardsLookedAt' && ev.player===DRAGON && lookSource){
        if(ev.cards.length){
          count('mid',lookSource,'looks');
          if(ev.cards.length===2) count('mid',lookSource,'look2');
          count('mid',lookSource,'seen',ev.cards.length);
          for(const c of ev.cards)looked.set(c.id,lookSource);
        }
        lookSource=null;
      }
    }
  }
  assert.deepEqual(game.result,replay.info.result,'Native replay outcome mismatch');
  assert.equal(game.view(DRAGON).turn,replay.info.turn,'Native replay turn mismatch');
  const mid=aggregate(turns,'mid'),big=aggregate(turns,'big');
  const bursts=turns.filter(t=>t.big.hits>=2).map(({turn,dragonTurn,prefix,big:b})=>({
    turn,dragonTurn,prefix,hits:b.hits,face:b.face,board:b.board,maxSameCardHits:b.maxSameCardHits
  }));
  return {mid,big,turns,bursts};
}
