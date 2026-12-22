// BP21 three Snake Priestesses vs wEE8K4. No mutable state or hidden zones.
// All answers come from enumerateAnswers(view.decision). The round is deliberately
// not used as a signal. One style always plays the same visible position the same way.
export const styles = Object.freeze([
  '均衡基线，前两费站场，光灿拆嘉鲁蜜儿，五费续铺',
  '一费抢攻，换找翼人和二费跟进，尽早兑现两点',
  '蛇祭司抗扫，优先一费三防和欧丝，留过两伤的守护',
  '后攻二费狐耳，留进化与空位，优先叫团员',
  '先补牌，团员进化和欧丝优于低费单铺',
  '先拿呜咽纹章，三盾强化旧攻击手，优先做五盾',
  '骑兵争场，呜咽进化优先第二骑兵和指定攻击',
  '压跳费，优先处理团结者、显现与公开自伤源',
  '抢在觉醒前压血，放弃低收益交换，保留有效场攻',
  '清掉能自伤的低防随从，主动交易狂信者和吸血随从',
  '防继承者，四费起已有三体时保存后续，扫后再铺',
  '纹章抗群伤，优先抬到二、三、五防和保留高防阻挡',
  '光灿优先，补足三守护后破坏，保住下回合的破坏来源',
  '优先五费尊荣，守护交换兑现进墓直伤',
  '留超进化给奥莉薇，回费后接欧丝或第二波低费',
  '希萝重建，优先复活贝尔解两防，再进化清场',
  '疾驰接力，保留翼人和翼战士，先铺大守护再给疾驰',
  '先保血线，优先回血与多重阻挡，降低觉醒直伤风险',
  '全体守护横置，维持可阻挡层数，降低单解后的穿透',
  '关键回合交公平搜索，重算穿守护斩杀和复杂换场'
]);

const BEL='BP21-091', BIRD='BP10-107', SNAKE='BP01-146', EUDIE='BP19-112',
  WING='BP15-109', KNIGHT='BP20-105', SARISSA='BP15-097', FOX='BP13-091',
  SOB='BP21-094', SHIRO='BP15-098', LIGHT='BP15-096', HONOR='BP06-090',
  OLIVIA='BP16-111', HECTOR='BP08-086', RIDER='BP21-T08', GUIDE='BP21-T09', CREST='BP21-T10';
const OLD='BP05-052', FLAME='BP15-057', NEW='BP20-056', HEIR='BP20-057',
  RAMP='BP20-062', FANATIC='BP08-063', NATION='BP20-067', MARK='BP20-T05',
  FANG='BP15-PR13', LEECH='BP20-113', RAVEN='BP15-113';
const EVO = {[BEL]:'BP21-092',[FOX]:'BP13-092',[KNIGHT]:'BP20-106',[SOB]:'BP21-095',[SHIRO]:'BP15-099',[OLIVIA]:'BP16-112'};
const visible=c=>c&&!c.hidden;
const living=c=>visible(c)&&c.type==='follower'&&!c.boxed;
const has=(c,k)=>!!c&&!c.abilitiesLost&&c.keywords?.includes(k);
const ward=c=>living(c)&&has(c,'ward');
const find=(arr,id)=>arr.find(c=>c.id===id);
const contains=(zone,def)=>zone.some(c=>visible(c)&&c.def===def);
const total=(items,term)=>items.reduce((n,x)=>n+term(x),0);
const result=(answer,reason)=>answer?{answer,reason}:null;
function best(items,score) {
  let picked, value=-Infinity;
  for(const item of items){const x=score(item);if(x>value){value=x;picked=item;}}
  return picked;
}

function opening(P,choices,first,s){
  const h=P.hand;
  if(h.some(c=>c.hidden))return null;
  const ones=h.filter(c=>c.cost===1).length,twos=h.filter(c=>c.cost===2).length;
  const have=id=>contains(h,id);
  const curve=ones>0&&(twos>0||ones>=2&&have(SOB));
  const evo=have(FOX)||have(KNIGHT);
  let keep=curve || (twos>=2 && (have(SOB)||evo||have(EUDIE))) ||
    (!first && evo && have(SOB)) || (have(BEL)&&ones>=2) || (ones>=3);
  if(s===1)keep=!!ones&&(twos>0||ones>1||have(SOB));
  if(s===2)keep=(have(SNAKE)&&!!(twos||have(SOB)||ones>=2))||(curve&&have(EUDIE))||(!first&&evo&&have(SOB));
  if(s===3&&!first)keep=have(FOX)||have(KNIGHT)&&!!(ones||have(SOB))||curve&&have(SOB);
  if(s===4)keep=(have(KNIGHT)||have(EUDIE)||have(FOX))&&(ones>0||twos>=2||have(SOB))||have(BEL)&&ones>=2;
  if(s===5||s===6)keep=have(SOB)&&!!(ones||twos)||curve&&(!first&&have(FOX)||ones+twos>=3);
  if(s===12)keep=have(LIGHT)&&ones+twos>=2||curve||evo&&have(SOB);
  if(s===13)keep=have(HONOR)&&ones+twos>=2||curve||evo&&have(SOB);
  if(s===17)keep=have(FOX)&&!first||have(KNIGHT)&&have(EUDIE)||curve||evo&&have(SOB);
  return result(choices.find(a=>a.redraw===!keep),keep?'保留早期曲线与后续动作':'整手重抽，寻找低费展开');
}

// The Dragon's visible resources influence priorities. Hidden answers are never
// assumed to exist. The Heir threshold is a stress case, not a hand prediction.
function position(view,s){
  const P=view.players[view.viewer],Q=view.players[1-view.viewer],us=P.field.filter(living),them=Q.field.filter(living);
  const n=us.filter(ward).length, room=5-P.field.length, hp=P.leaderDefense, life=Q.leaderDefense;
  const hasEx=id=>contains(Q.ex,id), open=contains(Q.field,NATION)||hasEx(MARK);
  const next=Math.min(10,Q.maxPlayPoints+1),overflow=next>=7;
  const danger=hp<=(s===17?18:12)||total(them,c=>c.attack)+(overflow?6:2)>=hp;
  const guards=them.filter(c=>ward(c)&&c.engaged);
  const fuel=open||hasEx(FANG)||hasEx(FANATIC)||hasEx('BP15-064');
  const anti=next>=4&&(Q.field.length>0||Q.ex.length>0)&&Q.field.length<5;
  const sweep=anti?(next>=5||Q.evolutionPoints?4:2):hasEx(FANG)||hasEx(FANATIC)||overflow&&hasEx(RAMP)?1:0;
  const evo=id=>P.evolveDeck.some(c=>visible(c)&&c.def===EVO[id]&&!c.faceUp);
  const canSEP=P.superEvolutionPoints>0&&Math.ceil(view.turn/2)>=(view.firstPlayer===view.viewer?7:6);
  const threat=c=>{
    let t=c.attack+0.3*Math.min(c.defense,6)+(ward(c)&&c.engaged?5:0);
    if(c.abilitiesLost)return t;
    if(c.def===OLD)t+=c.evolvedWith?(fuel?18:12):8;
    if(c.def===FLAME)t+=fuel?13:10;
    if(c.def===HEIR)t+=fuel?11:7;
    if(c.def===RAMP)t+=(next<7?7:1)+(s===7?10:0);
    if(c.def===NEW)t+=3+(s===7?6:0);
    if(c.def==='BP15-066')t+=5;
    if(c.def===FANATIC)t+=s===9?7:1.5;
    if(has(c,'drain')||c.def===LEECH||c.def===RAVEN&&life<=13)t+=s===9?8:3;
    return t;
  };
  return {P,Q,us,them,n,room,hp,life,guards,overflow,danger,sweep,evo,canSEP,threat,s,next};
}

function defend(x,d,choices){
  const {P,them,us,hp,overflow,danger,s,life,sweep}=x;
  if(d.reason==='wardEnterEngaged')
    return result(choices.find(a=>!a.cards.length),'入场先直立，保留攻击和横置能力');
  if(s===18)return result(best(choices,a=>a.cards.length),'结束阶段横置所有可用守护');
  const old=us.filter(c=>ward(c)&&c.engaged);
  const incoming=them.map(c=>c.attack).filter(a=>a>0).sort((a,b)=>b-a);
  // A possible Storm or removal only changes the margin, not the known damage.
  let cover=incoming.length+Number(overflow || danger)+Number(s===17&&x.next>=4);
  if(!incoming.length&&!danger&&!overflow)cover=0;
  if((danger&&incoming.length>0)||hp<=7)cover=5;
  if(s===8&&!danger&&!overflow&&life<11)cover=Math.max(0,cover-1);
  const score=a=>{
    const add=a.cards.map(id=>find(P.field,id)).filter(visible);
    const blocked=Math.min(cover,add.length+old.length);
    let value=blocked*12-add.length*2;
    for(const c of add){
      if(c.def===LIGHT||c.def===HONOR)value-=s===12||s===13?6:2;
      if(c.defense>sweep)value+=0.5;
      if(s===11||s===17)value+=0.12*Math.min(6,c.defense);
      value+=Math.min(6,c.attack)*0.04;
    }
    return value;
  };
  return result(best(choices,score),'已横置者也能挡，按场攻和觉醒追加守护');
}

function summonValue(id,x){
  const {n,room,them,P,s,danger,evo,guards,life}=x;
  const hit=them.some(c=>c.defense<=2),knife=them.some(c=>c.defense<=1);
  switch(id){
    case LIGHT:return (n>=2||room>=2)&&them.length?25:16;
    case OLIVIA:return x.canSEP&&evo(OLIVIA)&&P.playPoints+Number(P.evolutionPoints>0)>0?27:17;
    case SHIRO:return room>=2&&P.cemetery.some(c=>ward(c)&&c.cost<=2)?21:12;
    case SOB:return room>=2?18:10;
    case KNIGHT:return evo(KNIGHT)?14+(s===3||s===4?6:0):5;
    case EUDIE:return !P.superEvolutionPoints?19:11+(s===4||s===2?5:0);
    case BEL:return hit?(s===15?24:13):them.length?6:1;
    case SARISSA:return (knife?9:0)+(n>=2?life<=5&&!guards.length?17:10:4);
    case WING:return n>=2&&x.us.some(c=>!c.engaged&&c.attack>=4&&![OLIVIA,EUDIE].includes(c.def))?20:5;
    case SNAKE:return s===2||danger?7:4;
    case FOX:return evo(FOX)&&P.evolutionPoints>0?8:2;
    default:return 5;
  }
}

function select(x,d,choices){
  const {P,Q,us,them,n,s,threat,sweep,room}=x;
  if(d.reason==='wardEnterEngaged'||d.reason==='wardEngage')return defend(x,d,choices);
  const src=find(P.field,d.source)??find(P.ex,d.source),id=src?.def;
  const defs=new Map(d.candidates.map((k,i)=>[k,d.candidateDefs?.[i]]));
  const pick=(score,reason)=>result(best(choices,a=>total(a.cards,k=>score(k,defs.get(k)))),reason);
  if(d.reason==='handLimitDiscard'){
    return pick((k,t)=>t===BEL||t===SNAKE||t===FOX&&!x.evo(FOX)?6:t===WING||t===BIRD?2:1,'手牌超限，保留下轮重建与疾驰');
  }
  if(d.reason==='pick'&&id===HECTOR)
    return pick((k,t)=>[SOB,SHIRO,LIGHT,HONOR,HECTOR].includes(t)?8:[BEL,KNIGHT,SARISSA].includes(t)?1:3,'优先除外不能被低费复活拉回的随从');
  if(d.reason==='pick'&&id===KNIGHT)return result(choices[0],'选可用的团员进化牌');
  if(d.reason==='effect'||d.reason==='target'&&(id===HECTOR||id===SHIRO)){
    return result(best(choices,a=>a.cards.length>room?-100-a.cards.length:total(a.cards,k=>summonValue(defs.get(k),x))),
      '比较召唤后能立刻进化、解场、补牌或疾驰的目标');
  }
  if(d.reason!=='target')return null;
  if(id===WING)return pick(k=>{
    const c=find(us,k);
    return !c?-10:c.engaged||has(c,'storm')?0:10+c.attack*5+Number([LIGHT,HONOR,HECTOR].includes(c.def));
  },'疾驰给未横置且未有疾驰的高攻主教守护');
  if(id===CREST){
    const inc=n>=5?2:1;
    return pick(k=>{
      const c=find(us,k);if(!c)return -50;
      const alive=sweep>0&&c.defense<=sweep&&c.defense+inc>sweep;
      const attack=!c.engaged&&has(c,'storm');
      return (alive?(s===11?18:5):0)+(attack?6:0)+(!c.engaged?3:0)+
        ([HONOR,LIGHT].includes(c.def)?2:0)+(c.def===RIDER&&!c.engaged&&them.length?2:0)+
        (s===11&&c.defense<=2&&c.defense+inc>=3?5:0)+c.attack*0.1;
    },'纹章优先保过群伤线，兼顾本回合能攻击的守护');
  }
  if(!d.candidates.every(k=>them.some(c=>c.id===k)))return null;
  const amount=id===LIGHT?Infinity:id===SARISSA?1:id===BEL?2:5;
  return pick(k=>{
    const c=find(Q.field,k);
    const die=c.defense<=amount;
    return (die?16:0)+threat(c)+(ward(c)&&c.engaged&&x.life<=9?12:0)
      +(!die&&id===SARISSA&&c.defense===2?2:0);
  },id===LIGHT?'破坏能反复自伤获利或挡住斩杀的随从':'优先清掉可击破的威胁与横置守护');
}

function main(x,choices){
  const {P,Q,us,them,n,s,threat,sweep,room,hp,life,danger,guards,evo,canSEP}=x;
  const pp=P.playPoints, ep=Number(P.evolutionPoints>0), ours=id=>contains(P.hand,id);
  const attacks=choices.filter(c=>c.action?.type==='attack');
  const face=attacks.filter(c=>c.action.target===Q.leader.id);
  const ready=new Set(face.map(c=>c.action.attacker));
  const faceDmg=total(face,c=>find(us,c.action.attacker)?.attack??0);
  const biggest=best(face,c=>find(us,c.action.attacker)?.attack??0);
  if(biggest&&faceDmg>=life)return result(biggest,'现有合法攻击足以打完，优先打脸');
  const evos=choices.filter(c=>c.action?.type==='evolve');
  if(s===19&&P.maxPlayPoints>=4&&choices.length>=4&&
     ((guards.length&&life<=11)||them.length>=2&&pp>=3||life<=faceDmg+5&&pp>=2))return null;
  const direct=choices.filter(c=>c.action?.type==='activate');
  const activate=id=>direct.find(c=>c.action.card===(id===CREST?findByDef(P.ex,id)?.id:findByDef(us,id)?.id))??
    direct.find(c=>find(us,c.action.card)?.def===id);
  const top=best(them,threat), risk=top?threat(top):0;
  const liveHonor=us.filter(c=>c.def===HONOR&&!c.abilitiesLost).length;
  const revives=P.cemetery.filter(c=>ward(c)&&c.cost<=2);
  const hasHeal=ours(EUDIE)||ours(OLIVIA)||ours(FOX)||ours(KNIGHT);
  const crest=n>=3&&activate(CREST),boost=n>=2&&activate(HECTOR);
  const kill=them.length&&n>=3&&activate(LIGHT);
  if(kill&&(guards.length||risk>=9||s===12||!ready.has(kill.action.card)))
    return result(kill,'趁三守护尚在，先用光灿拆掉威胁');
  if(crest&&(n===5||(!room||!pp)||faceDmg+1>=life||danger&&n>=3&&room===1))
    return result(crest,'先强化再交换或打脸，防止守护数跌破三');
  if(boost&&(!room||pp===0||faceDmg+face.length>=life))return result(boost,'赫克托先强化同伴再攻击');
  const playable=choices.filter(c=>c.action?.type==='play').map(c=>find(P.hand,c.action.card)??find(P.ex,c.action.card)).filter(visible);
  const canPlay=id=>playable.some(c=>c.def===id);
  const affordable=c=>c.cost+1<=pp+ep&&evo(c.def);
  let selected,score=-Infinity,why='';
  function tryIt(answer,value,reason){
    if(answer&&value>score){selected=answer;score=value;why=reason;}
  }
  const attackBoost=(s===1||s===8)?7:s===16?5:0;
  const pressure=life<=9||life<=faceDmg+5;
  const blockValue=danger?6:0;
  for(const c of attacks){
    const {attacker,target}=c.action, a=find(us,attacker);
    if(!a)continue;
    if(target===Q.leader.id){
      tryIt(c,43+attackBoost+a.attack*2+(pressure?7:0)+(room===0?6:0),'兑现可攻击随从的场攻');
      continue;
    }
    const t=find(them,target);if(!t)continue;
    const kills=a.attack>=t.defense, dies=a.defense<=t.attack&&!a.superEvolved;
    const blocked=guards.length>0, noFace=!ready.has(attacker);
    let trade=threat(t)*1.3+(kills?37:4)+(noFace?9:0)+(blocked?10:0)+blockValue;
    if(dies)trade+=liveHonor*3-(a.attack*1.2+([LIGHT,HONOR].includes(a.def)?6:0));
    else if(kills)trade+=7;
    if(blocked&&!kills&&room===0)trade+=15;
    if(s===9&&kills)trade+=9;
    if(s===8&&!blocked&&!danger)trade-=9;
    if(dies&&liveHonor>=life)return result(c,'守护进墓可触发尊荣收尾');
    if(kills||blocked||room===0||t.attack>=hp)
      tryIt(c,trade-(kills?0.8*(a.attack-t.defense):0),'比较交换后能否保住攻击手和三守护');
  }
  if(kill)tryIt(kill,53+risk,'光灿破坏留场随从，压低下轮自伤收益');
  if(crest)tryIt(crest,room&&pp>=2?45:64,'三守护纹章强化');
  if(boost)tryIt(boost,room&&pp>=1?44:69,'赫克托强化其他随从');
  for(const c of evos){
    const a=c.action,f=find(us,a.card);
    if(!f)continue;
    const superNow=a.superEvolve;
    let val=13,whyE='进化提高身材';
    switch(f.def){
      case OLIVIA:
        val=them.length?80:34;whyE='奥莉薇进化处理高防随从';
        if(superNow){val=106;whyE='奥莉薇超进化回复生命与三点费用';}
        break;
      case FOX:val=room?79:24;whyE='狐耳进化看四张，寻找低费守护';break;
      case KNIGHT:case BEL:
        val=(s===4?73:55)+(them.some(t=>t.engaged&&t.defense<=f.attack+1)?9:0)+
          (pp===1||a.useEvolutionPoint?6:0);
        whyE='进化回一抽一，补交换或续牌';break;
      case SHIRO:{
        const cleared=them.filter(t=>t.defense<=n-1).length;
        const missing=them.some(t=>t.defense===n);
        val=cleared?77+cleared*4:them.length?61:27;
        if(missing&&room&&playable.some(p=>p.cost+1<=pp+ep))val=28;
        whyE='希萝按其他守护数清场';break;
      }
      case SOB:val=room||!contains(P.ex,CREST)?76:40;whyE='呜咽进化选择骑兵或纹章';break;
    }
    if(ready.has(f.id)&&faceDmg+1>=life)val+=60;
    if(a.useEvolutionPoint)val+=2;
    if(superNow&&f.def!==OLIVIA){
      const hold=s===14||ours(OLIVIA)&&hp>8;
      val+=hold?-22:ours(EUDIE)||them.length>=2||danger||f.def===BEL?5:-4;
    }
    tryIt(c,val,whyE);
  }
  for(const c of choices){
    const a=c.action;
    if(a.type==='endMainPhase'){tryIt(c,0,'费用与攻击结算完毕');continue;}
    if(a.type!=='play')continue;
    const f=find(P.hand,a.card)??find(P.ex,a.card);if(!f)continue;
    const id=f.def, ev=affordable(f);
    const attackSoon=room>=1&&n>=2;
    let val=32,whyP='补足守护并利用当前费用';
    switch(id){
      case GUIDE:val=them.length?70:3;whyP='利用本回合回复次数处理敌场';break;
      case SNAKE:val=s===2?53:36;whyP='三防蛇祭司能扛住两点群伤';break;
      case BIRD:val=pp===1?44:36;
        if(pp>=3)val=pressure?74:s===16||s===8?66:43;
        if(s===1)val+=9;
        if(s===16&&pp<3&&P.maxPlayPoints>1&&n>=1)val=10;
        whyP='翼人可早期站场，有余费时比较疾驰';break;
      case BEL:val=ev?(P.maxPlayPoints<=2&&ep&&pp===1?49:39):24;
        if(canSEP&&them.length&&ev&&pp+ep>=4)val=61;
        whyP='贝尔手拍以进化和补牌为主';break;
      case EUDIE:val=!P.superEvolutionPoints?68:50;
        if(s===2||s===4)val+=11;
        if(s===17&&!P.superEvolutionPoints)val+=12;
        whyP='欧丝续牌，超进化点用后兼顾回血与站场';break;
      case FOX:val=ev&&room>=2?61:19;
        if(s===3&&ev)val+=17;
        if(s===17&&ev)val+=10;
        whyP='给狐耳预留一次进化及第二个场位';break;
      case KNIGHT:val=ev?56:36;
        if(s===4&&ev)val+=12;
        whyP='团员进化补牌并保三防';break;
      case SARISSA:val=(attackSoon?52:33)+(them.some(t=>t.defense===1)?13:0);
        if(attackSoon&&pressure)val+=21;
        whyP='萨莉沙减防，三体时准备疾驰';break;
      case WING:{
        const power=Math.max(0,...us.filter(t=>!t.engaged&&!ready.has(t.id)&&!has(t,'storm')&&
          ![EUDIE,OLIVIA].includes(t.def)).map(t=>t.attack));
        val=attackSoon&&power?52+power*3+(s===16?9:0)+(pressure?14:0):s===16&&n<2?11:31;
        whyP='三盾时把疾驰交给新入场随从';break;
      }
      case SOB:val=room>=2?(ev?66:56):34;
        if((s===5||s===6||s===11)&&ev)val+=12;
        whyP='呜咽和圣骑兵同时站场';break;
      case LIGHT:val=room>=2?64:49;
        if(them.length&&n>=1)val+=9;
        if(s===12)val+=14;
        whyP='光灿看五张，保留三守护时的破坏';break;
      case SHIRO:{
        const value=revives.length&&room>=2;
        val=value?59:36;
        if(ev&&them.length)val+=them.some(t=>t.defense<=n+Number(!!value))?17:6;
        if(s===15&&value)val+=15;
        whyP='希萝复活低费，按其他守护估计群伤';break;
      }
      case HONOR:val=room>=2?69:49;
        if(s===13)val+=15;
        if(s===16&&pp>=7&&ours(WING))val+=10;
        whyP='尊荣翻五补场，守护进墓转为伤害';break;
      case OLIVIA:val=ev&&canSEP?89:ev&&them.length?68:47;
        if((s===14||s===17)&&ev)val+=10;
        whyP='奥莉薇补牌，预留进化处理敌场';break;
      case HECTOR:val=room>=3&&revives.some(t=>t.def!==EUDIE)?76:n>=2&&P.cemetery.length>=3?69:57;
        whyP='赫克托复活、突进并准备全场强化';break;
    }
    if(s===11&&sweep>=2&&[SNAKE,EUDIE,KNIGHT].includes(id))val+=9;
    if(s===17&&danger&&hasHeal&&[KNIGHT,FOX,EUDIE,BEL].includes(id))val+=5;
    if(s===10&&sweep>=2&&n>=2&&!danger&&!pressure&&id!==GUIDE&&
       ![SARISSA,WING,HONOR,OLIVIA,LIGHT].includes(id)&&!them.some(t=>threat(t)>8))val=-2;
    if(n===2&&us.some(t=>t.def===LIGHT&&!t.engaged)&&them.length&&id!==GUIDE)val+=s===12?17:6;
    if(id!==GUIDE&&room===1&&[HONOR,SHIRO,LIGHT,SOB,HECTOR,FOX].includes(id)&&
       attacks.some(z=>z.action.target!==Q.leader.id))val-=11;
    if(canPlay(HONOR)&&pp>=7&&id===WING&&s===16)val-=15;
    tryIt(c,val,whyP);
  }
  return result(selected,why);
}
const findByDef=(cards,def)=>cards.find(c=>visible(c)&&c.def===def);

export function chooseAgentAction(view,{choices,style=0}={}){
  const d=view.decision;
  if(!d||view.viewer!==d.player||!choices?.length)return null;
  const P=view.players[view.viewer], s=Number.isInteger(style)&&style>=0&&style<styles.length?style:0;
  if(d.type==='mulligan')return opening(P,choices,view.firstPlayer===view.viewer,s);
  if(d.type==='orderCards')return result(choices[0],'未选的牌按原顺序放回牌库底');
  if(d.type==='selectPending')return result(choices[0],'先结算当前可选择的第一项触发');
  if(d.type==='selectCards'&&d.reason==='wardEnterEngaged')
    return result(choices.find(c=>!c.cards.length),'入场直立，保留主阶段行动');
  if(d.type==='quick')return null;
  const x=position(view,s);
  if(d.type==='selectCards')return select(x,d,choices);
  if(d.type==='mainPhase')return main(x,choices);
  if(d.type==='choose'&&d.reason==='mode'&&d.options?.some(o=>o.id==='cavalier')){
    const crest=contains(P.ex,CREST);
    const enemy=x.them.some(c=>c.defense<=2||c.def===RAMP||ward(c));
    const use=crest||(s===6&&x.room>0)||(((s!==5&&s!==11)||x.danger)&&enemy)||
      x.n<3&&s!==5&&s!==11&&x.room>0;
    return result(choices.find(c=>c.ids.includes(use?'cavalier':'crest')),use?'圣骑兵加攻并指定攻击':'拿纹章，反复强化三盾阵型');
  }
  if(d.type==='confirm'){
    const src=find(P.field,d.source);
    if(src?.def===KNIGHT)return result(choices.find(c=>c.yes),'能力入场团员自动进化，补牌回血');
    if(src?.def===BIRD){
      const follow=P.hand.some(c=>c.cost<=P.playPoints&&[SOB,LIGHT,SHIRO,HONOR,OLIVIA].includes(c.def));
      const yes=P.playPoints>=2&&(s===16||x.life<=6||!follow);
      return result(choices.find(c=>c.yes===yes),yes?'支付两点，翼人三攻疾驰':'保留费用继续展开');
    }
  }
  return null;
}
