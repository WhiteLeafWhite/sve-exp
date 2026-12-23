// Seat B in the BP21 Disdain Dragon vs 1GX79A matchup. Each override returns
// an enumerated legal answer. The referee's planner handles other positions.
const NATION = 'BP20-067', SUPPLICANT = 'BP20-064', CONGREGANT = 'BP20-062';
const MANIFEST = 'BP20-056', APOSTLE = 'BP05-055', ZEALOT = 'BP08-063';
const ORACLE = 'SD04-002', OMEN = 'BP05-052', CREST = 'BP20-T05';

function opening(view, hand) {
  if (hand.length !== 4 || hand.some(c => c.hidden)) return null;
  const have = def => hand.some(c => c.def === def);
  const turnThree = [CONGREGANT, MANIFEST, APOSTLE].some(have);
  const highGalmieux = c => c.def === OMEN || c.def === 'BP15-057';
  if (hand.every(highGalmieux))
    return {redraw:true, reason:'整手最早四费才能出，重抽找前两费行动'};
  const stranded = new Set(['BP05-058','BP20-063','BP15-064']);
  if (hand.every(c => stranded.has(c.def) || highGalmieux(c)))
    return {redraw:true, reason:'低费法术都缺己方随从，整手重抽'};
  if (turnThree && (have(NATION) || have(ORACLE)) && (have(SUPPLICANT) || have(ZEALOT)))
    return {redraw:false, reason:'有国度或启示、二费随从和三费后续，保留'};
  if (view.firstPlayer !== null && view.firstPlayer !== view.viewer && have(SUPPLICANT) && turnThree)
    return {redraw:false, reason:'后攻保留祈祷者接三费随从，可用EP进化打敌随从2'};
  return null;
}

function baseline(view, {choices}) {
  const d = view.decision, seat = view.viewer;
  if (!d || d.player !== seat || choices.length < 2) return null;
  const us = view.players[seat], them = view.players[1-seat];
  const choose = (test, reason) => {
    const answer = choices.find(test);
    return answer ? {answer,reason} : null;
  };
  if (d.type === 'mulligan') {
    const pick = opening(view,us.hand);
    return pick && choose(a => a.type === 'mulligan' && a.redraw === pick.redraw, pick.reason);
  }
  if (view.activePlayer !== seat) return null;
  const source = d.source && [...us.field,...us.ex,...view.resolution]
    .find(c => !c.hidden && c.id === d.source);
  const single = (id,reason) => choose(a => a.type === 'selectCards' &&
    a.cards.length === 1 && a.cards[0] === id,reason);
  const oldGalmieux = c => !c.hidden && c.def === OMEN && c.evolvedWith != null &&
    !c.abilitiesLost && !c.boxed && c.defense > 0;

  if (d.type === 'selectCards' && d.reason === 'effect' && source?.def === NATION &&
      d.min === 0 && d.max === 1 && d.peek?.length <= 2 && us.maxPlayPoints <= 2 &&
      !us.hand.some(c => !c.hidden && c.type === 'follower' && c.cost <= 2)) {
    const ix = d.candidateDefs.indexOf(SUPPLICANT);
    if (ix >= 0) return single(d.candidates[ix],'国度看二补祈祷者，安排下一费和可选进化');
  }

  // SD04-002 is also the canonical identity of the DSD01b-009 printing.
  if (d.type === 'choose' && d.reason === 'mode' && source?.def === ORACLE) {
    if (us.maxPlayPoints === 6)
      return choose(a => a.type === 'choose' && a.ids.length === 1 && a.ids[0] === '1',
        '启示选增长上限，六到七立即进入觉醒，可用PP不增加');
    if (us.maxPlayPoints >= 10 && us.deckCount >= 2)
      return choose(a => a.type === 'choose' && a.ids.length === 1 && a.ids[0] === '2',
        '已达十费上限且抽后牌库仍有牌，启示选抽一');
  }

  if (d.type === 'mainPhase' && us.maxPlayPoints === 1 && us.playPoints === 1 &&
      !us.field.length && !them.field.length && !us.ex.length) {
    const nation = us.hand.find(c => !c.hidden && c.def === NATION);
    if (nation && !us.hand.some(c => !c.hidden && c.type === 'follower' && c.cost <= 1))
      return choose(a => a.action?.type === 'play' && a.action.card === nation.id,
        '一费空场放侮蔑之国，看二找后续并留下自伤来源');
  }

  // This target is reachable through any number of engaged Wards. The only
  // automatic self-damage we start is the crest, which needs no PP or draw.
  if (them.leaderDefense > 3 || them.leaderDefense <= 0 || !them.leader) return null;
  if (d.type === 'mainPhase' && us.field.some(oldGalmieux)) {
    const crest = us.ex.find(c => !c.hidden && c.def === CREST && !c.abilitiesLost);
    if (crest) return choose(a => a.action?.type === 'activate' &&
      a.action.card === crest.id && a.action.ability === 0,'纹章自伤进化侮蔑绝杰，可越过守护打出最后3点');
  }
  if (d.type !== 'selectCards' || d.reason !== 'target' || d.min !== 1 || d.max !== 1) return null;
  if (source?.def === CREST) {
    const galmieux = us.field.find(c => oldGalmieux(c) && d.candidates.includes(c.id));
    if (galmieux) return single(galmieux.id,'纹章的1点能力伤害触发进化侮蔑绝杰');
  }
  if (source && oldGalmieux(source) && d.candidates.includes(them.leader.id))
    return single(them.leader.id,'侮蔑绝杰受能力伤害，对敌主战者打3致死');
  return null;
}

export const styles = [
  '原龙席。用旧版留换与终结规则，其余交公平搜索。',
  '先估算下轮能否启动，空转时留国度，能解场时先用会刷新的纹章。',
  '烈绝找当回合能打的自伤牌，先用可再生或即将失去减费的来源。',
  '大五妹先算进化后能触发几次，省下无用的EP，弱小守护先靠攻击处理。',
  '承压时优先解场。用团结者争觉醒，有实际收益才提前消耗自伤。',
  '先检查场面和可用去除，进化绝杰能存活两次自伤且费用够时，接烈绝与灭牙。',
];
const MID='BP15-057', HEIR='BP20-057', TORCH='BP15-064', CLAW='BP05-058',
  FLAME='BP20-063', SNEER='BP08-068', FANG='BP15-PR13', ADEPT='BP15-066',
  HUNGER='BP15-113', DRAIN='BP20-113', SWEET='BP15-PR18',
  BURN='BP06-090', BREAK='BP15-096', SWEEP='BP15-098';
const costs = {
  [OMEN]:5,[MID]:5,[HEIR]:4,[CONGREGANT]:3,[MANIFEST]:3,[APOSTLE]:3,
  [ADEPT]:3,[DRAIN]:3,[HUNGER]:2,[ZEALOT]:2,[SUPPLICANT]:2,[FLAME]:2,
  [NATION]:1,[TORCH]:1,[CLAW]:1,[FANG]:1,[SNEER]:1,[SWEET]:5,
};
const visible=c=>c&&!c.hidden;
const living=c=>visible(c)&&c.type==='follower'&&!c.boxed&&c.defense>0;
const has=(xs,def)=>xs.some(c=>c.def===def);
const ward=c=>c.engaged&&c.keywords.includes('ward')&&!c.keywords.includes('intimidate');
const firstOf=(xs,id)=>xs.find(c=>c.id===id);
const canEvolve=(s,def)=>s.evolveDeck.some(c=>visible(c)&&!c.faceUp&&c.def===def);
const engine=c=>c.def===OMEN&&c.evolvedWith&&!c.abilitiesLost;
const selfSpell=def=>[TORCH,CLAW,FLAME,SNEER,FANG].includes(def);
const threat=c=>c.attack*1.45+(ward(c)?2:0)+(c.def===BURN?12:c.def===BREAK?7:
  c.def===SWEEP&&!c.evolvedWith?6:c.def==='BP21-094'&&!c.evolvedWith?4:0);

function context(view, style){
  const us=view.players[view.viewer],them=view.players[1-view.viewer];
  const mine=us.field.filter(living), enemy=them.field.filter(living);
  const ex=us.ex.filter(visible),hand=us.hand.filter(visible),pool=hand.concat(ex);
  const myLife=us.leaderDefense, foe=them.leaderDefense, pp=us.playPoints, overflow=us.maxPlayPoints>=7;
  const power=enemy.reduce((sum,c)=>sum+c.attack,0), low=myLife<=Math.max(6,power+3);
  const old=mine.find(engine),mid=mine.find(c=>c.def===MID&&!c.abilitiesLost);
  const base=mine.find(c=>c.def===OMEN&&!c.evolvedWith&&!c.abilitiesLost);
  const crest=has(ex,CREST),nation=has(us.field,NATION),oldEvo=canEvolve(us,'BP05-053');
  const close=foe<=9,blocked=enemy.some(ward);
  const burst=style===3||style===5, chain=style===2||style===5, clear=style===4||low;
  return {view,style,us,them,mine,enemy,ex,hand,pool,myLife,foe,pp,overflow,power,low,
    old,mid,base,crest,nation,oldEvo,close,blocked,burst,chain,clear};
}

// Reserve simultaneous triggers for boards where we can afford the setup.
// With an evolved Galmieux, Flame/Rending plus a hit deals seven/six to
// one follower. Check the legal target again at each individual prompt.
const burning=c=>c.def===BURN&&!c.abilitiesLost;
const pressure=s=>s.foe>9&&(s.power>=8||s.low||s.enemy.some(burning));
const shot=k=>k===FLAME?4:k===CLAW?3:0;
function urgent(s,damage){
  if(!pressure(s)||!damage)return [];
  const active=s.enemy.some(burning);
  return s.enemy.filter(c=>c.defense<=damage&&
    (active?burning(c):c.attack>=4||c.attack>=3&&s.low))
    .sort((x,y)=>threat(y)-threat(x));
}
function relief(s,a){
  if(!pressure(s)||(!s.mid&&!s.old)||s.base||s.us.deckCount<4)return null;
  const face=a.attacks.filter(x=>x.action.target===s.them.leader.id)
    .reduce((v,x)=>v+(firstOf(s.mine,x.action.attacker)?.attack||0),0);
  if(face+(s.old?6:0)>=s.foe)return null;
  if(a.attacks.some(x=>firstOf(s.mine,x.action.attacker)?.defense===1))return null;
  const heir=a.play(HEIR);
  const small=s.enemy.filter(c=>c.defense<=2).length;
  if(heir&&!heir.off&&!s.enemy.some(burning)&&s.us.field.length<5&&s.low&&
    (small>=2||small&&s.enemy.length>=3&&a.crest))
    return use(heir,'承压先下继承者，入场全场伤害再扫一次，同时触发五妹');
  const fang=a.play(FANG);
  if(s.mid&&!s.old&&s.overflow&&fang&&s.pp>fang.fee&&small>=2&&
    !s.enemy.some(burning)&&s.mid.defense>=2)return null;
  const priority=urgent(s,s.old?7:4)[0];
  if(!priority||priority.defense<=3&&s.old&&(a.crest||a.nation))return null;
  const direct=[a.play(FLAME),a.play(CLAW)].filter(x=>x&&
    shot(x.k)+(s.old?3:0)>=priority.defense).sort((x,y)=>x.fee-y.fee);
  if(!direct.length)return null;
  return use(direct[0],s.old?'高攻或尊荣在场，先用法术配合绝杰打3去除，再考虑烈绝':
    '先用法术解高攻随从，同时触发烈绝看二');
}

function resolveTop(s,def,discount=false){
  const {old,mid,base,crest,nation,oldEvo,overflow,enemy,us,mine,pool,chain,burst,low,pp,clear}=s;
  const cost=Math.max(0,(costs[def]??10)-(discount?3:0));
  const enough=discount?cost<=pp:true, monsters=enemy.length;
  const full=us.field.length>=5, target=monsters>0;
  const canPing=!!(old||mid||base||has(mine,ADEPT));
  let score=15;
  switch(def){
    case HEIR: score=(monsters>=2?73:25)+(clear?22:0)+((old||mid)?24:0);break;
    case MID: score=(chain?80:61)+(crest||nation?16:0)-(has(pool,MID)?11:0);break;
    case OMEN: score=(oldEvo?burst?89:68:10)+(crest||nation?13:0)-(has(pool,OMEN)?10:0);break;
    case MANIFEST: score=(crest?24:68)+(overflow?13:0);break;
    case CONGREGANT: score=overflow?45:(crest||nation?55:28);break;
    case ZEALOT:score=canPing?62:target?38:20;break;
    case SUPPLICANT:score=overflow||us.maxPlayPoints<=3?58:24;break;
    case NATION:score=nation?33:55;break;
    case FLAME:case CLAW:score=target?(def===FLAME?46:40):9;break;
    case TORCH:case SNEER:score=canPing?48:27;break;
    case APOSTLE:score=43;break;
    case ADEPT:score=overflow?56:26;break;
    case DRAIN:score=target?36:18;break;
    case HUNGER:score=low?36:16;break;
    case FANG:score=overflow&&mid?100:32;break;
  }
  if(!discount){
    if(us.maxPlayPoints<=2&&!pool.some(c=>c.type==='follower'&&c.cost<=2)){
      if(def===SUPPLICANT)score+=52;
      if(def===ZEALOT)score+=24;
    }
    if((def===MID||def===OMEN)&&us.maxPlayPoints<=2)score-=32;
    return score;
  }
  if(!enough)return score*.15;
  if(full&&!selfSpell(def))return score*.08;
  if((def===CLAW||def===FLAME)&&!target)return 4;
  if(def===DRAIN&&pressure(s)&&!enemy.some(burning)&&enemy.some(c=>
    c.attack>=3&&c.defense<=3))return 165;
  if(shot(def)&&urgent(s,shot(def)+(old?3:0)).length)return 198;
  // Only count known ways to both enable evolution and damage Galmieux after
  // evolving. A crest on the board alone may already have been consumed.
  if(def===OMEN&&mid&&!base&&!old&&oldEvo&&pp>=2&&!low&&us.field.length<=3){
    const reusable=us.cemetery.some(c=>[SNEER,ZEALOT,TORCH,NATION].includes(c.def)||
      (target&&[CLAW,FLAME].includes(c.def))||(overflow&&c.def===SUPPLICANT));
    const paid=pp-2+Number(us.evolutionPoints>0)>=2;
    const spare=pp>=3&&pool.some(c=>[TORCH,FANG,SNEER,NATION].includes(c.def)||(target&&c.def===CLAW));
    if(reusable&&(paid||nation||spare||has(us.cemetery,SNEER)))return 210;
  }
  const repeat=def===ZEALOT||def===NATION||def===TORCH||def===SNEER||
    def===CLAW||def===FLAME||(def===MANIFEST&&!crest)||
    (overflow&&[SUPPLICANT,CONGREGANT,ADEPT].includes(def))||def===HEIR;
  if(repeat&&canPing)score+=chain?77:54;
  if(overflow&&def===SUPPLICANT&&low)score+=27;
  if([FLAME,CLAW].includes(def)&&enemy.some(c=>c.attack>=3&&c.defense<=(def===FLAME?4:3)))score+=42;
  if(def===NATION&&us.field.length===4&&old&&mid)score+=15;
  if(old&&mid&&[ZEALOT,CONGREGANT,HEIR].includes(def))score+=27;
  if(overflow&&mid&&def===MANIFEST&&s.foe<=8)score+=30;
  if(us.deckCount<5&&[TORCH,FLAME].includes(def))score-=30;
  return score+(cost===0?12:0);
}

function selfTarget(s,c){
  if(!c||c.abilitiesLost)return -10;
  const {enemy,us,old,mid,base,chain,burst,overflow,oldEvo,foe}=s;
  let n=2;
  if(c===old)n=foe<=3?400:burst||s.low?160:121;
  else if(c===base&&oldEvo)n=c.damage===0?179:52;
  else if(c===mid&&us.deckCount>=3)n=(chain?144:105)-(c.defense===1&&overflow&&foe<=5?45:0);
  else if(c.def===HEIR&&enemy.length)n=47+enemy.reduce((v,x)=>v+(x.defense===1?27:6),0);
  else if(c.def===ADEPT&&enemy.length)n=76;
  else if(c.def===MANIFEST&&enemy.length&&!c.damage)n=68;
  else if(c.def===CONGREGANT&&!overflow&&!c.damage)n=91;
  else if(c.def===APOSTLE)n=51;
  else if(c.def===ZEALOT)n=foe<=1?300:32;
  if(c.defense===1&&n<50)n-=18;
  return n+.1*c.defense;
}

function chooseSelection(s,d,choices){
  const {us,them,mine,enemy,hand,ex,view,pool,mid,old,overflow,low,foe,blocked,pp}=s;
  const source=firstOf(mine,d.source)??firstOf(us.field,d.source)??firstOf(ex,d.source)??
    firstOf(view.resolution,d.source)??firstOf(hand,d.source)??firstOf(us.cemetery,d.source);
  const def=source?.def;
  const pick=(answer,reason)=>({answer,reason});
  const best=(score,reason)=>{
    let chosen=choices[0],high=-Infinity;
    for(const answer of choices){
      let val=0;
      for(const id of answer.cards)val+=score(id,d.candidateDefs[d.candidates.indexOf(id)]);
      if(val>high){high=val;chosen=answer;}
    }
    return pick(chosen,reason);
  };
  if(d.peek?.length){
    return best((id,k)=>resolveTop(s,k,true),'烈绝看二，选本轮付得起且能续自伤或解场的绝杰');
  }
  if(d.candidates.some(id=>us.cemetery.some(c=>c.id===id))){
    // Printed cost / legal replay are enforced by the decision and board space.
    return best((id,k)=>{
      const room=us.field.length<5;
      if(old&&shot(k)&&urgent(s,shot(k)+3).length&&(k!==FLAME||us.deckCount>1))
        return k===FLAME?177:176;
      if(k===ZEALOT&&room&&enemy.some(c=>c.attack>=4&&c.defense===1)&&
        !enemy.some(burning)&&mine.every(c=>c.defense>1))return 156;
      if(k===ZEALOT&&mid&&old&&room&&mid.defense>=2&&old.defense>=2&&
        !enemy.some(c=>c.def===BURN&&!c.abilitiesLost))return 155;
      if(k===FLAME&&enemy.length&&us.deckCount>1)return 125;
      if(k===CLAW&&enemy.length)return 106;
      if(k===TORCH&&us.deckCount>1)return 101;
      if(k===SNEER)return 92;
      if(!room)return -5;
      if(k===ZEALOT)return 109+(mid?20:0);
      if(k===NATION&&us.deckCount>2)return 96;
      if(k===SUPPLICANT&&overflow)return low?118:98;
      return 4;
    },'大五妹进化，从墓场重打能继续自伤的低费绝杰');
  }
  const canFace=d.candidates.includes(them.leader.id);
  if(canFace){
    if(def!==OMEN)return null;
    if(foe<=3)return best(id=>id===them.leader.id?1000:0,'进化绝杰打3越盾致死');
    if(s.style===4&&foe>9&&low&&!enemy.some(c=>c.def===BURN&&!c.abilitiesLost)){
      const kill=enemy.filter(c=>c.defense<=3&&d.candidates.includes(c.id)&&(c.attack>=3||ward(c)));
      if(kill.length)return best(id=>{const c=firstOf(kill,id);return c?30+threat(c):0;},
        '对方血线较高且我方承压，先用3伤解高攻或拆盾');
    }
    // Non-lethal pings affect both the next combat and the next trigger.
    // Let the seat's fair planner compare these lines including double hits.
    return null;
  }
  return best(id=>{
    const a=firstOf(mine,id);
    if(a)return selfTarget(s,a);
    const c=firstOf(enemy,id);
    return c?threat(c)+(c.defense===1?40:0):0;
  },'自伤目标，比较进化减费、烈绝补牌和进化绝杰打3');
}

// The EX zone exposes printed costs. Only infer a discount when a play
// is already legal while its printed cost exceeds the available PP.
function actions(s,choices){
  const plays=[],acts=[],evos=[],attacks=[];
  let end=null;
  for(const answer of choices){
    const a=answer.action;
    if(a.type==='endMainPhase'){end=answer;continue;}
    if(a.type==='attack'){attacks.push(answer);continue;}
    const c=firstOf(s.pool,a.card)??firstOf(s.us.field,a.card);
    if(!c)continue;
    const ex=!!firstOf(s.ex,a.card);
    const off=ex&&c.cost>s.pp;
    const fee=off?Math.max(0,c.cost-3):c.cost;
    const x={answer,c,k:c.def,ex,off,fee};
    if(a.type==='play')plays.push(x);
    else if(a.type==='activate'&&(c.def===CREST||c.def===NATION))acts.push(x);
    else if(a.type==='evolve')evos.push(x);
  }
  const play=k=>plays.find(x=>x.k===k&&x.ex)??plays.find(x=>x.k===k);
  const crest=acts.find(x=>x.k===CREST),nation=acts.find(x=>x.k===NATION);
  return {plays,acts,evos,attacks,end,play,crest,nation};
}
const use=(x,reason)=>x?{answer:x.answer,reason}:null;
const dangerous=s=>s.low||s.foe<=8||s.enemy.some(c=>c.def===BURN&&!c.abilitiesLost);
const intact=(s,k)=>s.mine.find(c=>c.def===k&&!c.abilitiesLost&&!c.damage);
const available=s=>s.us.field.filter(c=>c.def===NATION&&!c.engaged&&!c.abilitiesLost).length;
const conceal=k=>[NATION,FANG,TORCH,CLAW,FLAME,SNEER].includes(k);
const fodder=k=>[NATION,FANG,TORCH,SNEER].includes(k);
const canStart=(s,k)=>fodder(k)||k===ZEALOT||(s.enemy.length>0&&(k===CLAW||k===FLAME))||
  (s.overflow&&[SUPPLICANT,CONGREGANT,ADEPT].includes(k));
const freeNow=(s,a)=>a.acts.length+(!s.mine.length?available(s)+Number(s.crest):0);
const graveTick=s=>s.us.cemetery.some(c=>c.def!==FANG&&canStart(s,c.def)&&
  (costs[c.def]??10)<=2&&(selfSpell(c.def)||s.us.field.length<5));
function futureGalmieux(s){
  return has(s.pool,MID)||s.oldEvo&&has(s.pool,OMEN);
}
function rampTarget(s){
  if(s.overflow||dangerous(s)||s.power>4||s.enemy.length>2)return null;
  if(!futureGalmieux(s)&&!s.pool.some(c=>[SUPPLICANT,MANIFEST,ADEPT,CONGREGANT].includes(c.def)))return null;
  return intact(s,CONGREGANT);
}

function nationPick(s,d,choices){
  if(s.us.maxPlayPoints>5||dangerous(s)||s.us.hand.length>=7||s.us.deckCount<6)return null;
  const have=futureGalmieux(s),early=s.us.maxPlayPoints<3;
  const two=s.hand.some(c=>c.type==='follower'&&c.cost<=2);
  const need=early&&!two;
  const choose=(k,reason)=>{
    const id=d.candidates[d.candidateDefs.indexOf(k)];
    const answer=choices.find(x=>x.cards.length===1&&x.cards[0]===id);
    return answer?{answer,reason}:null;
  };
  if(need&&s.us.maxPlayPoints===2&&s.pp<2)return null;
  if(need)return choose(SUPPLICANT,'国度补前期守护，先确保二费有随从')??
    choose(ZEALOT,'国度补前期随从，二费可用全场伤害')??null;
  if(!have&&(s.us.maxPlayPoints>=3||two)){
    const gal=choose(MID,'国度补烈绝，已留场上的国度用来启动')??
      (s.oldEvo?choose(OMEN,'国度补绝杰，保留可控的进化减费'):null);
    if(gal)return gal;
  }
  if(!s.crest&&!has(s.pool,MANIFEST)&&s.us.maxPlayPoints<=4){
    const engine=choose(MANIFEST,'国度找显现，铺可重复使用的自伤来源');
    if(engine)return engine;
  }
  if(have&&!has(s.hand,NATION)&&available(s)<=1&&s.us.maxPlayPoints>=3&&s.power<=3)
    return choose(NATION,'国度再找国度，留可控的免费来源给下轮');
  return null;
}

// No Galmieux on the field: compare a concrete removal/ramp this turn
// with the actual cost of starting next turn. Never pass over an attack,
// an evolution, a useful board development, or a potentially lethal race.
function prepare(s,a){
  const {us,mine,enemy,style,pool,pp,overflow}=s;
  const cap=us.maxPlayPoints,next=Math.min(10,cap+1);
  const future=futureGalmieux(s),soon=future&&next>=5;
  const hasGalPlay=a.play(MID)||s.oldEvo&&a.play(OMEN);
  if(dangerous(s)||s.myLife-s.power<7||s.power>5||enemy.length>2||us.deckCount<5)return null;
  const sourceCount=available(s)+Number(s.crest), spare=sourceCount>=2;
  const healer=a.play(SUPPLICANT);
  const high=enemy.some(c=>c.attack>=3||[BREAK,SWEEP].includes(c.def));
  const clear=enemy.some(c=>c.defense===1)&&has(mine,HEIR)||
    enemy.some(c=>c.defense<=2)&&intact(s,MANIFEST)||
    enemy.some(c=>c.defense<=3)&&has(mine,ADEPT);
  const immediate=clear&&(high||enemy.length>=2||style===4);
  const otherGate=pool.some(c=>c.cost<=next-5&&fodder(c.def));
  const ready=a.crest||a.nation;
  const ramp=rampTarget(s);
  const attack=a.attacks.length>0;
  // A crest refreshes. Midrange pressure or a useful ramp can justify
  // spending a Nation; a lone 1-attack follower usually cannot.
  if(!hasGalPlay&&ready&&ramp&&!immediate&&!attack&&
     (cap!==3||a.crest||s.power<=3)){
    const unlock=cap===3||cap===6;
    if(a.crest||spare||otherGate||unlock||cap===4&&pool.some(c=>fodder(c.def)))
      return use(ready,'团结者提高上限，优先用会刷新的纹章，检查下轮仍有启动费');
  }
  if(hasGalPlay)return null;
  if(a.crest&&a.nation&&clear&&intact(s,MANIFEST)&&!attack&&!ramp)
    return use(a.crest,'纹章先用，显现可解随从且下轮仍有国度');
  if(attack||a.evos.length||high&&immediate)return null;
  if(healer&&enemy.length&&cap<=3)return null;
  const nation=a.play(NATION),manifest=a.play(MANIFEST);
  const canPlant=us.field.length<=3&&sourceCount<2;
  if(!overflow&&manifest&&!s.crest&&canPlant&&cap>=3&&pp===3&&!high&&
    (cap===3||soon)&&!a.play(HEIR))
    return use(manifest,'显现铺纹章，三费先站场，下轮可免费自伤');
  if(!future)return null;
  if(canPlant&&nation&&pp===1&&soon&&!sourceCount&&!immediate&&
    !high&&a.plays.every(x=>x.k===NATION))
    return use(nation,'提前放国度，余下一费换取下轮零费启动与看二');
  if(!soon||!a.end||immediate||high&&enemy.some(c=>c.defense<=4)||us.hand.length>=7)return null;
  if(a.crest||a.plays.some(x=>!conceal(x.k)||x.k===NATION||x.off))return null;
  if(!a.nation&&!a.plays.length)return null;
  if(has(mine,APOSTLE)||has(mine,ZEALOT)||ramp)return null;
  if(a.play(SNEER)&&s.oldEvo&&has(pool,OMEN)&&!has(us.cemetery,SNEER))return null;
  if(a.plays.some(x=>x.k===FLAME||x.k===CLAW&&enemy.some(c=>c.defense<=3)||
    [SNEER,FANG].includes(x.k)&&enemy.some(c=>c.defense===1)))return null;
  // Compare the number of sources that can actually be paid for after
  // a five-cost play, not just the number of cards bearing the trait.
  const left=next-5, cheap=pool.filter(c=>fodder(c.def)&&c.cost<=left).length;
  const saved=sourceCount+Math.min(left,cheap);
  if(!saved||saved>2)return null;
  const valueNow=clear?1:0;
  const valueLater=(saved===1?3:2)+(has(pool,MID)?1:0);
  if(valueLater<=valueNow)return null;
  if(a.nation&&!spare&&!a.plays.length&&!clear)
    return {answer:a.end,reason:'保留国度，下轮五妹有免费启动，本回合没有高价值去除'};
  if(a.plays.length&&left>=1&&!clear&&a.plays.every(x=>fodder(x.k)))
    return {answer:a.end,reason:a.play(FANG)?'保留灭牙，下轮有五妹和一费且当前全场伤害没有击杀':
      '保留一费自伤，下轮可接五妹，本轮没有交换收益'};
  return null;
}

// Estimate how many damaging actions can be funded. The preview does not
// credit unknown draws or an unknown card from the next look.
function countTicks(s,a,budget,skip){
  if(budget<0)return -1;
  let n=0,left=budget;
  const prices=a.plays.filter(x=>x!==skip&&canStart(s,x.k)).map(x=>x.fee).sort((x,y)=>x-y);
  for(const fee of prices){if(left<fee)break;left-=fee;n++;}
  return n;
}
function deploy(s,a){
  if(s.style===1||s.style===4||s.low||s.foe<=8||s.us.field.length>=4||s.us.deckCount<5)return null;
  if(s.enemy.length>=3||s.enemy.some(c=>c.def===BURN&&!c.abilitiesLost))return null;
  if(a.play(HEIR)&&s.enemy.length>=2||a.attacks.length&&s.power>=4)return null;
  const big=a.play(OMEN),mid=a.play(MID),free=freeNow(s,a),ep=Number(s.us.evolutionPoints>0);
  if(big&&s.oldEvo&&s.burst){
    const left=s.pp-big.fee;
    const grave=Number(graveTick(s)),sneer=Number(has(s.us.cemetery,SNEER));
    const paid=left>=2-ep?free+grave+countTicks(s,a,left-2+ep,big):0;
    const discount=free+sneer+countTicks(s,a,left,big);
    const after=discount?discount-1+grave:0;
    if(Math.max(paid,after)>=2&&(!s.chain||!mid||s.power>=3||s.foe<=12))
      return use(big,'大五妹有进化费或自伤减费，已知资源支持进化后至少两发');
  }
  if(mid&&s.chain&&s.power<=4&&!(s.pp===5&&s.power>=4&&free<=1)){
    const left=s.pp-mid.fee;
    if(free||left>=1)return use(mid,'烈绝先站场，已能接免费来源或本回合生成的灭牙');
  }
  return null;
}

// Treat a stored Nation as a full card. A crest can be used again next
// turn. Compare them before the general development and combo rules.
function saveSource(s,a){
  const {us,enemy,mine,old,mid,base,pp,foe,power}=s;
  if(mid||base||!futureGalmieux(s)||us.deckCount<5||foe<=9||s.myLife-power<6||
    enemy.some(c=>c.def===BURN&&!c.abilitiesLost)||us.hand.length>7)return null;
  const quiet=power<=3&&enemy.length<=2;
  const noMove=!a.attacks.length&&!a.evos.length&&!a.plays.length&&a.end;
  const ramp=intact(s,CONGREGANT)&&!s.overflow;
  const clear=has(mine,HEIR)&&enemy.some(c=>c.defense===1)||
    has(mine,ADEPT)&&enemy.some(c=>c.defense<=3)||
    intact(s,MANIFEST)&&enemy.some(c=>c.defense<=2);
  if(old){
    if(!a.nation||!has(s.pool,MID)||!quiet||old.defense<2||foe<13)return null;
    // Avoid sacrificing a stored source merely to send a hit into a small
    // follower if an already available attack clears it with room to spare.
    if(old.defense>=4&&enemy.length<=2&&a.attacks.length&&
      !a.crest&&available(s)>=2&&pp===0){
      const trade=a.attacks.find(x=>{
        const c=firstOf(enemy,x.action.target);
        return x.action.attacker===old.id&&c&&c.attack<=1&&c.defense<=old.attack&&
          !c.keywords.includes('bane')&&!c.keywords.includes('drain');
      });
      if(trade)return {answer:trade,reason:'绝杰先交换，能吃掉低攻守护并留出体力和国度'};
    }
    if(noMove&&!a.crest&&enemy.length===0&&available(s)===1&&us.field.length<5)
      return {answer:a.end,reason:'保留最后一个国度，当前没有需解的随从，下轮烈绝可直接启动'};
    return null;
  }
  if(!a.nation||us.maxPlayPoints<3||us.field.length>=5)return null;
  if(ramp&&pp===1&&a.play(TORCH)&&!a.crest&&quiet&&us.maxPlayPoints>=4&&
    available(s)===1&&us.hand.length<=6&&us.deckCount>=7&&!a.attacks.length&&!clear)
    return use(a.play(TORCH),'团结者用一费自伤过牌跳费，保留国度供下轮零费启动');
  if(a.crest&&clear&&power<=5&&pp===0&&
    (has(mine,HEIR)||has(mine,ADEPT)||intact(s,MANIFEST)))
    return use(a.crest,'优先用纹章清场，留住可以跨回合储存的国度');
  const freeAtk=has(mine,APOSTLE)||has(mine,ZEALOT);
  if(!noMove||!quiet||ramp||freeAtk||available(s)>2)return null;
  const minor=enemy.length===1&&enemy[0].attack===1&&enemy[0].defense===1&&
    ![SWEEP,BREAK].includes(enemy[0].def);
  if(!clear||minor&&has(s.pool,MID)&&us.maxPlayPoints===4&&available(s)===1&&!s.crest)
    return {answer:a.end,reason:'留国度供下轮启动，当前自伤没有收益或只能解一个小随从'};
  return null;
}

const sweep=(s,x)=>x.k===FANG||x.k===ZEALOT||
  s.overflow&&(x.k===ADEPT||x.k===CONGREGANT);
function together(s,a){
  const {old,mid,foe,us,pp,enemy}=s;
  if(!old||foe<=6||us.deckCount<=5||enemy.some(c=>c.def===BURN&&!c.abilitiesLost))return null;
  const face=a.attacks.filter(q=>q.action.target===s.them.leader.id)
    .reduce((v,q)=>v+(firstOf(s.mine,q.action.attacker)?.attack||0),0);
  if(face+3>=foe)return null;
  if(!mid){
    const play=a.play(MID);
    if(!play||old.defense<2||us.field.length>3||!s.overflow||us.ex.length>=5)return null;
    // Galmieux, Ardent Disdain brings one Fang. Verify the second
    // simultaneous trigger and the space it needs before committing 5 PP.
    const spare=pp-play.fee-1;
    const second=a.plays.some(x=>sweep(s,x)&&x.fee<=spare&&
      (us.field.length<=3||x.k===FANG));
    if(spare<0||!second)return null;
    if(s.low&&enemy.some(c=>c.defense>5)&&s.power>s.myLife+6)return null;
    return use(play,'先下烈绝再全场自伤，进化绝杰仍有两次受伤体力，费用够灭牙及第二张');
  }
  const options=a.plays.filter(x=>sweep(s,x)&&
    (x.k===FANG||us.field.length<5)).sort((x,y)=>{
      const rank=p=>Number(p.k===FANG&&!mid.keywords.includes('storm')&&s.overflow)*8+
        Number(p.off)*4+Number(p.k===ADEPT)*2-p.fee;
      return rank(y)-rank(x);
    });
  if(!options.length)return null;
  const last=a.attacks.some(x=>firstOf(s.mine,x.action.attacker)?.defense===1);
  if(last&&!enemy.some(c=>c.defense===1)&&options[0].k!==ADEPT)return null;
  if(old.defense<=1&&a.attacks.some(x=>x.action.attacker===old.id&&x.action.target===s.them.leader.id))return null;
  return use(options[0],'双五妹同场，先用能同时触发两者的自伤，再分配单体伤害');
}

function evolve(s,a){
  const b=s.base;
  if(!b||!s.oldEvo)return null;
  const opts=a.evos.filter(x=>x.c===b);
  const firstFree=a.crest||a.nation;
  if(!opts.length){
    if(firstFree&&!b.damage&&b.defense>1&&!a.evos.length&&s.us.evolveDeck.some(c=>c.def==='BP05-053'&&!c.faceUp))
      return use(firstFree,'大五妹当前无法支付进化费，先用一次免费自伤争取零费进化');
    return null;
  }
  const canEp=opts.some(x=>x.answer.action.useEvolutionPoint);
  const extra= s.pp-1;
  const useEp=canEp&&(s.pp<2||countTicks(s,a,extra)>countTicks(s,a,extra-1)||
    a.plays.some(x=>x.fee===extra&&(x.k===MID||x.k===HEIR||x.k===SUPPLICANT)));
  const superNow=s.low||s.foe<=9;
  const rank=x=>Number(x.answer.action.useEvolutionPoint===useEp)*2+
    Number(x.answer.action.superEvolve===superNow);
  const pick=opts.sort((x,y)=>rank(y)-rank(x))[0];
  if(b.damage||s.pp<2-Number(useEp))return use(pick,'大五妹已受伤或已能低费进化，先取得进化后的打3能力');
  const paidPP=s.pp-2+Number(useEp);
  const pay=a.acts.length+countTicks(s,a,paidPP);
  const self=a.acts.length+countTicks(s,a,s.pp)-1;
  if(pay>self&&pay>0)
    return use(pick,'付费进化，扣除进化费后仍比先自伤多一次进化后触发');
  if(self>pay&&firstFree&&b.defense>1&&!s.low)
    return use(firstFree,'先自伤减免进化费，剩下费用可多打出自伤牌');
  if(graveTick(s)&&!firstFree&&self<=0)return use(pick,'先进化，从墓场免费重打可用的低费绝杰');
  return null;
}

function continueCombo(s,a){
  const {us,mid,old,base,enemy,foe,pp,style}=s;
  if(foe<=6||us.deckCount<4||style===1)return null;
  if(base){
    if(style===3||style===5||mid)return evolve(s,a);
    return null;
  }
  if(!mid&&!old||style===2&&!mid||style===3&&!old||style===4)return null;
  if(s.low&&(!old||enemy.length>=2)&&!mid)return null;
  const lastAttack=a.attacks.find(x=>[mid,old].some(c=>c&&c.id===x.action.attacker&&c.defense===1));
  if(lastAttack)return null;
  const burn=enemy.some(c=>c.def===BURN&&!c.abilitiesLost);
  const blast=a.play(FLAME),claw=a.play(CLAW);
  if(burn&&enemy.some(c=>c.def===BURN&&c.defense>=4)){
    if(blast)return use(blast,'苍炎先削减尊荣体力，后续打3能先解除反伤威胁');
    if(claw&&old)return use(claw,'炎爪先削减尊荣体力，保留其他自伤选择');
    if(s.low)return null;
  }
  // Both on the field. Prefer damage to both only if no unspent
  // attack would be lost. Spend a discounted EX card before a hand copy.
  if(old&&mid){
    const multi=a.plays.filter(x=>x.k===FANG||x.k===ZEALOT||s.overflow&&
      (x.k===ADEPT||x.k===CONGREGANT)).sort((x,y)=>x.fee-y.fee);
    if(multi.length&&!a.attacks.some(x=>firstOf(s.mine,x.action.attacker)?.defense===1))
      return use(multi[0],'双五妹同场，同时触发烈绝看二和进化绝杰打3');
  }
  if(mid&&!old&&s.oldEvo&&!s.low&&us.field.length<=3){
    const big=a.play(OMEN);
    if(big&&(big.off||big.ex||style===5)){
      const left=big?s.pp-big.fee:0;
      const pay=left+Number(us.evolutionPoints>0)>=2;
      const self=a.acts.length+countTicks(s,a,left,big)+Number(has(us.cemetery,SNEER));
      if((pay&&self||self>=2||self&&graveTick(s))&&s.us.deckCount>=5)
        return use(big,'烈绝接大五妹，尚有进化和进化后触发的已知手段');
    }
  }
  if(old&&!mid&&style===5&&!s.low&&us.field.length<=3&&a.play(MID)&&
    pp>a.play(MID).fee&&old.defense>=2&&enemy.length<=1)
    return use(a.play(MID),'进化绝杰接烈绝，留一费灭牙同时触发');
  if(a.crest)return use(a.crest,'纹章先用，本轮免费触发，保留一次性来源');
  if(a.nation&&us.field.length>=4)
    return use(a.nation,'国度先用，腾出场位再结算减费牌或墓场重打');
  const direct=a.plays.filter(x=>canStart(s,x.k)&&x.off&&x.fee===0);
  if(direct.length){
    const rank=x=>x.k===FLAME||x.k===CLAW?4:x.k===SUPPLICANT&&s.low?5:x.k===NATION?3:2;
    return use(direct.sort((x,y)=>rank(y)-rank(x))[0],'先打本轮减费的免费自伤牌，保留手牌和场上国度');
  }
  if(a.nation&&mid&&us.deckCount>=5)return use(a.nation,'国度启动烈绝，留下费用给本次看二');
  if(a.nation&&old&&old.defense>1)return use(a.nation,'国度触发进化绝杰打3，保留手牌中的自伤');
  if(mid&&a.play(FANG)&&s.overflow&&!mid.keywords.includes('storm')&&mid.defense>1)
    return use(a.play(FANG),'觉醒灭牙触发烈绝并给予疾驰');
  if(a.plays.some(x=>x.k===HEIR)&&enemy.length>=2)return null;
  if(s.low||burn||enemy.length>=3||a.attacks.length)return null;
  const ready=a.plays.filter(x=>canStart(s,x.k)&&x.fee<=pp);
  if(!ready.length)return null;
  const rank=x=>Number(x.ex)*3+Number(x.k===FLAME||x.k===CLAW)*2+
    Number(x.k===SUPPLICANT||x.k===TORCH||x.k===NATION)-x.fee;
  return use(ready.sort((x,y)=>rank(y)-rank(x))[0],'续自伤，先用EX和可兼顾去除的低费牌');
}
export function chooseAgentAction(view,{choices,round=1,style=0}){
  const d=view.decision;
  if(!choices?.length||!d||d.player!==view.viewer)return null;
  const basePick=baseline(view,{choices});
  if(!style||basePick)return basePick;
  if(choices.length<2||view.activePlayer!==view.viewer||
    (d.type!=='mainPhase'&&d.type!=='selectCards'))return null;
  const s=context(view,style);
  if(d.type==='selectCards'){
    const src=[...s.mine,...s.ex,...s.us.field,...view.resolution,...s.us.cemetery].find(c=>c.id===d.source);
    if(d.peek?.length&&src?.def===NATION)return nationPick(s,d,choices);
    if(d.peek?.length&&src?.def===MID&&s.us.deckCount>=3&&style!==1){
      if(s.low&&!s.old&&!s.base&&style===3)return null;
      if(s.enemy.some(c=>c.def===BURN&&!c.abilitiesLost)&&s.pp<=1&&!s.old)return null;
      return chooseSelection(s,d,choices);
    }
    if(d.reason!=='target')return null;
    // Redirect an ally hit from the draw engine only when the extra
    // three is needed. Keep enemy targeting with the combat planner.
    if(shot(src?.def)&&s.old&&s.mid&&d.min===1&&d.max===1&&
      urgent(s,shot(src.def)+3).some(c=>c.defense>shot(src.def))){
      const answer=choices.find(x=>x.cards.length===1&&x.cards[0]===s.old.id);
      if(answer)return {answer,reason:'需要补3伤才能解高攻或尊荣，优先自伤进化绝杰'};
    }
    if(d.candidates.includes(s.them.leader.id))return chooseSelection(s,d,choices);
    if(!s.old&&!s.mid&&!s.base){
      if(!src||![NATION,CREST].includes(src.def))return null;
      const ramp=rampTarget(s);
      if(!ramp||s.enemy.some(c=>c.defense<=2)&&(intact(s,MANIFEST)||has(s.mine,HEIR)))return null;
      const answer=choices.find(x=>x.cards.length===1&&x.cards[0]===ramp.id);
      return answer?{answer,reason:'团结者受伤提高上限，保留下一轮的嘉鲁蜜儿路线'}:null;
    }
    if(style===1||style===4)return null;
    if(src?.def===OMEN&&s.burst&&d.candidates.some(id=>firstOf(s.us.cemetery,id)))
      return chooseSelection(s,d,choices);
    const aimsAtUs=d.candidates.some(id=>firstOf(s.mine,id));
    if(!aimsAtUs||!src||![CREST,NATION,CLAW,TORCH,FLAME,SNEER,ADEPT,SUPPLICANT].includes(src.def))return null;
    if((s.low||s.foe<=6||!s.mid&&!s.old)&&d.candidates.some(id=>firstOf(s.enemy,id)))return null;
    if(style===2&&!s.mid||style===3&&!s.old&&!s.base)return null;
    return chooseSelection(s,d,choices);
  }
  const a=actions(s,choices);
  const saved=saveSource(s,a);
  if(saved)return saved;
  const pair=together(s,a);
  // Two area hits plus one Galmieux hit per target clear up to five
  // defense. Two larger attackers need a direct answer before setup.
  if(pair){
    const tall=s.enemy.filter(c=>c.attack>=4&&c.defense>5);
    return tall.length>=2?relief(s,a)??pair:pair;
  }
  if(!s.mid&&!s.base&&!s.old)return prepare(s,a)??deploy(s,a);
  if(s.low&&!s.mid&&!s.old&&s.base&&s.enemy.length>=3)return null;
  if(s.enemy.some(c=>c.def===BURN&&!c.abilitiesLost)&&a.attacks.some(x=>
     firstOf(s.mine,x.action.attacker)?.defense===1))return null;
  // Let the planner compare the final trigger with combat, including
  // damage to our remaining followers before the next turn.
  if(s.old&&!s.mid&&!s.base&&a.crest&&!a.plays.length&&!a.evos.length&&s.foe>3&&
    (!a.attacks.length||!s.pp))return null;
  // Only displace a forced chain. Where the seat already compares combat
  // lines, leave the removal target and subsequent attack order together.
  const combo=continueCombo(s,a);
  return combo?relief(s,a)??combo:null;
}
