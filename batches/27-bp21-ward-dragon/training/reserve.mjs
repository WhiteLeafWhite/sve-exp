// Post-game attribution for wEE8K4 (seat 1). A source means the actual card
// that damaged Galmieux. Repeated activations are effects, not distinct cards.
import assert from 'node:assert/strict';

const SEAT=1;
const heldZone={field:'heldField',hand:'heldHand',ex:'heldEX'};
const bins=()=>({heldHand:0,heldField:0,heldEX:0,grave:0,graveAbility:0,draw:0,
  reveal:0,generated:0,otherTurn:0,unknown:0});
const skill=e=>e.player===SEAT && e.ability===1 &&
  (e.sourceDef==='BP15-057'?'mid':e.sourceDef==='BP05-053'?'big':null);
const add=(obj,key)=>{obj[key]=(obj[key]??0)+1;};
function summarize(details,kind) {
  const s={triggers:0,effects:0,triggerOrigins:bins(),origins:bins(),held:0,fresh:0,
    sources:{},originsByCard:{}};
  for(const d of details){
    if(d.kind!==kind) continue;
    s.triggers++;
    s.triggerOrigins[d.origin]++;
    if(!d.effect) continue;
    s.effects++;
    s.origins[d.origin]++;
    add(s.sources,d.source);
    const byCard=s.originsByCard[d.source]??={};
    add(byCard,d.origin);
  }
  const b=s.origins;
  s.held=b.heldHand+b.heldEX+b.heldField;
  s.fresh=b.draw+b.reveal;
  return s;
}

// Use zone changes for field lineage, not the printed number alone. A Nation
// sacrificed as cost can be reported as its new cemetery object by the engine.
export function reserve(engine,rt,replay) {
  assert.equal(replay.format,'sve-replay');
  assert.equal(replay.version,1);
  assert.ok(replay.info?.result);
  const opts=replay.options;
  const g=engine.newGame({seed:opts.seed,players:opts.decks,config:rt.configOf(opts)});
  const opening=g.view(SEAT);
  const leader=opening.players[0].leader.id;
  const turns=[], live=new Map(), line=new Map(), seen=new Map();
  const damaged=new Map(),pending=new Map();
  let row=null, priorDragon=false, lastSkill=null, selection=null, inFlight=null;
  for(const zone of Object.keys(heldZone)){
    for(const c of opening.players[SEAT][zone]) live.set(c.id,zone);
  }

  function remember(m,n){
    if(m.owner!==SEAT) return;
    const old=m.card, id=m.newCard, src=m.from?.zone, dest=m.to?.zone;
    const previous=line.get(old);
    live.delete(old);
    if(heldZone[dest])live.set(id,dest);
    if(!priorDragon)return;
    let cause={origin:'unknown',start:n,via:null};
    if(!row){
      if(heldZone[dest])cause.origin='otherTurn';
    } else if(src==='cemetery' && dest==='resolution' && m.reason==='play'){
      cause.origin='grave';
    } else if(src==='cemetery' && dest==='banished'){
      cause.origin='graveAbility';
      line.set(old,cause);
    } else if(src==='deck' && heldZone[dest]){
      if(m.reason==='draw')cause.origin='draw';
      else if(seen.has(old)){
        cause.origin='reveal';
        cause.via=seen.get(old);
      }
    } else if(!src && heldZone[dest]){
      cause.origin='generated';
    } else if(previous && (heldZone[src] || src==='resolution')){
      cause=previous;
    }
    seen.delete(old);
    if(id)line.set(id,cause);
  }

  for(const [index,{input,by}] of replay.inputs.entries()){
    const n=index+1;
    assert.equal(g.decision?.player,by);
    if(input.type==='selectPending')selection=input.id;
    for(const e of g.act(input,by)){
      if(e.type==='turnStarted'){
        damaged.clear();pending.clear();seen.clear();
        inFlight=null;selection=null;lastSkill=null;
        if(e.player===SEAT){
          row={turn:e.turn,dragonTurn:turns.length+1,prefix:n,details:[]};
          turns.push(row);
          priorDragon=true;
        }else{
          // At the boundary BEFORE the opponent takes actions, remember only
          // actual occupants. A new card during the opponent's turn isn't held.
          if(row){
            line.clear();
            for(const [id,zone]of live)line.set(id,{origin:heldZone[zone],start:n,via:null});
          }
          row=null;
        }
        continue;
      }
      if(e.type==='cardsMoved')for(const m of e.moves)remember(m,n);
      if(e.type==='tokensEliminated')for(const id of e.cards)live.delete(id);
      if(!row)continue;

      if(e.type==='damageDealt' && e.kind==='ability' && e.amount>0){
        const id=e.by?.card??e.source;
        const cause=e.by?.controller===SEAT?line.get(id):null;
        damaged.set(e.target,{source:e.by?.def??'unknown',sourceId:id,
          origin:cause?.origin??'unknown',start:cause?.start??null,via:cause?.via??null,input:n});
        if(e.by?.controller===SEAT && e.by.def==='BP05-053'){
          assert.ok(inFlight?.kind==='big','Unmatched damage from evolved Galmieux');
          inFlight.effect=e.target===leader?'face':'board';
          inFlight.effectInput=n;
          inFlight=null;
        }
      }
      if(e.type==='abilityTriggered' && skill(e)){
        const d={kind:skill(e),instance:e.source,source:'unknown',origin:'unknown',input:n,
          ...damaged.get(e.source),effect:null,effectInput:null};
        pending.set(e.pendingId,d);
        row.details.push(d);
        damaged.delete(e.source);
      }
      if(e.type==='abilityPlayed'){
        lastSkill=e.sourceDef;
        inFlight=null;
        const kind=skill(e);
        if(kind){
          const matches=[...pending].filter(([,d])=>d.instance===e.source && d.kind===kind);
          const selected=matches.find(([key])=>key===selection);
          assert.ok(matches.length,'Missing Galmieux trigger');
          if(!selected && matches.length>1){
            // No trigger identity was exposed for this resolution. Do not
            // assign an arbitrary queued hit to a saved card.
            for(const [,d] of matches)Object.assign(d,{origin:'unknown',source:'unknown'});
          }
          const [key,entry]=selected??matches[0];
          inFlight=entry;
          pending.delete(key);
        }
        selection=null;
      }
      if(e.type==='cardsLookedAt' && e.player===SEAT){
        for(const c of e.cards)seen.set(c.id,lastSkill);
        if(inFlight?.kind==='mid'){
          if(e.cards.length){
            inFlight.effect='look';
            inFlight.effectInput=n;
          }
          inFlight=null;
        }
      }
    }
  }
  assert.deepEqual(g.result,replay.info.result);
  assert.equal(g.view(SEAT).turn,replay.info.turn);
  for(const t of turns){
    t.mid=summarize(t.details,'mid');
    t.big=summarize(t.details,'big');
  }
  const details=turns.flatMap(t=>t.details);
  return {mid:summarize(details,'mid'),big:summarize(details,'big'),turns};
}
