const JUNK = 'BP08-012';
const LIAM = 'BP08-010';
const IDOL = 'BP21-002';

export function chooseAgentAction(view, {choices}) {
  const d = view.decision;
  if (!d || d.player !== view.viewer || choices.length < 2) return null;
  const me = view.players[view.viewer];
  const has = def => me.hand.some(card => card.def === def);

  if (d.type === 'mulligan') {
    const keep = has(JUNK) || (has(LIAM) &&
      (has(IDOL) || me.hand.filter(card => !card.hidden && card.cost <= 2).length >= 3));
    const answer = choices.find(a => a.redraw === !keep);
    return answer ? {answer,reason: keep ? '保留前两费的人偶补给' : '重抽寻找一费入场产人偶或低费连动'} : null;
  }
  return null;
}
