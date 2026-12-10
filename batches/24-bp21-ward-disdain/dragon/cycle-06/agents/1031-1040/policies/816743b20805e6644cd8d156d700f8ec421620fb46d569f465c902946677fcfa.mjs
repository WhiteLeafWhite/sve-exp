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

export function chooseAgentAction(view, {choices}) {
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
