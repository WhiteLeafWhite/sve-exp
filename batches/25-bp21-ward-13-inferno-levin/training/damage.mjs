import assert from 'node:assert/strict';

const testDefs = new Set(['CP04-101', 'BP01-146']);
const categories = ['effect', 'combat', 'defenseLoss', 'unattributed'];
const windows = () => Object.fromEntries(['round3', 'round4', 'total'].map(window => [
  window, Object.fromEntries(categories.map(category => [category, {amounts: {}, sources: {}}]))
]));

function countHit(target, hit, context) {
  for (const [name, end] of [['round3', 3], ['round4', 4], ['total', Infinity]]) {
    if (context.ownTurn > end || (context.ownTurn === end && context.activePlayer !== 0)) continue;
    const {amounts, sources} = target[name][hit.category];
    const from = sources[hit.source] ??= {};
    amounts[hit.amount] = (amounts[hit.amount] ?? 0) + 1;
    from[hit.amount] = (from[hit.amount] ?? 0) + 1;
  }
}

function findField(game) {
  if (game.state.players[0].zones.field.length === 0) return new Map();
  const reader = game.reader();
  return new Map(reader.followers(0).map(id => [
    id, {def: reader.card(id).def, defense: reader.statsOf(id).defense}
  ]));
}

function sourceAt(game, event, located) {
  if (event.by) return {controller: event.by.controller, def: event.by.def, type: event.by.type, basis: 'engine'};
  const existing = located.get(event.source) ?? game.state.cards[event.source];
  if (existing) return {controller: existing.controller, def: existing.def, basis: 'card'};
  return {controller: null, def: 'unknown', basis: 'unknown'};
}

export function auditDamage(replay, rt, engine = rt.createEngine({cards: rt.ALL_CARDS, scripts: rt.ALL_SCRIPTS})) {
  const {options, inputs, info} = replay;
  const game = engine.newGame({seed: options.seed, players: options.decks, config: rt.configOf(options)}, {checkpoints: false});
  const tested = [...new Set(options.decks[0].main.map(id => engine.db.ofPrinting(id).id).filter(id => testDefs.has(id)))];
  const testedSet = new Set(tested);
  const totals = windows();
  const oneDrop = {
    ...windows(),
    card: tested.length === 1 ? tested[0] : tested.length > 1 ? 'mixed' : null,
    playedOnTurn1: false, survivesToThree: false, survivesToFour: false
  };
  const ward = {
    own3Max: 0, own4Max: 0, reachedThreeOnTurn3: false, reachedThreeOnTurn4: false,
    activatedCrestOnTurn3: false, activatedDestroyOnTurn4: false
  };
  const hits = [];
  const pendingDrop = new Set();
  const firstTurnBodies = new Set();
  const ownOffers = new Set();
  const sourceIds = new Map();
  let fieldAfterInput = findField(game);

  function saveHit(category, amount, source, at, id, target, after, input) {
    const hit = {
      input, turn: at.turn, ownTurn: at.ownTurn, activePlayer: at.activePlayer,
      source: source.def, sourceBasis: source.basis,
      target: id, targetDef: target.def, category, amount, sourceType: source.type ?? null,
      defenseBefore: target.defense,
      survivedInput: after.has(id),
      defenseAfterInput: after.get(id)?.defense ?? null
    };
    hits.push(hit);
    countHit(totals, hit, at);
    if (testedSet.has(target.def)) countHit(oneDrop, hit, at);
  }

  for (const [index, {by, input}] of inputs.entries()) {
    const {state, decision} = game;
    const ownTurn = state.players[0].turnsPassed;
    let current = {turn: state.turn, ownTurn, activePlayer: state.activePlayer};
    const turns = new Map([[current.turn, current]]);
    const field = new Map([...fieldAfterInput].map(([id, card]) => [id, {...card}]));
    const existedEffects = new Set(state.effects.map(e => e.id));
    if (by === 0 && state.activePlayer === 0 && decision.type === 'mainPhase' && (ownTurn === 3 || ownTurn === 4)) {
      const reader = game.reader();
      const wards = [...field.keys()].filter(id => reader.hasKeyword(id, 'ward')).length;
      const max = ownTurn === 3 ? 'own3Max' : 'own4Max';
      ward[max] = Math.max(ward[max], wards);
      if (!ownOffers.has(ownTurn)) {
        ownOffers.add(ownTurn);
        const survives = [...firstTurnBodies].some(id => field.has(id));
        if (ownTurn === 3) oneDrop.survivesToThree = survives;
        else oneDrop.survivesToFour = survives;
      }
      if (input.action?.type === 'activate') {
        const source = state.cards[input.action.card]?.def;
        if (ownTurn === 3 && source === 'BP21-T10') ward.activatedCrestOnTurn3 = true;
        if (ownTurn === 4 && source === 'BP15-096' && input.action.ability === 1) ward.activatedDestroyOnTurn4 = true;
      }
    }

    const events = game.act(input, by);
    const after = fieldAfterInput = findField(game);
    const singleTargetSelections = new Map();
    const exactReductions = new Map();
    const playedFixedReductions = new Set(events
      .filter(event => event.type === 'cardPlayed' && event.player === 1 && event.def === 'BP11-075')
      .map(event => event.card));
    const newStatEffects = game.state.effects.filter(e => !existedEffects.has(e.id) && e.change.kind === 'stats');
    for (const effect of newStatEffects) {
      const target = field.get(effect.target);
      // The journal has no event locating a negative stat change within the input.
      if (target && effect.change.defense !== 0 && !playedFixedReductions.has(effect.source)) target.defense = null;
    }
    for (const event of events) {
      if (event.type === 'turnStarted') {
        current = {
          turn: event.turn, activePlayer: event.player,
          ownTurn: current.ownTurn + Number(event.player === 0)
        };
        turns.set(current.turn, current);
      } else if (event.type === 'cardsSelected' && event.player === 1 && event.cards.length === 1) {
        const [id] = event.cards;
        const target = field.get(id);
        if (target) singleTargetSelections.set(event.source, {id, target: {...target}, at: current});
      } else if (event.type === 'cardPlayed') {
        if (event.player === 0 && current.activePlayer === 0 && current.ownTurn === 1 && testedSet.has(event.def)) {
          oneDrop.playedOnTurn1 = true;
          pendingDrop.add(event.card);
        }
        // BP11-075 has one required public target, no alternate cost/mode and no yield once
        // its target is chosen. Join selection with the play event by resolution card ID:
        // both occur in one input even when the engine auto-picks the only legal target.
        // Its separate engage-from-graveyard ability does not emit cardPlayed.
        if (playedFixedReductions.has(event.card)) {
          const picked = singleTargetSelections.get(event.card);
          if (picked) {
            exactReductions.set(event.card, picked.id);
            saveHit('defenseLoss', 2, {def: event.def, type: 'spell', basis: 'spellResolution'},
              picked.at, picked.id, picked.target, after, index + 1);
            const target = field.get(picked.id);
            if (target && target.defense !== null) target.defense -= 2;
          }
        }
      } else if (event.type === 'cardsMoved') {
        for (const move of event.moves) {
          if (move.card && move.from?.zone === 'field' && move.from.player === 0) field.delete(move.card);
          if (!move.newCard) continue;
          if (move.to.zone === 'field' || move.to.zone === 'resolution' || move.to.zone === 'ex') {
            sourceIds.set(move.newCard, {controller: move.to.player, def: move.def});
          }
          if (move.to.zone !== 'field' || move.to.player !== 0) continue;
          const resulting = after.get(move.newCard);
          if (resulting || engine.db.get(move.def).type === 'follower') {
            // This snapshot cannot reveal stats between its entry and the first damage in this input.
            field.set(move.newCard, {def: move.def, defense: null});
          }
          if (pendingDrop.delete(move.card)) firstTurnBodies.add(move.newCard);
        }
      } else if (event.type === 'evolved' || event.type === 'countersChanged' || event.type === 'statsGained') {
        const target = field.get(event.card);
        if (target) target.defense = null;
      } else if (event.type === 'damageDealt') {
        const target = field.get(event.target);
        if (!target) continue;
        const source = sourceAt(game, event, sourceIds);
        if (source.controller !== 0) {
          const category = source.controller === null ? 'unattributed' :
            event.kind === 'ability' && !event.combat ? 'effect' : 'combat';
          saveHit(category, event.amount, source, current, event.target, target, after, index + 1);
        }
        if (target.defense !== null) target.defense -= event.amount;
        // event.batch repeats the individual events and is deliberately not counted.
      }
    }

    // The engine emits no negative stats event. Other reductions that leave the state within
    // this input are invisible here, so the general stats scan is an observed lower bound.
    for (const effect of newStatEffects) {
      if (effect.controller !== 1 || effect.change.defense >= 0) continue;
      if (exactReductions.get(effect.source) === effect.target) continue;
      const target = after.get(effect.target);
      if (!target) continue;
      const source = sourceIds.get(effect.source);
      saveHit('defenseLoss', -effect.change.defense, {def: source?.def ?? 'unknown', basis: 'persistentEffect'},
        turns.get(effect.createdTurn) ?? current, effect.target, {...target, defense: null}, after, index + 1);
    }
  }

  assert.deepEqual(game.result, info.result);
  ward.reachedThreeOnTurn3 = ward.own3Max >= 3;
  ward.reachedThreeOnTurn4 = ward.own4Max >= 3;
  return {...totals, oneDrop, ward, result: game.result, hits};
}
