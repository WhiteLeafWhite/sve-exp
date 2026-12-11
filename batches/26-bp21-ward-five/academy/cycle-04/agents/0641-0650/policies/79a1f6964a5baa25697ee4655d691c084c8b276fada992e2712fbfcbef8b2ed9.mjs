const AMARYLLIS = 'BP21-037';
const ANNE = 'BP21-038';
const GREA = 'BP21-041';
const PARTY = 'BP21-043';

export function chooseAgentAction(view, {choices}) {
  const d = view.decision;
  if (!d || d.player !== view.viewer || choices.length < 2) return null;
  const me = view.players[view.viewer];
  const find = def => me.hand.find(card => card.def === def);
  const choose = (predicate, reason) => {
    const answer = choices.find(predicate);
    return answer ? {answer,reason} : null;
  };

  if (d.type === 'mulligan') {
    const keep = Boolean(find(AMARYLLIS) ||
      (find(GREA) && (view.firstPlayer !== view.viewer || find(PARTY) ||
        me.hand.filter(card => !card.hidden && card.cost === 1).length > 0)));
    return choose(a => a.redraw === !keep, keep ? '保留早期学院堆墓或古蕾娅进化线' : '重抽寻找早期学院起动');
  }
  const source = [...me.field,...view.resolution].find(card => card.id === d.source)?.def;
  const party = find(PARTY);
  if (party && [GREA,ANNE].includes(source) && me.deckCount >= 3) {
    if (d.type === 'confirm' && d.reason === 'optionalCost')
      return choose(a => a.yes,'用学院能力弃交流会并补牌');
    if (d.type === 'selectCards' && d.reason === 'cost' && d.candidates.includes(party.id))
      return choose(a => a.cards?.length === 1 && a.cards[0] === party.id,'弃交流会触发补牌');
  }
  return null;
}
