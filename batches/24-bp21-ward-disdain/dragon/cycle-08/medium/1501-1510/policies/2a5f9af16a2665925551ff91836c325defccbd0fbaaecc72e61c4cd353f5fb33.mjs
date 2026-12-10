// BP21 1GX79A. The simulator supplies a seat-limited PlayerView to all score functions.
// Keep the built-in PP, danger, legal action search and exact terminal results.
export const WARD_WEIGHTS = Object.freeze({
  pressure: 0.25,       // Extra value per point taken off the opposing leader, capped at 20.
  thirdWard: 0.60,      // BP15-096/109 and the crest reward a third Ward.
  deathBurn: 0.60,      // BP06-090: potential triggers, not guaranteed damage.
  destroyEngine: 0.55,  // BP15-096 may remove a follower again next turn.
  liveCrest: 0.40,      // BP21-T10 gets an extra point with a full board of Wards.
  refill: 0.40,         // BP19-112 after spending SEP.
  reanimate: 0.35,      // BP15-098 or BP08-086 and a legal target in the cemetery.
  shield: 0.70,         // Preserve a second blocker at low health against removal plus Storm.
  exposed: -0.55,       // Additional penalty for no blocker at low health.
  archer: -0.75,        // BP21-034 becomes a repeatable 3-damage effect.
  reserve: 0.25,        // Some value for a follow-up in hand when the field is already wide.
  galmieuxFuel: 0,      // Negative weight: a live Galmieux has a public self-damage source.
  sweepExposure: 0,    // Negative weight: own Wards that die to one visible sweep sequence.
});

// Identities in the fixed opponent lists, including the two Levin spells.
const LEVIN = new Set([
  'BP02-018','BP02-025','BP02-027','BP06-033','BP13-019','BP13-025','BP13-026',
  'BP13-028','BP13-030','BP13-032','BP13-033','BP13-035','BP16-021','BP16-026',
  'BP21-022','BP21-034','SD07-012',
]);
const CHEAP_HAVEN = new Set([
  'BP21-091','BP10-107','CP04-101','BP15-109','BP20-105','BP15-097','BP13-091',
]);
const KEYS = Object.keys(WARD_WEIGHTS);

// All cards in wEE8K4 have Omen, as do the Galmieux crest and Fangs tokens.
// Identify only known Omen cards, even when a position is reviewed against another list.
const DISDAIN_OMENS = new Set([
  'BP05-052','BP05-055','BP05-058','BP08-063','BP08-068','BP15-057','BP15-064',
  'BP15-066','BP15-113','BP20-056','BP20-057','BP20-062','BP20-063','BP20-064',
  'BP20-067','BP20-113','BP20-T05','BP15-PR13',
]);

function disdainThreats(view, wardSeat) {
  const dragon = view.players[1 - wardSeat];
  const wardTurn = view.activePlayer === wardSeat;
  if (!wardTurn && view.phase !== 'main') return {galmieuxFuel:0, sweepExposure:0};
  // On the Ward turn, assess the next Dragon main phase at the ordinary PP refresh.
  const pp = wardTurn ? Math.min(10, dragon.maxPlayPoints + 1) : dragon.playPoints;
  const overflow = dragon.maxPlayPoints + Number(wardTurn) >= 7;
  const field = dragon.field.filter(c => !c.hidden && !c.abilitiesLost && !c.boxed);
  const ex = dragon.ex.filter(c => !c.hidden && !c.abilitiesLost);
  // A crest's once-per-turn usage is absent from PlayerView. It is certainly ready
  // next turn. On a Dragon turn, only use sources whose availability is still visible.
  let targetedFuel = field.some(c => c.def === 'BP20-067' && !c.engaged) ||
    (wardTurn && ex.some(c => c.def === 'BP20-T05'));
  const room = dragon.field.length < 5;
  const wardField = view.players[wardSeat].field;
  const enemyTarget = wardField.some(c => !c.hidden && c.type === 'follower' && !c.keywords.includes('aura'));
  const visibleOmen = field.some(c => DISDAIN_OMENS.has(c.def));
  const inheritors = field.filter(c => c.def === 'BP20-057').length;
  let sweep = 0, exFuel = false;
  // Compare a single public action and its guaranteed triggers. Combining several
  // possible casts here would double-count PP or crest uses. EX discounts are optional upside.
  for (const card of ex) {
    if (pp < card.cost) continue;
    if (card.def === 'BP20-057' && room &&
        (visibleOmen || ex.some(c => c.id !== card.id && DISDAIN_OMENS.has(c.def))))
      sweep = Math.max(sweep, 2 + inheritors);
    else if (card.def === 'BP15-PR13' || (room &&
        (card.def === 'BP08-063' || (card.def === 'BP20-062' && overflow))))
      sweep = Math.max(sweep, 1 + inheritors);
    else if (card.def === 'BP08-068' || card.def === 'BP15-064' ||
        (enemyTarget && (card.def === 'BP05-058' || card.def === 'BP20-063')) ||
        (room && overflow && (card.def === 'BP15-066' || card.def === 'BP20-064')))
      exFuel = true;
  }
  const spendsFromEx = exFuel || sweep > 0;
  targetedFuel ||= exFuel;
  if (targetedFuel && inheritors > 0) sweep = Math.max(sweep, 1);
  // A targeted ping to an inheritor also produces a sweep, but the same Nation/crest
  // can instead hit Galmieux. An ability-damage trigger survives lethal damage.
  const galmieuxFuel = Number((targetedFuel || sweep > 0) && field.some(c =>
    (c.def === 'BP05-052' && c.evolvedWith != null) ||
    (c.def === 'BP15-057' && dragon.deckCount > 0 && (dragon.ex.length < 5 || spendsFromEx))));
  const sweepExposure = sweep === 0 ? 0 : wardField.filter(c =>
    !c.hidden && c.type === 'follower' && !c.abilitiesLost && c.keywords.includes('ward') &&
    c.defense > 0 && c.defense <= sweep).length;
  return {galmieuxFuel, sweepExposure};
}

function measures(view, wardSeat, asTurnEnd, checkDisdain) {
  const us = view.players[wardSeat], them = view.players[1 - wardSeat];
  let wards = 0, engaged = 0, wilbert = 0, removal = 0;
  for (const c of us.field) {
    if (c.hidden || c.type !== 'follower' || c.abilitiesLost || !c.keywords.includes('ward')) continue;
    wards++;
    if (c.engaged && !c.keywords.includes('intimidate')) engaged++;
    if (c.def === 'BP06-090') wilbert++;
    if (c.def === 'BP15-096') removal++;
  }
  // In the beam the active seat still gets to choose its Wards at end of turn.
  // During the opponent's turn only Wards already turned sideways are blockers.
  const ending = view.phase === 'end' || (asTurnEnd && view.phase === 'main');
  const incoming = ending ? view.activePlayer === wardSeat : view.activePlayer !== wardSeat;
  const blockers = ending && view.activePlayer === wardSeat ? wards : engaged;
  const risk = incoming && them.hand.length > 0 && them.maxPlayPoints + Number(ending) >= 4
    ? Math.max(0, Math.min(1, (13 - us.leaderDefense) / 6)) : 0;
  let archer = 0;
  for (const c of them.field)
    if (!c.hidden && !c.abilitiesLost && c.def === 'BP21-034') archer++;
  if (archer) {
    let levin = 0;
    for (const c of them.cemetery) if (!c.hidden && LEVIN.has(c.def)) levin++;
    archer *= levin >= 5 ? 1 : levin === 4 ? 0.5 : 0;
  }
  let refill = 0, shiro = false, eachtar = false, followUp = false;
  for (const c of us.hand) {
    if (c.hidden) continue;
    if (c.def === 'BP19-112' && !us.superEvolutionPoints) refill++;
    if (c.def === 'BP15-098') shiro = true;
    if (c.def === 'BP08-086') eachtar = true;
    if (c.def === 'BP06-090' || c.def === 'BP15-096' || c.def === 'BP21-094') followUp = true;
  }
  let reanimate = 0;
  if ((shiro && us.maxPlayPoints >= 3) || (eachtar && us.maxPlayPoints >= 6)) {
    let cheap = 0, neutral = 0;
    for (const c of us.cemetery) {
      if (c.hidden) continue;
      if (CHEAP_HAVEN.has(c.def)) cheap++;
      if (c.def === 'BP19-112') neutral++;
    }
    // Shiro can also take neutral Eudie. Eachtar must take Havencraft followers.
    reanimate = Math.max(shiro && cheap + neutral > 0 ? 1 : 0,
      eachtar && us.maxPlayPoints >= 6 ? Math.min(2, cheap) : 0);
  }
  const crest = us.ex.some(c => !c.hidden && c.def === 'BP21-T10');
  return {
    ...(checkDisdain ? disdainThreats(view, wardSeat) : {galmieuxFuel:0, sweepExposure:0}),
    pressure: Math.max(0, 20 - them.leaderDefense),
    thirdWard: Number(wards >= 3),
    deathBurn: Math.min(wards * wilbert, 6),
    destroyEngine: wards >= 3 ? removal : 0,
    liveCrest: crest && wards >= 3 ? (wards === 5 ? 2 : 1) : 0,
    refill: Math.min(2, refill), reanimate,
    shield: blockers >= 2 ? risk : 0, exposed: blockers === 0 ? risk : 0,
    archer, reserve: Number(wards >= 3 && (followUp || shiro || eachtar)),
  };
}

export function createWardEvaluator(baseEvaluator, {weights = {}, asTurnEnd = false, wardSeat = 0} = {}) {
  if (typeof baseEvaluator !== 'function' || ![0,1].includes(wardSeat)) throw Error('Invalid evaluator or Ward seat');
  for (const [k, v] of Object.entries(weights))
    if (!Object.hasOwn(WARD_WEIGHTS, k) || !Number.isFinite(v)) throw Error('Bad Ward weight: ' + k);
  const w = Object.freeze({...WARD_WEIGHTS, ...weights});
  const checkDisdain = w.galmieuxFuel !== 0 || w.sweepExposure !== 0;
  function score(view, seat, explain) {
    const base = baseEvaluator(view, seat);
    if (view.result || view.phase === 'setup') return explain ? {base, total:base, terms:[]} : base;
    const f = measures(view, wardSeat, asTurnEnd, checkDisdain || explain);
    const sign = seat === wardSeat ? 1 : -1;
    let total = base;
    const terms = explain ? [] : null;
    for (const name of KEYS) {
      const value = sign * f[name], weight = w[name], points = value * weight;
      total += points;
      if (explain) terms.push({name, value, weight, points});
    }
    return explain ? {base, total, terms} : total;
  }
  return {weights:w, evaluate:(v,s=wardSeat)=>score(v,s,false), explain:(v,s=wardSeat)=>score(v,s,true)};
}

// Optional opening intervention only on extreme hands. All other decisions use the fair planner.
export function wardOpening(view, seat) {
  const d = view.decision;
  if (d?.type !== 'mulligan' || d.player !== seat) return null;
  const hand = view.players[seat].hand;
  if (hand.some(c => c.hidden)) return null;
  const ones = hand.filter(c => c.cost === 1).length;
  const twos = hand.filter(c => c.cost === 2).length;
  if (!ones && !twos) return {type:'mulligan', redraw:true, bottomOrder:[...d.hand]};
  if (ones && twos && hand.some(c => c.def === 'BP21-094')) return {type:'mulligan', redraw:false};
  return null;
}

// This file is standalone so run.mjs can freeze it under a content-addressed filename.
export const WARD_TACTICS = Object.freeze({oneDrop:true, guard:true, albert:true});
const isWard = c => !c.hidden && c.type === 'follower' && !c.abilitiesLost &&
  c.keywords.includes('ward') && !c.keywords.includes('intimidate');
const isAlbert = c => !c.hidden && !c.abilitiesLost &&
  (c.def === 'BP13-020' || (c.def === 'BP13-019' && c.evolvedWith != null));

// At the actual Ward step, keep the planner's blockers, then add the smallest
// subset needed to close an exposed attack. Ties protect the most valuable body.
function guardChoice(view, seat, rt, planned) {
  const d = view.decision, us = view.players[seat], them = view.players[1-seat];
  if (d.reason !== 'wardEngage' || view.activePlayer !== seat || planned.type !== 'selectCards' ||
    planned.cards.length >= d.max || d.mandatory?.length) return null;
  const attackers = them.field.filter(c => !c.hidden && c.type === 'follower' && !c.boxed && c.attack > 0)
    .map(c => ({id:c.id,attack:c.attack,bane:c.keywords.includes('bane')}));
  if (!attackers.length) return null;
  const fixed = us.field.filter(c => isWard(c) && (c.engaged || planned.cards.includes(c.id)));
  const spare = us.field.filter(c => isWard(c) && !c.engaged && d.candidates.includes(c.id) && !planned.cards.includes(c.id));
  if (!spare.length) return null;
  const incoming = rt.leaderDamage(attackers,fixed);
  const total = attackers.reduce((sum,c)=>sum+c.attack,0);
  // A second line only against substantial pressure. One removal is a stress
  // scenario, never a claim about what the opponent is holding.
  const stress = them.hand.length > 0 && them.maxPlayPoints >= 3 &&
    (total >= 6 || us.leaderDefense <= 12 || attackers.length >= 2 && total >= 4);
  const worst = blocks => stress && blocks.length
    ? Math.max(...blocks.map((_,i)=>rt.leaderDamage(attackers,blocks.filter((_,j)=>j!==i))))
    : rt.leaderDamage(attackers,blocks);
  const before = worst(fixed);
  if (incoming < Math.min(2,us.leaderDefense) && (!stress || before < Math.min(3,us.leaderDefense))) return null;
  let best = null, bestCost = Infinity;
  for (let mask=0; mask < (1<<spare.length); mask++) {
    const more = spare.filter((_,i)=>mask & (1<<i));
    if (more.length + planned.cards.length > d.max) continue;
    const blocks = fixed.concat(more);
    const face = rt.leaderDamage(attackers,blocks), danger = worst(blocks);
    const risk = 1000*Number(face>=us.leaderDefense) + 80*Number(danger>=us.leaderDefense)
      + face + (stress ? 0.55*danger : 0);
    const exposure = more.reduce((sum,c)=>sum + 0.48 + 0.06*c.attack
      + (c.def === 'BP06-090' || c.def === 'BP15-096' ? 0.3 : 0),0);
    if (risk+exposure < bestCost) {
      bestCost = risk+exposure;
      best = more;
    }
  }
  if (!best?.length) return null;
  return {rule:'guard', answer:{type:'selectCards',cards:planned.cards.concat(best.map(c=>c.id))}};
}

// With a possible finish, leave the complete line and all its target choices to
// the simulator's fair lethal search. Only lock a target after our own activation.
export function wardTacticalChoice(view, seat, rt, tactics = WARD_TACTICS, planned = null, pending = null) {
  const d = view.decision, us = view.players[seat], them = view.players[1-seat];
  if (!d || d.player !== seat || view.activePlayer !== seat) return null;
  if (d.type === 'selectCards') {
    if (tactics.guard && planned && d.reason === 'wardEngage') return guardChoice(view,seat,rt,planned);
    if (tactics.albert && pending && d.reason === 'target' && d.source === pending.source &&
        d.candidates.includes(pending.target) && d.min === 1 && d.max === 1 && !d.mandatory?.length &&
        them.field.some(c=>c.id===pending.target && isAlbert(c)))
      return {rule:'albertTarget',answer:{type:'selectCards',cards:[pending.target]}};
    return null;
  }
  if (d.type !== 'mainPhase') return null;
  if (tactics.oneDrop && us.maxPlayPoints === 1 && us.playPoints === 1 && !us.field.length &&
      !us.evolutionPoints && view.firstPlayer === seat && view.turn === 1) {
    // Keep Featherfolk's late Storm option if Misato is also available.
    for (const id of ['CP04-101','BP10-107']) {
      const c=us.hand.find(c=>!c.hidden && c.def===id && c.cost===1 && c.attack===2 && c.defense===2);
      const action=c && d.actions.find(a=>a.type==='play' && a.card===c.id);
      if (action) return {rule:'oneDrop',answer:{type:'mainPhase',action}};
    }
  }
  if (!tactics.albert) return null;
  const target=them.field.filter(c=>isAlbert(c) && c.attack>=5 && !c.keywords.includes('aura'))
    .sort((a,b)=>b.attack-a.attack)[0];
  if (!target || rt.lethalWithinReach(view,d,seat,10,13)) return null;
  const wards = us.field.filter(isWard);
  const activate=d.actions.find(a=>a.type==='activate' && a.ability===1 &&
    wards.some(c=>c.def==='BP15-096' && c.id===a.card && !c.engaged));
  if (activate && wards.length>=3)
    return {rule:'albert',answer:{type:'mainPhase',action:activate},pending:{source:activate.card,target:target.id}};
  // Two existing Wards guarantee the threshold even if the top-five search misses.
  if (wards.length>=2 && us.field.length<5) {
    const play=d.actions.find(a=>a.type==='play' && us.hand.some(c=>!c.hidden && c.id===a.card && c.def==='BP15-096'));
    if (play) return {rule:'albertPlay',answer:{type:'mainPhase',action:play}};
  }
  return null;
}

export function createWardPilot({engine, rt, seat = 0, seed, weights = {}, search = {}, tactics = {},
  preset = rt.MEDIUM_NEXT_MACRO ?? rt.MEDIUM_V2, opening = false}) {
  if (!preset || preset.cheat || search.cheat || search.mulliganWorld) throw Error('Ward pilot requires a fair preset');
  const opts = {...preset, ...search};
  const config = {weights, wardSeat:seat};
  const root = createWardEvaluator(opts.evaluator, {...config, asTurnEnd:true});
  const reply = createWardEvaluator(opts.replyEvaluator ?? opts.evaluator, config);
  const greedy = createWardEvaluator(opts.greedyEvaluator ?? opts.evaluator, config);
  const planner = new rt.PlannerBot(engine, {...opts, seed, cheat:false, evaluator:root.evaluate,
    replyEvaluator:reply.evaluate, greedyEvaluator:greedy.evaluate});
  const switches = {...WARD_TACTICS,...tactics};
  for (const [key,value] of Object.entries(switches))
    if (!(key in WARD_TACTICS) || typeof value !== 'boolean') throw Error('Bad tactical switch: '+key);
  let openingOverrides = 0, pending = null, lastRule = null;
  const counts = {};
  return {
    cheat:false, weights:root.weights,
    get stats() { return planner.stats; },
    get openingOverrides() { return openingOverrides; },
    get tacticalCounts() { return {...counts}; },
    get lastRule() { return lastRule; },
    explain(view, asTurnEnd = false) { return (asTurnEnd ? root : greedy).explain(view,seat); },
    decide(game) {
      const d = game.decision;
      if (d?.player !== seat) throw Error('Wrong Ward seat');
      lastRule = null;
      const view = game.view(seat);
      let answer = opening && d.type === 'mulligan' ? wardOpening(view,seat) : null;
      if (answer) { openingOverrides++; lastRule='opening'; }
      const guard = switches.guard && d.type==='selectCards' && d.reason==='wardEngage';
      const planned = guard ? planner.decide(game) : null;
      const choice = !answer && wardTacticalChoice(view,seat,rt,switches,planned,pending);
      pending = choice?.pending ?? null;
      if (choice) { answer=choice.answer; lastRule=choice.rule; }
      if (lastRule) counts[lastRule]=(counts[lastRule]??0)+1;
      answer ??= planned ?? planner.decide(game);
      const problem = rt.validateAnswer?.(d,answer);
      if (problem != null) throw Error('Illegal Ward answer: ' + problem);
      return answer;
    },
  };
}

// For post-game reviews: replay a prefix and inspect only the Ward player's current view.
export function reviewWardPosition({rt, engine, replay, prefix, seat = 0, ...options}) {
  if (replay.format !== 'sve-replay' || replay.version !== 1 || !Number.isInteger(prefix) ||
    prefix < 0 || prefix > replay.inputs.length) throw Error('Invalid replay or prefix');
  const o = replay.options;
  const game = engine.newGame({seed:o.seed, players:o.decks, config:rt.configOf(o)});
  for (let i = 0; i < prefix; i++) {
    const {input,by} = replay.inputs[i];
    game.act(input,by ?? undefined);
  }
  const view = game.view(seat);
  const pilot = createWardPilot({rt,engine,seat,seed:'ward-review',...options});
  return {prefix,seat,turn:view.turn,score:pilot.explain(view),
    answer:view.decision ? pilot.decide(game) : null, stats:pilot.stats};
}
