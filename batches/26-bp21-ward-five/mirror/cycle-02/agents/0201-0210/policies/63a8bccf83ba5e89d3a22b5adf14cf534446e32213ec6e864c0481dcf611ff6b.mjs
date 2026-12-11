// 1GX79A mirror, seat B. No engine, search, random state or opponent hand.
export function chooseAgentAction(view, {choices}) {
  const d = view.decision;
  if (!d || d.player !== view.viewer || !choices?.length) return null;
  const self = view.players[d.player], opp = view.players[1 - d.player];
  const pick = (test, reason) => {
    const answer = choices.find(test);
    return answer ? {answer, reason} : null;
  };
  const mine = self.field.filter(c => !c.hidden && c.type === 'follower');
  const theirs = opp.field.filter(c => !c.hidden && c.type === 'follower');
  const hand = self.hand.filter(c => !c.hidden);
  const ward = c => c.keywords.includes('ward');
  const blocked = theirs.some(c => c.engaged && ward(c));
  const available = def => self.evolveDeck.some(c => !c.hidden && !c.faceUp && c.def === def);
  const first = view.firstPlayer === d.player;
  if (d.type === 'mulligan' && hand.length === 4) {
    const one = hand.filter(c => c.cost === 1);
    const two = hand.filter(c => c.cost === 2);
    const keep = reason => pick(a => a.redraw === false, reason);
    if (one.length && two.length) return keep('有一费接两费，争取在对方铺满三守护前占场。');
    if (one.length >= 2 && hand.some(c => c.def === 'BP21-094'))
      return keep('两个一费接三费维尔伯特，先铺守护再补圣骑兵。');
    if (!first && two.some(c => c.def === 'BP13-091') &&
        hand.some(c => c.cost === 3 || c.cost === 4))
      return keep('后手二费可用 EP 进化狐耳圣骑士，手中已有中期跟进。');
    if (!one.length && (first || !two.length))
      return pick(a => a.redraw === true, '起手缺少前期落点，整手重抽找低费守护。');
    return null;
  }
  if (d.type === 'mainPhase') {
    const occupies = (a, def) => mine.some(c => c.id === a.card && c.def === def);
    const play = (def, why) => pick(({action:a}) => a.type === 'play' &&
      hand.some(c => c.id === a.card && c.def === def), why);
    const attacks = choices.filter(({action:a}) => a.type === 'attack' && a.target === opp.leader?.id);
    const finish = attacks.find(({action:a}) =>
      mine.some(c => c.id === a.attacker && c.attack >= opp.leaderDefense));
    if (finish) return {answer:finish, reason:'合法攻击已能单次打完对方当前生命，先宣告攻击。'};
    if (self.maxPlayPoints === 1 && self.playPoints === 1)
      return play('BP01-146','首回合下蛇神女祭司，保留刚健翼人的后续疾驰选择。') ??
        play('BP10-107','首回合用 2/2 守护占场。');
    if (!first && self.maxPlayPoints === 2 && self.evolutionPoints > 0) {
      if (self.playPoints === 2 && available('BP13-092')) {
        const fox = play('BP13-091','二费先下狐耳圣骑士，保留 EP 支付进化。');
        if (fox) return fox;
      }
      const foxEvo = pick(({action:a}) => a.type === 'evolve' && a.useEvolutionPoint &&
        occupies(a,'BP13-091'), '用 EP 进化狐耳圣骑士，翻四找守护。');
      if (foxEvo) return foxEvo;
    }
    const shiro = mine.find(c => c.def === 'BP15-098');
    if (shiro && !theirs.some(c => c.def === 'BP06-090' && !c.abilitiesLost)) {
      const damage = mine.filter(c => c.id !== shiro.id && ward(c)).length;
      if (theirs.filter(c => c.defense <= damage).length >= 2) {
        const evo = pick(({action:a}) => a.type === 'evolve' && a.card === shiro.id &&
          !a.superEvolve && a.useEvolutionPoint === (self.evolutionPoints > 0),
          '希萝进化伤害足以清掉至少两个随从，先解场再安排攻击。');
        if (evo) return evo;
      }
    }
    return null;
  }
  if (d.type === 'choose' && d.reason === 'mode' &&
      d.options.some(o => o.id === 'crest') && d.options.some(o => o.id === 'cavalier')) {
    if (self.ex.some(c => c.def === 'BP21-T10'))
      return pick(a => a.ids.includes('cavalier'), '已有同名纹章，选择圣骑兵分支。');
    if (self.ex.length < 5 && (mine.length >= 4 || !theirs.length))
      return pick(a => a.ids.includes('crest'), '本次选维尔伯特纹章，后续按三守护或五守护强化。');
  }
  if (d.type !== 'selectCards') return null;
  const source = mine.find(c => c.id === d.source)?.def;
  const take = (id, why) => pick(a => a.cards.length === 1 && a.cards[0] === id, why);
  if (d.reason === 'target' && source === 'BP15-096') {
    const kill = theirs.find(c => c.def === 'BP06-090' && !c.abilitiesLost && d.candidates.includes(c.id));
    if (kill && self.leaderDefense > 1)
      return take(kill.id, '先破坏五费维尔伯特，避免后续守护离场继续造成直伤。');
  }
  const top = d.peek?.length && ['BP15-096','BP06-090','BP13-091','BP13-092'].includes(source);
  const grave = source === 'BP15-098' && d.reason === 'target' &&
    d.candidates.every(id => self.cemetery.some(c => c.id === id));
  if (!(top || grave) || d.max !== 1 || self.field.length >= 5) return null;
  const summon = (def, why) => {
    const at = d.candidateDefs.indexOf(def);
    return at < 0 ? null : take(d.candidates[at], why);
  };
  if (!blocked && mine.length >= 2 && opp.leaderDefense <= 2) {
    const storm = summon('BP15-097', '萨莉沙作为第三体获得疾驰，可尝试两点收尾。');
    if (storm) return storm;
  }
  if (self.field.length <= 3) {
    const engine = summon('BP15-096', '四费维尔伯特再翻五找守护，凑齐三体后可横置解场。');
    if (engine) return engine;
  }
  if (self.deckCount > 1) {
    if (!self.superEvolutionPoints) {
      const eudie = summon('BP19-112', '已花掉 SEP，欧丝可补牌、回复并以 4/5 身材入场。');
      if (eudie) return eudie;
    }
    if (available('BP20-106')) {
      const knight = summon('BP20-105', '仍有团员进化卡，用能力召唤可自动进化并补牌回复。');
      if (knight) return knight;
    }
  }
  if (theirs.some(c => c.defense === 2 && c.engaged) && !theirs.some(c => c.def === 'BP06-090'))
    return summon('BP21-091', '能力召唤贝尔迪俪亚，利用入场两伤处理横置随从。');
  return null;
}
