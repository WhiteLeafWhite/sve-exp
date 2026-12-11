import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const archiveName = '26-bp21-ward-five';
const projects = {
  inferno: '永火梦魇（骰子）',
  handless: '永火梦魇（非骰子）',
  puppet: '人偶妖精',
  academy: '学院法',
  mirror: '守护教内战',
};
const rounds = 10;
const practice = 100;
const validation = 100;
const batchSize = 10;
const armSize = 20;
const candidates = 4;
const roundSize = practice + validation;
const expectedGames = Object.keys(projects).length * rounds * roundSize;
const expectedBatches = expectedGames / batchSize;
const parent = resolve(here, '..');
const defaultArchive = basename(parent) === archiveName ?
  parent : resolve(here, `../../../../../.tools/sve-exp-publish/batches/${archiveName}`);
const read = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const pad = (number, length) => String(number).padStart(length, '0');
const opponent = 'medium-next-macro';

function parseOptions(argv) {
  const options = {root: defaultArchive};
  let rootProvided = false;
  for (const arg of argv) {
    if (arg === '--json') options.json = true;
    else if (arg === '--require-complete') options.requireComplete = true;
    else if (arg === '--verify-replays') options.verifyReplays = true;
    else {
      assert(!arg.startsWith('--') && !rootProvided, `未知参数 ${arg}`);
      options.root = resolve(arg);
      rootProvided = true;
    }
  }
  return options;
}

function plan(project, cycle, offset) {
  const stage = offset < practice ? 'agents' : 'medium';
  const first = (cycle - 1) * roundSize + offset + 1;
  const last = first + batchSize - 1;
  const range = pad(first, 4) + '-' + pad(last, 4);
  const rel = [project, 'cycle-' + pad(cycle, 2), stage, range].join('/');
  return {project, cycle, offset, stage, first, last, range, rel};
}

function score(rows) {
  const base = () => ({win: 0, loss: 0, draw: 0});
  const out = {total: base(), first: base(), second: base(), played: rows.length};
  for (const {winner, first} of rows) {
    const result = winner === 0 ? 'win' : winner === 1 ? 'loss' : 'draw';
    out.total[result]++;
    out[first === 0 ? 'first' : 'second'][result]++;
  }
  return out;
}

function observeDeck(config, staticDecks) {
  const {project, decks} = config;
  const [a, b] = decks;
  const key = project === 'mirror' ? 'haven' : project;
  for (const [id, hash] of [['haven', a.hash], [key, b.hash]]) {
    if (staticDecks.has(id)) assert.equal(staticDecks.get(id), hash, `${project} 牌表在训练中改变`);
    else staticDecks.set(id, hash);
  }
  assert.equal(a.list.main.filter(card => card === 'BP01-146').length, 3, `${project} 蛇祭司数量不符`);
  assert(!a.list.main.includes('CP04-101'), `${project} A 席牌表含美里`);
}

function verifyReplay(folder, match, lock) {
  const bytes = readFileSync(join(folder, match.replay));
  assert.equal(sha(bytes), match.replaySHA256, match.replay);
  const replay = JSON.parse(bytes);
  assert.deepEqual([replay.format, replay.version], ['sve-replay', 1], match.replay);
  assert.deepEqual(replay.options.decks, lock.decks.map(deck => deck.list), match.replay);
  assert.deepEqual(
    [replay.options.seed, replay.options.turnOrder, replay.options.restrictionList, replay.training.game,
      replay.training.first, replay.training.botSeeds, replay.info.result.winner, replay.inputs.length],
    [match.seed, 'player' + (match.first + 1), lock.restrictionId, match.game,
      match.first, match.botSeeds, match.winner, match.inputCount], match.replay);
  assert.deepEqual([replay.training.policyHash, replay.training.policyBHash ?? null],
    [lock.policyHash, lock.policyBHash ?? null], match.replay);
  if (lock.stage === 'medium') assert.equal(replay.options.controllers[1], 'medium', match.replay);
}

function readBatch(options, planned, staticDecks) {
  const {project, cycle, offset, stage, first, last, range, rel} = planned;
  const folder = join(options.root, rel);
  const manifestFile = join(folder, 'manifest.json');
  if (!existsSync(manifestFile)) return null;
  const manifest = read(manifestFile);
  const lockBytes = readFileSync(join(folder, 'lock.json'));
  assert.equal(sha(lockBytes), manifest.lockSHA256, rel);
  const lock = JSON.parse(lockBytes);
  const hashes = [lock.policyHash, lock.policyBHash].filter(Boolean);
  // The runner publishes the policies just after the manifest. Treat that interval as pending.
  if (hashes.some(id => /^[0-9a-f]{64}$/.test(id) && !existsSync(join(folder, 'policies', id + '.mjs')))) return null;
  assert.deepEqual([lock.project, lock.cycle, lock.stage, lock.first, lock.last], [project, cycle, stage, first, last], rel);
  assert.deepEqual(
    [manifest.project, manifest.cycle, manifest.stage, manifest.segment, manifest.firstGame, manifest.lastGame, manifest.seatBase],
    [project, cycle, stage, range, first, last, 0], rel);
  assert(typeof lock.variant === 'string' && lock.variant.length && typeof lock.settings === 'object' && lock.settings !== null, rel);
  assert(lock.policyHash && typeof lock.policyHash === 'string', rel);
  assert(lock.effort === 1 && lock.restrictionId === '10_26_JPN', `${rel} 难度或禁限表不符`);
  const kind = offset < candidates * armSize ? 'train' : stage === 'agents' ? 'holdout' : 'medium';
  const start = (cycle - 1) * roundSize + (stage === 'medium' ? practice : Math.floor(offset / armSize) * armSize);
  assert.deepEqual([lock.seedBank, lock.seedOffset], [`bp21-ward-five-v1-${project}-${kind}-c${cycle}`, start], rel);
  if (stage === 'medium') {
    assert(!lock.policyBHash && lock.opponentPreset === opponent, `${rel} 对手并非原生中等`);
    assert.equal(manifest.opponentPreset, opponent, rel);
    assert.equal(manifest.effort, lock.effort, rel);
  } else {
    assert(lock.policyBHash && lock.policyBHash !== lock.policyHash, `${rel} 缺少 B 席对练策略`);
    assert.equal(lock.opponentPreset ?? null, null, `${rel} 对练锁用了验收预设`);
  }
  for (const id of hashes) {
    assert.match(id, /^[0-9a-f]{64}$/, rel);
    assert.equal(sha(readFileSync(join(folder, 'policies', id + '.mjs'))), id, rel);
  }
  assert.equal(lock.decks.length, 2, rel);
  for (const deck of lock.decks) {
    assert.equal(sha(JSON.stringify(deck.list)), deck.hash, rel);
    assert.equal(deck.list.main.length, 40, rel);
    assert(deck.list.evolve.length <= 10, rel);
  }
  const deckHashes = lock.decks.map(deck => deck.hash);
  assert.deepEqual([manifest.deckHashes, manifest.policyHash], [deckHashes, lock.policyHash], rel);
  observeDeck(lock, staticDecks);
  const {games} = manifest;
  assert.equal(games.length, batchSize, rel);
  assert.equal(games.filter(game => game.first === 0).length, batchSize / 2, rel);
  const aScore = score(games);
  const aStat = manifest.stats[0];
  assert.deepEqual(
    [aStat.wins, aStat.losses, aStat.draws, aStat.firstWins, aStat.secondWins],
    [aScore.total.win, aScore.total.loss, aScore.total.draw, aScore.first.win, aScore.second.win], rel);
  for (const [index, match] of games.entries()) {
    const number = first + index;
    const id = 'g' + pad(number, 4);
    assert.deepEqual([match.game, match.id, match.replay, match.first],
      [number, id, 'replays/' + id + '.json', (number - 1) % 2], rel);
    assert([0, 1, null].includes(match.winner), rel);
    assert(typeof lock.seedBank === 'string' && Number.isInteger(lock.seedOffset), rel);
    assert.equal(match.seed, lock.seedBank + ':' + Math.ceil((number - lock.seedOffset) / 2), rel);
    assert.deepEqual(match.botSeeds, [match.seed + ':A', match.seed + ':B'], rel);
    assert.deepEqual(
      [match.deckHashes, match.policyHash, match.policyBHash ?? null],
      [deckHashes, lock.policyHash, lock.policyBHash ?? null], rel);
    if (stage === 'medium') {
      assert.equal(match.opponentPreset, opponent, rel);
      const bSources = Object.keys(match.counts[1]);
      assert(bSources.includes('medium-bot') && bSources.every(id => ['forced', 'medium-bot'].includes(id)), rel);
    }
    assert(existsSync(join(folder, match.replay)), `${rel} 缺少录像 ${id}`);
    for (const seat of [1, 2]) assert(existsSync(join(folder, 'logs', `player${seat}-${id}.txt`)), `${rel} 缺少分席日志 ${id}`);
    if (options.verifyReplays) verifyReplay(folder, match, lock);
  }
  return {rel, lock, games};
}

function aVersion(lock) {
  return {label: lock.variant, settings: lock.settings, policy: lock.policyHash, decks: lock.decks.map(deck => deck.hash),
    engine: lock.engine, restriction: lock.restrictionId, effort: lock.effort};
}

function group(batches, context) {
  const first = batches[0]?.lock;
  const games = batches.flatMap(batch => batch.games);
  const version = first && aVersion(first);
  const opponentPolicy = first?.policyBHash ?? null;
  for (const {lock, rel} of batches) {
    assert.deepEqual(aVersion(lock), version, `${rel} 同组 A 策略不符`);
    assert.equal(lock.policyBHash ?? null, opponentPolicy, `${rel} 同组 B 策略不符`);
    assert.equal(lock.opponentPreset ?? null, first.opponentPreset ?? null, `${rel} 同组对手预设不符`);
  }
  const bySeed = new Map();
  for (const game of games) {
    const key = JSON.stringify([game.seed, game.first, game.botSeeds]);
    assert(!bySeed.has(key), `${context} 组内重用了同种同席对局`);
    bySeed.set(key, game);
  }
  return {version, opponentPolicy, games, bySeed};
}

const points = result => 2 * result.win + result.draw;

function selectedVersion(arms, holdout, medium, context) {
  if (arms[0].version) assert.equal(arms[0].version.label, 'F0', `${context} 第一组不是 F0`);
  const labels = arms.flatMap(arm => arm.version ? [arm.version.label] : []);
  assert.equal(new Set(labels).size, labels.length, `${context} 候选名称重复`);
  if (holdout.version && medium.version) {
    assert.deepEqual(holdout.version, medium.version, `${context} 留出与中等的 A 策略不同`);
  }
  const actual = holdout.version ?? medium.version;
  if (actual && labels.length === candidates) assert(labels.includes(actual.label), `${context} 冻结了未参评版本`);
  if (arms.some(arm => arm.games.length !== armSize)) return actual?.label ?? null;
  const ranked = arms.map((arm, index) => {
    const result = score(arm.games);
    return {arm, index, value: points(result.total), weaker: Math.min(points(result.first), points(result.second))};
  }).sort((a, b) => b.value - a.value || b.weaker - a.weaker || a.index - b.index);
  const selected = ranked[0].arm.version;
  if (actual) assert.deepEqual(actual, selected, `${context} 冻结版与候选排名不符`);
  return selected.label;
}

function pairEffect(base, candidate, index, context) {
  const result = {pairs: 0, newWins: 0, lostWins: 0, resolvedFlipsToWin: 0, resolvedFlipsToLoss: 0,
    withDraw: 0, pointsDelta: 0, firstWinDelta: 0, secondWinDelta: 0};
  for (const [key, tested] of candidate.bySeed) {
    const old = base.bySeed.get(key);
    if (!old) continue;
    assert.equal(tested.game, old.game + armSize * index, `${context} 配对局号错位`);
    result.pairs++;
    const won = Number(tested.winner === 0) - Number(old.winner === 0);
    if (won === 1) result.newWins++;
    if (won === -1) result.lostWins++;
    if (old.winner === 1 && tested.winner === 0) result.resolvedFlipsToWin++;
    if (old.winner === 0 && tested.winner === 1) result.resolvedFlipsToLoss++;
    if (old.winner !== tested.winner && [old.winner, tested.winner].includes(null)) result.withDraw++;
    const point = winner => winner === 0 ? 1 : winner === null ? 0.5 : 0;
    result.pointsDelta += point(tested.winner) - point(old.winner);
    result[old.first === 0 ? 'firstWinDelta' : 'secondWinDelta'] += won;
  }
  if (base.games.length === armSize && candidate.games.length === armSize) {
    assert.equal(result.pairs, armSize, `${context} 候选版没有完全使用基线配对种子`);
  }
  return result;
}

function canonical(value) {
  return JSON.stringify(value, (_, item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)));
  });
}

function recordEffect(pool, cycle, base, candidate, result) {
  if (result.pairs !== armSize) return;
  const config = {baseline: base.version, candidate: candidate.version, opponentPolicy: base.opponentPolicy};
  const digest = sha(canonical(config));
  if (!pool.has(digest)) {
    pool.set(digest, {label: candidate.version.label, baseline: base.version.label, config,
      configDigest: digest, rounds: [], counts: Object.fromEntries(Object.keys(result).map(key => [key, 0]))});
  }
  const entry = pool.get(digest);
  entry.rounds.push(cycle);
  for (const key of Object.keys(result)) entry.counts[key] += result[key];
}

function checkContext(groups, context) {
  const active = groups.filter(({version}) => version);
  const first = active[0]?.version;
  for (const {version} of active) {
    assert.deepEqual([version.decks, version.engine, version.restriction, version.effort],
      [first.decks, first.engine, first.restriction, first.effort], `${context} 对照的牌表、引擎或强度变化`);
  }
}

function opponentsMatch(groups, context) {
  const named = groups.filter(({version}) => version);
  for (const {opponentPolicy} of named) {
    assert.equal(opponentPolicy, named[0].opponentPolicy, `${context} 对照的 B 策略不符`);
  }
}

function seedTrack(batches, owners) {
  for (const {lock, games} of batches) {
    for (const {seed} of games) {
      // Every shuffle seed is shared only by the two seats and matching candidate arms in its cohort.
      const owner = owners.get(seed);
      assert(!owner || owner === lock.seedBank, `${seed} 跨轮、跨阶段或跨对手重复`);
      owners.set(seed, lock.seedBank);
    }
  }
}

function readCycle(options, project, cycle, decks, owners, pool) {
  const offsets = new Map();
  for (let offset = 0; offset < roundSize; offset += batchSize) {
    const batch = readBatch(options, plan(project, cycle, offset), decks);
    if (batch) offsets.set(offset, batch);
  }
  const take = (start, end) => [...offsets].filter(([offset]) => start <= offset && offset < end).map(([,batch]) => batch);
  const context = `${project}/第${cycle}轮`;
  const arms = Array.from({length: candidates}, (_, index) =>
    group(take(index * armSize, (index + 1) * armSize), `${context} 候选 ${index + 1}`));
  const holdout = group(take(candidates * armSize, practice), `${context} 留出`);
  const medium = group(take(practice, roundSize), `${context} 中等`);
  const groups = [...arms, holdout];
  checkContext([...groups, medium], context);
  opponentsMatch(groups, context);
  seedTrack([...offsets.values()], owners);
  const practiceGames = groups.flatMap(arm => arm.games);
  const selected = selectedVersion(arms, holdout, medium, context);
  const comparisons = arms.slice(1).flatMap((candidate, offset) => {
    const base = arms[0];
    if (!base.version || !candidate.version) return [];
    const result = pairEffect(base, candidate, offset + 1, context);
    recordEffect(pool, cycle, base, candidate, result);
    return [{baseline: base.version.label, candidate: candidate.version.label, ...result}];
  });
  return {
    cycle, selected, batches: offsets.size, games: offsets.size * batchSize,
    agents: score(practiceGames), holdout: score(holdout.games), medium: score(medium.games),
    candidates: arms.map(arm => ({label: arm.version?.label ?? null, ...score(arm.games)})), comparisons,
    practiceGames, holdoutGames: holdout.games, mediumGames: medium.games,
  };
}

function dirs(path) {
  return existsSync(path) ? readdirSync(path, {withFileTypes: true}).filter(entry => entry.isDirectory()).map(entry => entry.name) : [];
}

function verifySchedule(root) {
  for (const project of Object.keys(projects)) {
    const expected = new Set();
    for (let cycle = 1; cycle <= rounds; cycle++) {
      for (let offset = 0; offset < roundSize; offset += batchSize) expected.add(plan(project, cycle, offset).rel);
    }
    const base = join(root, project);
    for (const cycle of dirs(base)) for (const stage of dirs(join(base, cycle))) {
      for (const range of dirs(join(base, cycle, stage))) {
        const rel = [project, cycle, stage, range].join('/');
        if (existsSync(join(root, rel, 'manifest.json'))) assert(expected.has(rel), `${rel} 不在正式批次计划中`);
      }
    }
  }
}

function aggregate(options) {
  const report = {expectedBatches, expectedGames, batches: 0, games: 0, projects: {}};
  const decks = new Map();
  const owners = new Map();
  for (const [project, label] of Object.entries(projects)) {
    const pool = new Map();
    const cycles = [];
    for (let cycle = 1; cycle <= rounds; cycle++) cycles.push(readCycle(options, project, cycle, decks, owners, pool));
    const batches = cycles.reduce((sum, cycle) => sum + cycle.batches, 0);
    const games = cycles.reduce((sum, cycle) => sum + cycle.games, 0);
    report.batches += batches;
    report.games += games;
    const agents = score(cycles.flatMap(cycle => cycle.practiceGames));
    const holdout = score(cycles.flatMap(cycle => cycle.holdoutGames));
    const medium = score(cycles.flatMap(cycle => cycle.mediumGames));
    const trimmed = cycles.map(({practiceGames, holdoutGames, mediumGames, ...cycle}) => cycle);
    report.projects[project] = {label, batches, games, agents, holdout, medium, rounds: trimmed, effects: [...pool.values()]};
  }
  report.complete = report.batches === expectedBatches && report.games === expectedGames;
  if (options.requireComplete) {
    assert(report.complete, `尚缺 ${expectedBatches - report.batches} 批`);
    verifySchedule(options.root);
  }
  return report;
}

const wld = result => [result.win, result.loss, result.draw].join('–');
const triple = score => score.played ? [score.total, score.first, score.second].map(wld).join(' / ') : '—';
const signed = value => value > 0 ? '+' + value : String(value);

function markdown(data) {
  const lines = ['# BP21 守护教五组十轮训练成绩', '',
    `已归档 **${data.games}/${data.expectedGames} 局**（${data.batches}/${data.expectedBatches} 批）。`,
    '每格按胜–负–和记录，依次为总计、守护教先攻、守护教后攻。',
    '每轮 100 局双席含四个共用种子的 20 局候选组和单独 20 局留出。留出已经计入双席。中等验收每轮另用 100 局新种子。', '',
    '| 对局 | 已归档 | 双席 | 其中留出 | 正式中等 |', '|---|---:|---:|---:|---:|'];
  for (const matchup of Object.values(data.projects)) {
    lines.push(`| ${matchup.label} | ${matchup.games}/${rounds * roundSize} | ${triple(matchup.agents)} | ${triple(matchup.holdout)} | ${triple(matchup.medium)} |`);
  }
  for (const matchup of Object.values(data.projects)) {
    lines.push('', `## ${matchup.label}`, '',
      '| 轮 | 已归档 | 当轮选择 | 双席 | 其中留出 | 正式中等 |',
      '|---:|---:|---|---:|---:|---:|');
    for (const row of matchup.rounds) {
      lines.push(`| ${row.cycle} | ${row.games}/${roundSize} | ${row.selected ?? '—'} | ${triple(row.agents)} | ${triple(row.holdout)} | ${triple(row.medium)} |`);
    }
    if (matchup.effects.length) {
      lines.push('', '只合并完整的同轮配对，且要求各轮版本、估分设置、牌表和 B 策略相同。净胜包含与和局之间的变化。积分增量按胜 1、和 0.5 计。',
        '', '| 候选 | 轮次 | 配对 | 负转胜／胜转负 | 含和变化 | 净胜 | 积分增量 | 净胜先攻／后攻 |',
        '|---|---|---:|---:|---:|---:|---:|---:|');
      for (const {label, rounds, counts} of matchup.effects) {
        lines.push(`| ${label} | ${rounds.join('、')} | ${counts.pairs} | ${counts.resolvedFlipsToWin}／${counts.resolvedFlipsToLoss} | ${counts.withDraw} | ${signed(counts.newWins - counts.lostWins)} | ${signed(counts.pointsDelta)} | ${signed(counts.firstWinDelta)}／${signed(counts.secondWinDelta)} |`);
      }
    }
  }
  return lines.join('\n') + '\n';
}

const options = parseOptions(process.argv.slice(2));
const report = aggregate(options);
process.stdout.write(options.json ? JSON.stringify(report, null, 2) + '\n' : markdown(report));
