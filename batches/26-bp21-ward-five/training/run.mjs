import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import rt from './runtime.cjs';
import { publishSeatResult, requestSeatChoice } from './live-seat.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../..');
const preset = 'medium-next-macro';
const hardPreset = 'hard-next-macro-in';
const opponentPreset = lock => lock.stage === 'live' ? null : lock.opponentPreset ?? (lock.stage === 'hard' ? hardPreset : preset);
const revision = '664335902db628e5ca017f9895ae81755c047667';
const restrictionId = '10_26_JPN';
const restrictions = read(join(root, '.tools/sve-next/packages/gui/restrictions', restrictionId + '.json'));
const engine = rt.createEngine({ cards: rt.ALL_CARDS, scripts: rt.ALL_SCRIPTS });
const hash = data => createHash('sha256').update(data).digest('hex');
const def = printing => engine.db.ofPrinting(printing);
const number = value => String(value).padStart(4, '0');
const fileFor = (folder, subdir, game) => join(folder, subdir, 'g' + number(game) + '.json');
const cleanDecision = event => ({
  cardPlayed: () => `使用 ${event.def}`,
  attackDeclared: () => `攻击 #${event.attacker} → #${event.target}`,
  leaderDefenseChanged: () => `P${event.player + 1} 生命 ${event.defense}`,
  evolved: () => `#${event.card} ${event.superEvolved ? '超进化' : '进化'}`,
  mulligan: () => event.redraw ? '整手重抽' : '保留起手',
})[event.type]?.();

function read(path) {
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
}

function save(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const pending = `${path}.${process.pid}.tmp`;
  writeFileSync(pending, JSON.stringify(value) + '\n');
  renameSync(pending, path);
}

function deck(path) {
  const file = read(path);
  assert.equal(file.format, 'sve-deck');
  const expand = zone => Object.entries(zone).flatMap(([card, count]) => {
    assert(Number.isInteger(count) && count > 0);
    return Array(count).fill(card);
  });
  const list = { leader: file.leader, main: expand(file.main), evolve: expand(file.evolve) };
  assert.deepEqual(engine.validateDeck(list, {deckRestrictions: true}), []);
  const counts = new Map();
  for (const card of [...list.main, ...list.evolve]) {
    const identity = def(card).id;
    assert(!/^BP(?:2[2-9]|[3-9]\d)-/.test(identity), `Outside the BP21 pool: ${identity}`);
    counts.set(identity, (counts.get(identity) ?? 0) + 1);
  }
  for (const [section, limit] of [['banned',0], ['limited',1]]) {
    for (const {card} of restrictions[section]) assert((counts.get(def(card).id) ?? 0) <= limit, card);
  }
  return { list, name: file.name, hash: hash(JSON.stringify(list)) };
}

function lockBatch(configPath) {
  const options = read(configPath);
  if (options.stage === 'medium') {
    assert.equal(options.opponentPreset,preset);
    assert.equal(options.effort,1);
    assert(!options.policyB, 'Medium validation uses the stock opponent');
  }
  if (options.stage === 'live') {
    assert(options.policy, 'Live practice requires a frozen A policy');
    assert(!options.policyB && !options.opponentPreset, 'The live B seat only accepts direct choices');
    assert(['levin','mirror'].includes(options.project));
  }
  const folder = resolve(here, options.output);
  const decks = [options.deckA, options.deckB].map(path => deck(resolve(here,path)));
  const snapshot = path => path ? readFileSync(resolve(here,path)) : null;
  const a = snapshot(options.policy);
  const b = snapshot(options.policyB);
  const policyHash = a ? hash(a) : null;
  const policyBHash = b ? hash(b) : null;
  const lock = { ...options, folder, engine: revision, restrictionId, restrictions, policyHash, ...(policyBHash ? {policyBHash} : {}), decks };
  const lockFile = join(folder, 'lock.json');
  if (existsSync(lockFile)) assert.deepEqual(lock, read(lockFile), 'Use the existing locked configuration to resume');
  else save(lockFile, lock);
  for (const [digest,contents] of [[policyHash,a],[policyBHash,b]]) {
    if (!digest) continue;
    const path = join(folder, 'policies', digest + '.mjs');
    mkdirSync(dirname(path), {recursive: true});
    if (!existsSync(path)) writeFileSync(path,contents);
    assert.equal(hash(readFileSync(path)), digest, 'Frozen policy changed');
  }
  return lock;
}

function fresh(lock, game) {
  const pair = lock.stage === 'live' ? game : Math.ceil((game - (lock.seedOffset ?? 0)) / 2);
  const seed = `${lock.seedBank}:${pair}`;
  const first = (game - 1) % 2;
  return {
    format:'sve-replay', version:1,
    options:{seed, decks:lock.decks.map(d => d.list), deckNames:lock.decks.map(d => d.name),
      controllers:['medium', lock.stage === 'live' ? 'human' : lock.stage === 'hard' ? 'hard' : 'medium'],
      deckRestrictions:true, format:'standard', restrictionList:restrictionId,
      showEveryMainPhase:true, askEveryQuickWindow:true, manualActions:false,
      turnOrder:first === 0 ? 'player1' : 'player2'},
    training:{game, first, botSeeds:[`${seed}:A`,`${seed}:B`], policyHash:lock.policyHash,policyBHash:lock.policyBHash},
    inputs:[],
  };
}

function reopen(replay, beforeAction = null) {
  const { options, inputs } = replay;
  const game = engine.newGame({seed:options.seed, players:options.decks, config:rt.configOf(options)});
  for (const [index,{input,by}] of inputs.entries()) {
    beforeAction?.(game.decision,input,by,index);
    game.act(input,by);
  }
  return game;
}

function pickList(game, seat) {
  if (game.decision?.player !== seat) return [];
  return rt.enumerateAnswers(game.view(seat).decision, 150).answers;
}

async function seatA(lock,seed) {
  if (!lock.policyHash) return rt.createPresetBot(engine,preset,seed,lock.effort??1);
  const {createWardPilot} = await import(pathToFileURL(join(lock.folder,'policies',lock.policyHash+'.mjs')));
  const {presetName='MEDIUM_NEXT_MACRO',...parameters} = lock.settings??{};
  assert(['MEDIUM_NEXT_MACRO','MEDIUM_V2_MACRO','MEDIUM_V2_MACRO_IN'].includes(presetName));
  return createWardPilot({engine,rt,seat:0,seed,preset:rt[presetName],...parameters});
}

function apply(game, replay, decisions, input, source, reason) {
  const by = game.decision.player;
  assert.equal(rt.validateAnswer(game.decision,input), null);
  const turn = game.view(by).turn;
  const events = game.act(input, by);
  replay.inputs.push({ input, by });
  const summaries = [0,1].map(viewer => events.map(event => rt.redactEvent(event,viewer)).map(cleanDecision).filter(Boolean).join('；'));
  const summary = [input.action?.type ?? input.type, summaries[by], reason].filter(Boolean).join(' · ');
  decisions.push({ by, source, turn, summary, summaries:[0,1].map(viewer => viewer === by ? summary : summaries[viewer]) });
}

function persist(lock, replay, game, decisions) {
  const { game: ordinal, first } = replay.training;
  const result = game.result;
  if (!result) {
    save(fileFor(lock.folder,'live',ordinal), {replay, decisions});
    return;
  }
  const view = game.view(0);
  replay.info = { result, turn:view.turn };
  const path = fileFor(lock.folder,'replays',ordinal);
  const verifyB=lock.stage==='live' ? (decision,input,by,index)=>{
    if (by!==1) return;
    const forced=rt.forcedAnswer(decision);
    assert.equal(decisions[index].source,forced?'forced':'agent-direct');
    if (forced) assert.deepEqual(input,forced);
  } : null;
  assert.deepEqual(reopen(replay,verifyB).result, result, 'Replay result mismatch');
  save(path,replay);
  save(fileFor(lock.folder,'games',ordinal),{
    game:ordinal,first,winner:result.winner,turn:view.turn,
    hp:view.players.map(side=>side.leaderDefense),decisions,policyHash:lock.policyHash,
    policyBHash:lock.policyBHash,
    deckHashes:lock.decks.map(d=>d.hash),seed:replay.options.seed,botSeeds:replay.training.botSeeds,
    opponentPreset:opponentPreset(lock),
    replay:'replays/'+basename(path),
  });
}

async function play(lock, ordinal, resume = null, until = () => false) {
  const replay = resume?.replay ?? fresh(lock,ordinal);
  const decisions = resume?.decisions ?? [];
  const game = reopen(replay);
  const [seedA, seedB] = replay.training.botSeeds;
  const strength = lock.effort ?? 1;
  const a = await seatA(lock,seedA);
  const b = lock.stage === 'live' ? null : rt.createPresetBot(engine,opponentPreset(lock),seedB,strength);
  const rulesB = lock.policyBHash && (await import(pathToFileURL(join(lock.folder,'policies',lock.policyBHash+'.mjs')))).chooseAgentAction;
  while (game.decision && !until(game)) {
    assert(replay.inputs.length < 5000, 'Game did not finish after 5000 actions');
    const forced = rt.forcedAnswer(game.decision);
    const by = game.decision.player;
    if (lock.stage === 'live' && by === 1 && !forced) {
      persist(lock,replay,game,decisions);
      const {answer,reason} = await requestSeatChoice({
        project:lock.project, ordinal, ticket:replay.inputs.length,
        view:game.view(1), choices:pickList(game,1),
        recent:decisions.slice(-8).map(row=>row.summaries[1]).filter(Boolean),
        validate:input=>rt.validateAnswer(game.decision,input),
      });
      apply(game,replay,decisions,answer,'agent-direct',reason);
      continue;
    }
    const bot = by === 0 ? a : b;
    const bChoice = !forced && by === 1 && rulesB ? rulesB(game.view(1),{choices:pickList(game,1)}) : null;
    const source = forced ? 'forced' : bChoice ? 'agent-rule' : by === 0 && lock.policyHash ? 'ward-evaluator' :
      by === 1 && lock.stage === 'hard' ? 'hard-bot' :
      by === 1 && lock.stage === 'medium' ? 'medium-bot' : 'fair-fallback';
    const answer = forced ?? bChoice?.answer ?? bot.decide(game);
    const reason = bChoice?.reason ?? (source==='ward-evaluator' ? a.lastRule : null);
    apply(game,replay,decisions,answer,source,reason);
  }
  if (game.result) {
    const unsupported = [a,b].map(bot => bot?.stats?.simulationFailures ?? 0);
    assert.deepEqual(unsupported,[0,0]);
  }
  persist(lock,replay,game,decisions);
  if (game.result && lock.stage === 'live') {
    publishSeatResult(lock.project,ordinal,game.result.winner,game.view(1).turn);
  }
  return game.result;
}

function waveWorkers(locks, fallback) {
  const project = locks[0].project;
  const output = join(here, 'ward-five', 'output');
  if (!locks.every(lock => {
    const path = relative(output, lock.folder);
    return lock.project === project && path && !isAbsolute(path) && path.split(sep)[0] !== '..';
  })) return fallback;

  const file = join(here, 'ward-five', 'worker-limits.json');
  try {
    const limits = read(file);
    if (!limits || typeof limits !== 'object' || Array.isArray(limits)) throw Error('Expected a project-to-worker-count object');
    if (!Object.hasOwn(limits, project)) return fallback;
    const count = limits[project];
    if (Number.isInteger(count) && count >= 1 && count <= 24) return count;
    throw Error(`Expected an integer from 1 to 24 for ${project}`);
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(`Ignoring ${file}: ${error.message}. Using ${fallback} workers.`);
    return fallback;
  }
}

async function runJobs(locks, workers) {
  assert(Number.isInteger(workers) && workers>0, 'Worker count must be positive');
  const pending=locks.map(lock=>Array.from({length:lock.last-lock.first+1},(_,i)=>i+lock.first)
    .filter(n=>!existsSync(fileFor(lock.folder,'games',n))));
  const counts=pending.map(x=>x.length);
  const jobs=pending.flatMap((games,batch)=>games.map(ordinal=>({batch,ordinal})));
  for (const [batch,count] of counts.entries()) if (count===0) console.log('BATCH READY '+batch);
  const count=Math.min(jobs.length,workers);
  await Promise.all(Array.from({length:count},()=>new Promise((accept,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:locks});
    let finished=false;
    const next=()=>{
      const job=jobs.shift();
      if (job) worker.postMessage(job);
      else {
        finished=true;
        worker.terminate().then(accept,reject);
      }
    };
    worker.on('message',({batch,ordinal})=>{
      const lock=locks[batch];
      console.log(`READY ${lock.project} ${lock.stage} ${ordinal}`);
      if (--counts[batch]===0) console.log('BATCH READY '+batch);
      next();
    });
    worker.on('error',reject);
    worker.on('exit',code=>{if (!finished) reject(Error(`Worker stopped with ${code}`));});
    next();
  })));
}

if (!isMainThread) {
  parentPort.on('message', async job => {
    const {batch,ordinal}=job;
    const lock=workerData[batch];
    const path=fileFor(lock.folder,'live',ordinal);
    await play(lock,ordinal,existsSync(path) ? read(path) : null);
    parentPort.postMessage(job);
  });
} else {
  const [command, configPath, ...args] = process.argv.slice(2);
  const lock = command==='wave' ? null : lockBatch(resolve(configPath));
  if (lock?.stage === 'live') assert.equal(command,'live-batch', 'Live games run through the seat mailbox');
  if (command === 'live-batch') assert.equal(lock.stage,'live');
  if (command==='wave') {
    assert(args.length>0);
    const locks=args.map(path=>lockBatch(resolve(path)));
    assert(locks.every(item=>['medium','agents'].includes(item.stage)), 'Waves are for locked automatic batches only');
    await runJobs(locks,waveWorkers(locks,Number(configPath)));
  } else if (command === 'batch' || command === 'live-batch') {
    await runJobs([lock],Number(args[0] ?? 8));
  } else {
    const ordinal = Number(args[0]), seat = Number(args[1]);
    assert(ordinal >= lock.first && ordinal <= lock.last);
    assert([0,1].includes(seat));
    const path = fileFor(lock.folder,'live',ordinal);
    const finished = fileFor(lock.folder,'games',ordinal);
    if (existsSync(finished)) {
      const {first,winner,turn,hp}=read(finished);
      console.log(JSON.stringify({first,winner,turn,hp}));
    } else {
      const state = existsSync(path) ? read(path) : {replay:fresh(lock,ordinal),decisions:[]};
      const game = reopen(state.replay);
      if (command === 'view' || command === 'suggest') {
        const view = game.view(seat);
        const choices = pickList(game,seat);
        const result = {ticket:state.decisions.length,view,choices};
        if (command === 'suggest') {
          assert(seat===0 && lock.policyHash && view.decision);
          const player = await seatA(lock,state.replay.training.botSeeds[seat]);
          const answer = player.decide(game);
          result.suggestion = {answer,index:choices.findIndex(choice=>JSON.stringify(choice)===JSON.stringify(answer)),score:player.explain(view)};
        }
        console.log(JSON.stringify(result));
      } else if (command === 'act') {
        assert.equal(game.decision.player,seat);
        assert.equal(Number(args[2]),state.decisions.length);
        const input = pickList(game,seat)[Number(args[3])];
        assert(input,'Invalid action index');
        apply(game,state.replay,state.decisions,input,'agent-direct',args.slice(4).join(' '));
        persist(lock,state.replay,game,state.decisions);
        console.log(JSON.stringify({accepted:true,waitingFor:game.decision?.player,result:game.result}));
      } else if (command === 'advance') {
        const turns = Number(args[2] ?? 0);
        const until = turns > 0 ? progress => progress.state.turn >= turns && progress.decision.player === seat &&
          progress.decision.type === 'mainPhase' && !rt.forcedAnswer(progress.decision) : () => false;
        console.log(JSON.stringify(await play(lock,ordinal,state,until)));
      } else throw Error('Expected batch, view, act or advance');
    }
  }
}
