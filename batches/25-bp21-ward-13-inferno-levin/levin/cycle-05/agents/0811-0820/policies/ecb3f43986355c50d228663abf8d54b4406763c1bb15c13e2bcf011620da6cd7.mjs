// Seat B, 1Q4Z00. Only the current player's view and enumerated legal answers enter here.
// Rules with no match defer to the referee. No board evaluation or simulated continuations.
const SISTERS = 'BP13-035', MONA = 'BP13-032', MINA = 'BP13-030', MENA = 'BP13-033';
const APPRENTICE = 'BP13-026', AXE = 'SD07-012', JENO = 'BP13-028', BITE = 'BP16-026';
const ARCHER = 'BP21-034', YURIUS = 'BP21-022', ALBERT = 'BP16-021', DOOM = 'BP13-019';
const GRAND = 'BP06-090', BRIGHT = 'BP15-096';
const levin = new Set([SISTERS, MONA, MINA, MENA, APPRENTICE, AXE, JENO, BITE, ARCHER, YURIUS, ALBERT, DOOM]);
const isLevin = c => levin.has(c.def);
const wall = c => c.engaged && c.keywords.includes('ward');
const usedBody = c => c.engaged && isLevin(c) && c.cost <= 3 && c.type === 'follower';

export function chooseAgentAction(view, {choices}) {
  const d = view.decision;
  if (!d || d.player !== view.viewer || choices.length < 2) return null;
  const me = view.players[view.viewer], enemy = view.players[1 - view.viewer];
  const hand = me.hand, have = def => hand.some(c => c.def === def);
  const grave = me.cemetery.filter(isLevin).length;
  const enemyUnits = enemy.field.filter(c => c.type === 'follower');
  const mine = [...me.field, ...hand, ...me.cemetery, ...view.resolution];
  const src = mine.find(c => c.id === d.source)?.def;
  const pick = (answer, reason) => answer ? {answer,reason} : null;
  const response = (test, reason) => pick(choices.find(test), reason);
  const one = (id, reason) => response(a => a.cards.length === 1 && a.cards[0] === id, reason);
  const second = view.firstPlayer !== view.viewer;
  const handLevin = hand.filter(isLevin).length;

  if (d.type === 'mulligan') {
    const keep = have(ARCHER) || have(SISTERS) || (second && have(MINA)) ||
      ((have(MONA) || have(APPRENTICE)) && (have(AXE) || have(BITE))) ||
      (have(MONA) && have(MENA));
    return response(a => a.redraw === !keep, keep ? '保留可检索、堆墓或前两费连续解场的起手' : '整手重抽，找弓手、姐妹或低费雷维翁组合');
  }

  if (d.type === 'confirm' && d.reason === 'optionalCost') {
    if (src === YURIUS && handLevin >= 2)
      return response(a => a.yes, '展示两张雷维翁，保留两张手牌并结算尤里乌斯');
    if ([MONA,APPRENTICE].includes(src) && have(AXE) && me.deckCount >= 2 && grave < 5)
      return response(a => a.yes, '弃战斧堆墓，利用其弃牌触发补资源');
  }

  if (d.type === 'choose') {
    if (d.reason === 'mode' && src === YURIUS) {
      const opts = d.options.map(o => o.id);
      if (enemy.leaderDefense <= 3 && opts.includes('leader'))
        return response(a => a.ids.length === 1 && a.ids.includes('leader'), '直伤足够，避免先破坏守护触发反伤');
      if (grave >= 5) {
        const wanted = ['destroy','leader','draw'].filter(id => opts.includes(id) &&
          (id !== 'draw' || me.deckCount >= 3) &&
          (id !== 'destroy' || me.leaderDefense > enemyUnits.filter(c => c.def === GRAND).length));
        return response(a => a.ids.length === wanted.length && wanted.every(id => a.ids.includes(id)), '五墓后按合法目标选多项，避开抽空与致死反伤');
      }
      if (enemyUnits.some(c => c.def === GRAND || c.def === BRIGHT || c.defense >= 4))
        return response(a => a.ids.includes('destroy'), '未到五墓，先拆高体力守护或维尔伯特');
    }
    if (d.reason === 'playOption') {
      if (d.options.some(o => o.id === 'bury') && me.field.some(usedBody) && enemyUnits.some(c => c.defense <= 4))
        return response(a => a.ids.includes('bury'), '让已横置的低费雷维翁支付暴虐杰诺减费');
      if (d.options.some(o => o.id === 'plus4') && grave >= 5 && me.field.length <= 2 && enemyUnits.length >= 2)
        return response(a => a.ids.includes('plus4'), '有三个场位且已五墓，五费同时拉姐妹处理宽场');
    }
  }

  if (d.type === 'selectCards') {
    const candidate = def => d.candidates.find((_,i) => d.candidateDefs[i] === def);
    const targets = enemyUnits.filter(c => d.candidates.includes(c.id));
    if (d.reason === 'search' && d.max === 1 && d.candidateDefs.every(id => [MINA,MONA,MENA].includes(id))) {
      if (second && me.maxPlayPoints === 1 && !have(MINA) && candidate(MINA))
        return one(candidate(MINA), '找副团长，二费用EP进化换场并看四');
      if (me.maxPlayPoints <= 2 && have(BITE) && !have(MONA) && candidate(MONA))
        return one(candidate(MONA), '找一费蜜姆，为触手准备横置费用');
    }
    if (d.reason === 'wardEnterEngaged' && me.playPoints >= 1 && have(BITE) && enemyUnits.length && candidate(MONA))
      return response(a => !a.cards.length, '蜜姆保留直立，准备横置支付触手');
    if (['pick','discard','cost'].includes(d.reason) && d.max === 1 && candidate(AXE) &&
        [MONA, APPRENTICE, YURIUS].includes(src) && hand.some(c => c.id === candidate(AXE)) && grave < 5)
      return one(candidate(AXE), '优先弃战斧接看顶，保留解场法术');
    if (d.reason === 'effect' && src === ARCHER && d.min === 0 && d.max === 1 && d.peek?.length <= 2) {
      // Only count the cards explicitly revealed by this Archer, never the deck-search list.
      const count = d.peek.filter(isLevin).length;
      if (grave < 5 && grave + count === 5 && enemyUnits.some(c => c.defense <= 3) &&
          !d.candidateDefs.includes(YURIUS) && !(have(YURIUS) && handLevin < 3))
        return response(a => !a.cards.length, '弓手放弃拿牌恰好达五墓，可立即横置打三');
      if (candidate(YURIUS) && handLevin >= 2 && !have(YURIUS))
        return one(candidate(YURIUS), '拿尤里乌斯，手里另有两张雷维翁可供展示');
    }
    if (d.max === 1 && ['cost','pick'].includes(d.reason) && [JENO,DOOM].includes(src)) {
      const spent = me.field.find(c => usedBody(c) && d.candidates.includes(c.id));
      if (spent) return one(spent.id, '先送墓已横置的低费雷维翁，保留未攻击随从');
    }
    if (d.reason === 'target' && d.max === 1 && targets.length) {
      const dmg = [ARCHER,MINA].includes(src) && grave >= 5 ? 3 : [BITE,JENO].includes(src) ? 4 : 0;
      const canKill = targets.filter(c => c.defense <= dmg || [YURIUS, DOOM].includes(src));
      const grand = canKill.find(c => c.def === GRAND);
      if (grand && me.leaderDefense > enemyUnits.filter(c => c.def === GRAND).length)
        return one(grand.id, '优先处理大圣骑士，避免后续每只守护死亡都反伤');
      const guard = canKill.find(c => c.def === BRIGHT) ?? canKill.find(wall);
      if (guard && !enemyUnits.some(c => c.def === GRAND))
        return one(guard.id, '拆除可发动破坏的维尔伯特或横置守护，给疾驰开路');
    }
  }

  if (d.type !== 'mainPhase') return null;
  const action = (type, card) => choices.find(a => a.action.type === type && a.action.card === card?.id);
  const play = def => action('play', hand.find(c => c.def === def));
  const attacks = choices.filter(a => a.action.type === 'attack');
  const face = attacks.filter(a => a.action.target === enemy.leader.id);
  const lethal = face.find(a => me.field.find(c => c.id === a.action.attacker)?.attack >= enemy.leaderDefense);
  if (lethal) return pick(lethal, '现有攻击可直接结束对局');
  if (enemy.leaderDefense <= 3 && handLevin >= 3 && play(YURIUS))
    return pick(play(YURIUS), '可以展示两张雷维翁，尤里乌斯越过守护打三');
  if (me.maxPlayPoints === 1 && play(SISTERS) && !have(MONA) && !have(APPRENTICE))
    return pick(play(SISTERS), '一费姐妹检索二费行动并增加雷维翁墓场');
  if (me.maxPlayPoints === 2 && me.playPoints === 2) {
    if (me.evolutionPoints && enemyUnits.some(c => c.engaged && c.attack <= 2 && c.defense <= 3) && play(MINA))
      return pick(play(MINA), '副团长接EP进化，可吃掉横置小守护并检索');
    if (have(BITE) && play(MONA) && enemyUnits.some(c => c.defense <= 4 && !c.engaged))
      return pick(play(MONA), '蜜姆接触手，清除直立随从并留下守护');
    if (play(ARCHER) && !enemyUnits.some(wall))
      return pick(play(ARCHER), '二费弓手看二，补资源并加快五墓');
  }
  if (me.maxPlayPoints === 2 && me.playPoints === 0) {
    const evolve = choices.find(a => a.action.type === 'evolve' && a.action.useEvolutionPoint &&
      me.field.some(c => c.def === MINA && c.id === a.action.card));
    if (evolve) return pick(evolve, '用EP进化副团长，检索并准备交换');
    const trade = attacks.find(a => me.field.some(c => c.id === a.action.attacker && c.def === MINA && c.attack >= 3) &&
      enemyUnits.some(c => c.id === a.action.target && c.def === 'BP20-105' && c.defense <= 3 && c.attack <= 2));
    if (trade) return pick(trade, '先换掉下回合能进化抽牌的团员');
  }
  if (me.maxPlayPoints === 2 && me.playPoints === 1 && play(BITE) && me.field.some(c => c.def === MONA && !c.engaged) &&
      enemyUnits.some(c => c.defense <= 4))
    return pick(play(BITE), '蜜姆横置支付触手，打四回二');
  // Leave multi-attack lethals and reflected-damage races to the fair planner.
  if (enemy.leaderDefense <= 8 || face.length || me.leaderDefense <= 3) return null;
  const reflected = enemyUnits.some(c => c.def === GRAND);
  if (grave >= 5 && !reflected && enemyUnits.some(c => c.defense <= 3 && wall(c))) {
    const shoot = action('activate',me.field.find(c => c.def === ARCHER && !c.engaged));
    if (shoot) return pick(shoot, '五墓弓手先横置打三，保留PP');
  }
  if (grave >= 5 && handLevin >= 3 && play(YURIUS) && enemyUnits.some(c => c.def === GRAND || c.defense >= 4))
    return pick(play(YURIUS), '五墓尤里乌斯优先处理大守护，先展示再消耗手牌');
  if (me.field.some(usedBody) && play(JENO) && enemyUnits.some(c => c.defense <= 4 && (!reflected || c.def === GRAND)))
    return pick(play(JENO), '横置随从可转为一费暴虐杰诺，打四继续争场');
  return null;
}
