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

function measures(view, wardSeat, asTurnEnd) {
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
  function score(view, seat, explain) {
    const base = baseEvaluator(view, seat);
    if (view.result || view.phase === 'setup') return explain ? {base, total:base, terms:[]} : base;
    const f = measures(view, wardSeat, asTurnEnd);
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

// One sequencing change for 1GX79A. Only interpose before an actual planned
// Shiro evolution. Do not spend extra PP if there could be a finishing line.
export function shiroSetup(view, seat, rt, planned) {
  const d = view.decision, evo = planned?.action;
  if (d?.type !== 'mainPhase' || d.player !== seat || view.activePlayer !== seat ||
      evo?.type !== 'evolve' || !d.actions.some(a => sameEvolve(a,evo))) return null;
  const us = view.players[seat], them = view.players[1-seat];
  if (us.field.length >= 5 || !us.field.some(c => !c.hidden && c.id === evo.card &&
      c.def === 'BP15-098' && !c.evolvedWith && !c.abilitiesLost)) return null;
  if (evo.useEvolutionPoint && !us.evolutionPoints || evo.superEvolve && !us.superEvolutionPoints) return null;
  const damage = us.field.filter(c => !c.hidden && c.type === 'follower' &&
    c.id !== evo.card && c.keywords.includes('ward')).length;
  const enemy = them.field.filter(c => !c.hidden && c.type === 'follower');
  // Defense in the player view already accounts for damage taken. Don't alter
  // either side's burn sequencing when a Grand Knight is in play.
  if (!enemy.some(c => c.defense === damage + 1) ||
      [...enemy,...us.field].some(c => !c.hidden && c.def === 'BP06-090' && !c.abilitiesLost) ||
      rt.lethalWithinReach(view,d,seat,10,13)) return null;
  // A conservative upper bound for the original evolution line in 1GX79A.
  // Count even sick attackers, all on-board Eachtars, the crest and Guidance,
  // +2 for super evolution and +2 for a possible new Sarissa. After evolution
  // at most 2 PP remain, so Featherfolk cannot pay for Storm.
  if (us.field.some(c => c.hidden) || us.ex.some(c => !['BP21-T09','BP21-T10'].includes(c.def))) return null;
  const ceiling = us.field.reduce((n,c) => n + Math.max(0,c.attack ?? 0) +
      (c.def === 'BP08-086' ? 4 : 0), 4) +
    us.ex.reduce((n,c) => n + (c.def === 'BP21-T09' ? 5 : 2), 0);
  if (them.leaderDefense <= ceiling) return null;
  // Restrict this test to the last 1–2 PP after paying for the planned evolve.
  // These three cards enter from hand without changing PP or drawing cards.
  const spare = us.playPoints - (evo.useEvolutionPoint ? 0 : 1);
  const permitted = spare === 1 ? ['CP04-101','BP10-107'] : spare === 2 ? ['BP20-105'] : [];
  for (const def of permitted) {
    const card = us.hand.find(c => !c.hidden && c.def === def && c.cost === spare &&
      c.keywords.includes('ward') && !c.abilitiesLost);
    const action = card && d.actions.find(a => a.type === 'play' && a.card === card.id);
    if (action) return {answer:{type:'mainPhase',action},evo,turn:view.turn,damage:damage+1,def};
  }
  return null;
}

function sameEvolve(a,b) {
  return a.type === 'evolve' && a.card === b.card && a.evolveCard === b.evolveCard &&
    a.ability === b.ability && a.useEvolutionPoint === b.useEvolutionPoint && a.superEvolve === b.superEvolve;
}

export function createWardPilot({engine, rt, seat = 0, seed, weights = {}, search = {},
  preset = rt.MEDIUM_NEXT_MACRO ?? rt.MEDIUM_V2, opening = false}) {
  if (!preset || preset.cheat || search.cheat || search.mulliganWorld) throw Error('Ward pilot requires a fair preset');
  const opts = {...preset, ...search};
  const config = {weights, wardSeat:seat};
  const root = createWardEvaluator(opts.evaluator, {...config, asTurnEnd:true});
  const reply = createWardEvaluator(opts.replyEvaluator ?? opts.evaluator, config);
  const greedy = createWardEvaluator(opts.greedyEvaluator ?? opts.evaluator, config);
  const planner = new rt.PlannerBot(engine, {...opts, seed, cheat:false, evaluator:root.evaluate,
    replyEvaluator:reply.evaluate, greedyEvaluator:greedy.evaluate});
  let openingOverrides = 0, pending = null, lastRule = null, setups = 0;
  return {
    cheat:false, weights:root.weights,
    get lastRule() { return lastRule; },
    get tacticalCounts() { return {shiroSetup:setups}; },
    get stats() { return planner.stats; },
    get openingOverrides() { return openingOverrides; },
    explain(view, asTurnEnd = false) { return (asTurnEnd ? root : greedy).explain(view,seat); },
    decide(game) {
      const d = game.decision;
      if (d?.player !== seat) throw Error('Wrong Ward seat');
      lastRule = null;
      if (pending && game.view(seat).turn !== pending.turn) pending = null;
      let answer = opening && d.type === 'mulligan' ? wardOpening(game.view(seat),seat) : null;
      if (answer) openingOverrides++;
      else if (pending && d.type === 'mainPhase') {
        const view = game.view(seat);
        const action = view.decision.actions.find(a => sameEvolve(a,pending.evo));
        const others = view.players[seat].field.filter(c => !c.hidden && c.id !== pending.evo.card &&
          c.type === 'follower' && c.keywords.includes('ward')).length;
        if (action && others === pending.damage) {
          answer = {type:'mainPhase',action};
          lastRule = '补守护后按原支付进化希萝，群伤为 ' + others;
        }
        pending = null;
      }
      if (!answer) {
        answer = planner.decide(game);
        if (answer.action?.type === 'evolve') {
          pending = shiroSetup(game.view(seat),seat,rt,answer);
          if (pending) {
            answer = pending.answer;
            lastRule = '先补 ' + pending.def + '，希萝群伤升到 ' + pending.damage + ' 可多清随从';
            setups++;
          }
        }
      }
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
