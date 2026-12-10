// Handless Nightmare's opening hand and hand-emptying rules.
// The fallback uses the same fair search as the established training workflow.
const CONTRACT = 'BP14-077';
const SILVERNAIL = 'BP14-082';
const PARACELISE = 'BP14-072';

export function chooseAgentAction(view, {choices}) {
  const d = view.decision;
  if (!d || d.player !== view.viewer || choices.length < 2) return null;
  const me = view.players[view.viewer];
  const hand = me.hand.filter(card => !card.hidden);
  const has = def => hand.some(card => card.def === def);
  const choose = (predicate, reason) => {
    const answer = choices.find(predicate);
    return answer ? {answer,reason} : null;
  };

  if (d.type === 'mulligan') {
    const keep = has(CONTRACT) ||
      (hand.some(card => card.cost === 1 && card.type === 'follower') &&
        (has(SILVERNAIL) || hand.filter(card => card.cost <= 2).length >= 3));
    return choose(a => a.redraw === !keep,
      keep ? '保留能在前两费卸手或连续展开的起手' : '重抽寻找永续契约及低费卸手牌');
  }

  if (d.type === 'mainPhase' && me.deckCount >= 4 && hand.length >= 2 && hand.length <= 3) {
    const contract = hand.find(card => card.def === CONTRACT);
    const oneCardLeftForEvolve = me.field.some(card=>card.def === PARACELISE) && me.playPoints >= 2;
    if (me.maxPlayPoints <= 2 || oneCardLeftForEvolve)
      return choose(a => a.action?.type === 'play' && a.action.card === contract?.id,
        '用一费契约把手牌转入 EX 区，准备空手节奏');
  }
  return null;
}
