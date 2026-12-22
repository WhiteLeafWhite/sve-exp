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
  '沿用原龙席铺场和攻防规划，补充可兑现的低费连锁。',
  '烈绝看二。优先拿本轮可自伤的减费牌，费用足再联动进化绝杰。',
  '进化绝杰。保留自伤次数，复用墓场低费牌，非致死大多交规划器选目标。',
  '抗压。优先解能击杀的高攻和威胁，危险回合交规划器比较扫场。',
  '综合。烈绝找自伤和绝杰，双五妹同场优先全场伤害，保留攻防规划。',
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
  // Only count known ways to both enable evolution and damage Galmieux after
  // evolving. A crest on the board alone may already have been consumed.
  if(def===OMEN&&mid&&!base&&!old&&oldEvo&&pp>=2&&!low&&us.field.length<=3){
    const reusable=us.cemetery.some(c=>[SNEER,ZEALOT,TORCH,NATION].includes(c.def)||
      (target&&[CLAW,FLAME].includes(c.def))||(overflow&&c.def===SUPPLICANT));
    const paid=pp-2+Number(us.evolutionPoints>0)>=2;
    const spare=pp>=3&&pool.some(c=>[TORCH,FANG,SNEER,NATION].includes(c.def)||(target&&c.def===CLAW));
    if(reusable&&(paid||nation||spare||has(us.cemetery,SNEER)))return 184;
  }
  const repeat=def===ZEALOT||def===NATION||def===TORCH||def===SNEER||
    def===CLAW||def===FLAME||(def===MANIFEST&&!crest)||
    (overflow&&[SUPPLICANT,CONGREGANT,ADEPT].includes(def))||def===HEIR;
  if(repeat&&canPing)score+=chain?77:54;
  if(old&&mid&&[ZEALOT,CONGREGANT,HEIR].includes(def))score+=27;
  if(overflow&&mid&&def===MANIFEST&&s.foe<=8)score+=30;
  if(us.deckCount<5&&[TORCH,FLAME].includes(def))score-=30;
  return score+(cost===0?12:0);
}

function selfTarget(s,c){
  if(!c||c.abilitiesLost)return -10;
  const {enemy,us,old,mid,base,chain,burst,overflow,oldEvo,foe}=s;
  let n=2;
  if(c===old)n=foe<=3?400:burst?160:121;
  else if(c===base&&oldEvo)n=c.damage===0?119:52;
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
  if(d.reason==='wardEnterEngaged')return pick(choices[0],'入场先直立，保留攻击选择');
  if(d.reason==='wardEngage')return best(id=>{
    const c=firstOf(mine,id);
    if(!c)return -1;
    if(low||s.power>=3)return 12;
    if(c.def===HEIR&&c.defense>2&&!c.evolvedWith)return -4;
    return enemy.length?3:1;
  },'按公开攻击力决定横置守护');
  if(d.reason==='handLimitDiscard'||d.reason==='discard'||d.reason==='cost')
    return best((id,k)=>-resolveTop(s,k)+(hand.filter(c=>c.def===k).length>1?16:0),
      '优先弃重复且本回合用不到的牌');
  if(d.reason==='fieldLimitKeep'||d.reason==='exLimitKeep')
    return best((id,k)=>k===CREST?190:k===OMEN||k===MID?182:k===NATION?20:resolveTop(s,k),
      '保留连续自伤与后续减费的关键牌');
  if(d.peek?.length){
    const discounted=def===MID||(!def&&d.peek.length===2&&!!mid);
    return best((id,k)=>resolveTop(s,k,discounted),discounted?
      '中五妹看二，按本回合减三后的费用和自伤次数选进EX':'按曲线与后续自伤选择公开候选');
  }
  if(d.reason!=='target')return pick(choices[0],'使用当前合法选择');
  if(d.candidates.some(id=>us.cemetery.some(c=>c.id===id))){
    // Printed cost / legal replay are enforced by the decision and board space.
    return best((id,k)=>{
      const room=us.field.length<5;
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
  const reduction=def===DRAIN?3:def===HUNGER?2:0;
  if(reduction){
    return best(id=>{
      const c=firstOf(enemy,id);
      if(c)return c.defense<=reduction?95+threat(c):-90+c.defense;
      const a=firstOf(mine,id);
      if(!a)return -100;
      return a.defense>reduction&&!a.engaged?(a.keywords.includes('storm')?80:34)+a.attack:-50;
    },'减防优先拆盾，缺少击杀目标时强化可攻击随从');
  }
  const damage=def===FLAME?4:def===CLAW||def===ADEPT?3:
    def===MANIFEST||def===SUPPLICANT&&source.evolvedWith?2:
    def===HEIR?1:def===SUPPLICANT||def===SNEER?1:2;
  return best(id=>{
    const a=firstOf(mine,id);
    if(a)return selfTarget(s,a);
    const c=firstOf(enemy,id);
    if(!c)return 0;
    return (c.defense<=damage?52:0)+threat(c)+Math.min(c.defense,damage)+(blocked&&ward(c)?5:0);
  },'比较自伤触发、拆盾伤害和对面下轮场攻');
}

function main(s,choices){
  const {us,them,mine,enemy,pool,ex,hand,overflow,pp,foe,myLife,clear,chain,burst,
    old,mid,base,oldEvo,crest,nation,blocked,low,style}=s;
  const plays=[],active=[],evolves=[],attacks=[];
  let winner=choices[0],score=-Infinity,why='保留现有资源';
  const offer=(p,value,reason)=>{
    if(p&&value>score){score=value;winner=p;why=reason;}
  };
  for(const opt of choices){
    const a=opt.action;
    if(a.type==='play'){
      const c=firstOf(pool,a.card);
      if(c)plays.push({opt,c,k:c.def});
    }else if(a.type==='activate'){
      const c=firstOf(ex,a.card)??firstOf(us.field,a.card);
      if(c)active.push({opt,c,k:c.def});
    }else if(a.type==='evolve'){
      const c=firstOf(mine,a.card);
      if(c)evolves.push({opt,c,k:c.def});
    }else if(a.type==='attack'){
      const c=firstOf(mine,a.attacker);
      if(c)attacks.push({opt,c,to:firstOf(enemy,a.target),face:a.target===them.leader.id});
    }else if(a.type==='endMainPhase')offer(opt,0,'不消耗留给下轮的自伤手段');
  }
  const attacksFace=attacks.filter(x=>x.face);
  const faceTotal=attacksFace.reduce((n,x)=>n+x.c.attack,0);
  if(faceTotal>=foe&&attacksFace.length){
    const opt=attacksFace.sort((a,b)=>b.c.attack-a.c.attack)[0].opt;
    return {answer:opt,reason:'按当前能攻击主战者的随从合计伤害，先打出致胜攻击'};
  }
  const n=enemy.length, walls=enemy.filter(ward);
  const gal=!!(old||mid||base);
  // Without a friendly target the engine omits the activation. A ready
  // nation or a crest can become usable as soon as Galmieux enters.
  const hasSource=active.length>0 || (!mine.length && (crest ||
    us.field.some(c=>visible(c)&&c.def===NATION&&!c.engaged&&!c.abilitiesLost)));
  const future=pool.some(c=>c.def===MID||c.def===OMEN&&oldEvo);
  const sourceReady=hasSource||has(us.cemetery,SNEER);
  const canPay=pp+(us.evolutionPoints>0?1:0);
  const heir=mine.find(c=>c.def===HEIR);
  const canOld=evolves.some(x=>x.k===OMEN);
  const canHeir=evolves.some(x=>x.k===HEIR);
  const useLong=chain&&us.deckCount>=5;
  const needs=base&&oldEvo&&!canOld;
  const stormMid=mid&&mid.keywords.includes('storm');
  const burn=enemy.filter(c=>c.def===BURN&&!c.abilitiesLost).length;
  const damageRisk=burn*enemy.length;
  const sweepScore=amount=>enemy.reduce((sum,c)=>sum+(c.defense<=amount?9+threat(c)*.65:3),0);
  const selfBest=Math.max(-30,...mine.map(c=>selfTarget(s,c)));
  const endangered=mine.some(c=>c.defense===1&&c.attack>0&&!c.engaged);
  const possibleTick=plays.some(p=>selfSpell(p.k)||p.k===ZEALOT||
    p.k===HEIR||(overflow&&[SUPPLICANT,CONGREGANT,ADEPT].includes(p.k)));
  const safe=damageRisk<myLife;
  const wantMid=plays.some(p=>p.k===MID&&us.deckCount>=4&&(hasSource||p.c.cost<pp));
  const wantOld=plays.some(p=>p.k===OMEN&&oldEvo&&(sourceReady||canPay>=p.c.cost+2||p.c.cost<pp));
  for(const {opt,c,to,face} of attacks){
    const disposable=c.defense<=1&&possibleTick;
    if(face)offer(opt,disposable?176:(c===mid&&c.defense===1||c===old&&c.defense===1)?173:
      c.attack>=foe?1000:foe<=7?101+c.attack:45+c.attack,'先兑现能打脸的攻击，避免随从被下一次自伤送墓');
    if(!to)continue;
    const kill=to.defense<=c.attack,live=c.defense>to.attack&&!to.keywords.includes('bane');
    const saveEngine=(c===old||c===mid||c===base)&&!live&&(hasSource||possibleTick);
    const opens=kill&&walls.length===1&&ward(to);
    const value=kill?24+threat(to)+Number(live)*16+Number(opens)*12+
      (clear?9:0)+(disposable?55:0)-Math.max(0,c.attack-to.defense)*2:
      blocked?9+Math.min(c.attack,to.defense):1;
    offer(opt,!safe&&burn&&kill?-2:saveEngine?3:value,
      kill?'按能否活下和拆盾后的攻击选择交换':'先削减挡路的守护');
  }
  for(const {opt,c,k} of evolves){
    const a=opt.action;
    const ep=a.useEvolutionPoint?1.2:0;
    const sep=a.superEvolve;
    const bonus=ep+(sep?(k===HEIR?48:myLife<=7||foe<=5?4:-6):0);
    if(k===OMEN){
      // A paid evolution preserves the limited supply of one-damage triggers.
      const useFree=!c.damage&&hasSource&&canPay>=2&&pp<=3&&
        active.length>=2&&!burst&&foe>6;
      offer(opt,(useFree?109:225)+bonus,'大五妹先进化，墓场绝杰和后续每次能力伤害均可接打3');
    }else if(k===HEIR){
      const hits=sep?4:2;
      const kill=sep&&foe<=4;
      offer(opt,kill?950:(!safe&&sep?44:86+sweepScore(hits)+bonus+
        (old||mid?25:0)+(low?20:0)),'继承者进化触发全场与单边伤害，超进化另打脸4');
    }else if(k===SUPPLICANT){
      offer(opt,(n?75:20)+bonus+(n&&us.maxPlayPoints<=3?35:0),'祈祷者进化打2并准备交换');
    }else if(k===APOSTLE){
      offer(opt,(hand.length&&us.deckCount>4?76:21)+bonus,'使徒进化弃牌换两张绝杰');
    }else if(k===HUNGER){
      offer(opt,(n||us.deckCount>4?65:12)+bonus,'进化饥饿，按对方体力处理守护');
    }
  }
  for(const {opt,k} of active){
    const free=k===CREST;
    if(!free&&k!==NATION)continue;
    let value=selfBest>=50?91:0;
    if(old)value=foe<=3?820:179;
    else if(needs)value=185;
    else if(mid&&us.deckCount>=3)value=useLong?167:148;
    else if(canOld)value=112;
    else if(wantMid||wantOld)value=-2;
    else if(has(mine,CONGREGANT)&&!overflow)value=98;
    else if(heir&&n)value=87+sweepScore(1);
    else if(has(mine,ZEALOT)&&foe===1)value=500;
    else if(has(mine,APOSTLE)&&!blocked)value=72;
    else if(n===0&&!free)value=-2;
    if(!free&&!gal&&!heir&&future&&s.power<=5&&!has(mine,CONGREGANT))value=-1;
    if((mid||old)&&hasSource&&us.field.length===5&&!free)value+=3;
    if(free&&value>0)value+=2;
    offer(opt,value,free?'使用本轮0费纹章，优先给大五妹或中五妹':'消耗国度启动自伤并腾出场位');
  }
  for(const {opt,c,k} of plays){
    const fee=c.cost??costs[k], left=pp-fee;
    const fromEx=ex.some(x=>x.id===c.id);
    const free=fromEx&&fee===0;
    const extra=free?21:fromEx&&fee<costs[k]?12:0;
    const ping=old?127:mid&&us.deckCount>=3?118:needs?134:0;
    const hold=!gal&&future&&!low&&n<=1&&us.maxPlayPoints>=3;
    const cut=us.deckCount<=2;
    let val=8,whyPlay='按现有费用建立场面';
    if(k===NATION){
      val=(us.maxPlayPoints===1?115:ping?ping+3:us.field.length>=4?8:51);
      if(nation&&us.field.length>=3&&!gal)val=1;
      if(!hasSource&&(wantOld||wantMid)&&pp>=6)val=120;
      whyPlay='侮蔑之国看二，留下可控的自伤和场上绝杰';
    }else if(k===MANIFEST){
      val=!crest?97:overflow?63:44;
      if(!crest&&gal)val=136;
      if(!crest&&us.maxPlayPoints<=3)val=109;
      if(overflow&&!blocked&&foe<=3)val=810;
      whyPlay='显现铺纹章，觉醒后同时准备疾驰';
    }else if(k===MID){
      val=us.deckCount<4?21:(hasSource||left>=1)?(chain?154:122):55;
      if(mid||old)val-=46;
      if(wantOld&&burst&&(!chain||foe<=12))val-=29;
      if(low&&n>=3)val-=25;
      whyPlay='中五妹先拿灭牙，按国度、纹章和减费牌连续看二';
    }else if(k===OMEN){
      val=oldEvo?(sourceReady||left+Number(us.evolutionPoints>0)>=2||left>=1)?
        (burst?155:121):35:19;
      if(old||base)val-=60;
      if(mid&&!old&&!base&&oldEvo&&!low&&us.field.length<=3&&
        (sourceReady||left+Number(us.evolutionPoints>0)>=2||left>=1))val+=80;
      else if(mid&&us.deckCount>=4&&left===0&&!hasSource)val-=65;
      if(low&&n>=3)val-=23;
      whyPlay='大五妹准备进化，先预留一次自伤或直接支付进化费';
    }else if(k===HEIR){
      const awake=us.field.length+ex.length>0;
      const superNow=us.superEvolutionPoints>0&&us.turnsPassed>=(s.view.firstPlayer===s.view.viewer?7:6);
      const can=canEvolve(us,'BP20-058')&&left+Number(us.evolutionPoints>0)>=1;
      const hits=(awake?2:0)+(can?(superNow?4:2):0);
      val=(n?65:13)+sweepScore(hits)+(clear?23:0)+(can&&superNow?25:0);
      if(n>=3&&hits>=3)val+=32;
      if(gal&&awake)val=Math.max(val,122);
      if(!n&&!gal&&!can)val=2;
      if(can&&superNow&&foe<=4)val=720;
      whyPlay='继承者利用场上或EX绝杰启动扫场，留进化费用';
    }else if(k===ZEALOT||k===FANG||k===CONGREGANT&&overflow){
      const finish=k===ZEALOT&&foe<=1;
      val=finish?800:Math.max(ping,heir?92:hold?-10:k===FANG?0:24)+sweepScore(heir?2:1);
      if(!gal&&!heir&&!n&&k===FANG)val=0;
      if(mid&&k===FANG&&overflow&&!stormMid)val+=21;
      if(mid&&old)val+=28;
      if(!gal&&!heir&&n&&!enemy.some(c=>c.defense===1)&&k===FANG)val=-3;
      if(!gal&&has(mine,CONGREGANT)&&!overflow)val+=55;
      if(endangered&&!gal)val-=6;
      whyPlay=k===FANG?'灭牙触发全场自伤，觉醒时给中五妹疾驰':'利用全场1伤同时启动多个触发';
    }else if(k===CONGREGANT){
      val=hasSource?95:56;
      whyPlay='先放团结者，能自伤时加快进入觉醒';
    }else if(k===TORCH||k===CLAW||k===FLAME||k===SNEER){
      const hit=k===CLAW?3:k===FLAME?4:k===SNEER?1:0;
      const kill=enemy.some(x=>x.defense<=hit);
      const ready=k===TORCH&&foe===1;
      const ability=heir||has(mine,ADEPT)||has(mine,APOSTLE)||has(mine,CONGREGANT);
      val=ready?820:ping?ping:kill?54:ability?44:hold?-3:k===SNEER&&n?17:0;
      if(kill&&low)val+=32;
      if(k===FLAME&&gal)val+=9;
      if((k===TORCH||k===FLAME)&&cut&&!ready)val=-60;
      if(!gal&&!kill&&!ability&&k!==SNEER&&!free)val=-3;
      if(!gal&&wantOld&&k===SNEER&&pp>=6&&!sourceReady)val=165;
      whyPlay='低费自伤兼顾过牌、去除和嘉鲁蜜儿触发';
    }else if(k===SUPPLICANT){
      val=overflow&&gal?126:low?76:n&&us.maxPlayPoints<=3?87:42;
      whyPlay='祈祷者守护争场，觉醒后用1伤续触发并回血';
    }else if(k===ADEPT){
      val=overflow&&gal?142:hasSource&&n?84:40;
      whyPlay='崇拜者觉醒后同时自伤两只，优先启动嘉鲁蜜儿';
    }else if(k===APOSTLE){
      val=hasSource?81:42;
      whyPlay='使徒准备进化补牌或靠自伤获得疾驰';
    }else if(k===DRAIN){
      val=enemy.some(x=>x.defense<=3)?63:mine.some(x=>x.defense>=4&&!x.engaged)?39:n?0:11;
      whyPlay='饥饿显现优先用减三防拆守护';
    }else if(k===HUNGER){
      val=(low?55:34)+(enemy.some(x=>x.defense<=2)?10:0);
      whyPlay='饥饿准备减防交换或低血吸血';
    }else if(k===SWEET){
      val=foe<=2?770:us.deckCount<=3?-20:has(mine,DRAIN)?104:62;
      whyPlay='甘露兼顾打脸、回复、补牌和消耗对手手牌';
    }
    if(!safe&&[ZEALOT,FANG,HEIR].includes(k)&&foe>4)val-=55;
    if(free&&us.field.length>=4&&c.type==='follower'&&k!==ZEALOT&&k!==SUPPLICANT&&k!==MANIFEST)val-=17;
    offer(opt,val+extra,whyPlay);
  }
  // Combat, uncertain development and lines that would spend a critical
  // resource on the wrong turn remain with the same planner as in style 0.
  if(score<117||!safe)return null;
  if(winner.action.type==='attack'&&score<170)return null;
  return {answer:winner,reason:why};
}

export function chooseAgentAction(view,{choices,round=1,style=0}){
  if(!choices?.length||!view.decision||view.decision.player!==view.viewer)return null;
  const basePick=baseline(view,{choices});
  if(!style||basePick)return basePick;
  const d=view.decision;
  if(choices.length<2||view.activePlayer!==view.viewer||
    (d.type!=='mainPhase'&&d.type!=='selectCards'))return null;
  const s=context(view,style);
  if(d.type==='selectCards'){
    const src=[...s.mine,...s.ex,...view.resolution,...s.us.cemetery].find(c=>c.id===d.source);
    if(d.peek?.length&&src?.def===MID&&s.us.deckCount>=3)return chooseSelection(s,d,choices);
    if(d.reason!=='target')return null;
    if(d.candidates.includes(s.them.leader.id))return chooseSelection(s,d,choices);
    if(!s.old&&!s.mid&&!s.base)return null;
    if(s.low&&style===4)return null;
    if(src?.def===OMEN&&s.burst&&d.candidates.some(id=>firstOf(s.us.cemetery,id)))
      return chooseSelection(s,d,choices);
    const aimsAtUs=d.candidates.some(id=>firstOf(s.mine,id));
    if(!aimsAtUs||!src||![CREST,NATION,CLAW,TORCH,FLAME,SNEER,ADEPT,SUPPLICANT].includes(src.def))return null;
    if((style===1||style===4)&&!s.mid)return null;
    if((s.low||s.foe<=6)&&d.candidates.some(id=>firstOf(s.enemy,id)))return null;
    return chooseSelection(s,d,choices);
  }
  if(s.us.maxPlayPoints<5||s.us.deckCount<4||s.foe<=6)return null;
  if(s.low&&(style===4||!s.old&&!s.mid&&!s.base))return null;
  if(!s.old&&!s.mid&&!s.base){
    if(!(s.burst&&has(s.pool,OMEN)&&s.oldEvo||s.chain&&has(s.pool,MID)))return null;
    if(s.enemy.length>=3||s.us.field.length>3)return null;
  }
  if(style===1&&(!s.mid||!s.ex.some(c=>c.def!==CREST&&c.cost===0)))return null;
  if(style===2&&!s.mid&&!has(s.pool,MID))return null;
  if(style===3&&!s.old&&!s.base&&!has(s.pool,OMEN))return null;
  return main(s,choices);
}
