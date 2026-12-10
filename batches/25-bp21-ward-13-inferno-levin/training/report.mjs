import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const archiveName = '25-bp21-ward-13-inferno-levin';
const projects = {
  inferno: {label: '永火梦魇（骰子）', rounds: 10},
  handless: {label: '永火梦魇（非骰子）', rounds: 10},
  levin: {label: '雷维翁皇', rounds: 10},
  puppet: {label: '人偶妖精', rounds: 1},
  academy: {label: '学院法', rounds: 1},
};
const stages = {agents: '双席对练', medium: '中等验收'};
const variants = {misato: '美里 2/2', snake: '蛇祭司 1/3'};
const gamesPerStage = 100;
const gamesPerBatch = 10;
const gamesPerRound = gamesPerStage * Object.keys(stages).length;
const expectedGames = Object.values(projects).reduce((sum, project) => sum + project.rounds * gamesPerRound, 0);
const slots = {misato: 'CP04-101', snake: 'BP01-146'};
const windows = {round3: '己方前 3 回合', round4: '己方前 4 回合', total: '全局'};
const categories = {effect: '能力伤害', combat: '战斗伤害', defenseLoss: '减防', unattributed: '未归因伤害'};
const pad = (n, width) => String(n).padStart(width, '0');
const sha = data => createHash('sha256').update(data).digest('hex');
const read = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const compareCounts = (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]);
const defaultArchive = here.includes(archiveName) ?
  resolve(here, '..') : resolve(here, `../../../../../.tools/sve-exp-publish/batches/${archiveName}`);

function args(argv) {
  const options = {root: defaultArchive, runtime: resolve(here, '../runtime.cjs'), damage: true};
  let hasRoot = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--runtime') {
      assert(argv[i + 1] && !argv[i + 1].startsWith('--'), '--runtime needs a path');
      options.runtime = resolve(argv[++i]);
    } else if (arg === '--counts-only') options.damage = false;
    else if (arg === '--json') options.json = true;
    else if (arg === '--require-complete') options.requireComplete = true;
    else {
      assert(!arg.startsWith('--') && !hasRoot, `Unknown argument ${arg}`);
      options.root = resolve(arg);
      hasRoot = true;
    }
  }
  return options;
}

function score(rows) {
  const win = rows.filter(game => game.winner === 0).length;
  const loss = rows.filter(game => game.winner === 1).length;
  return {played: rows.length, win, loss, draw: rows.length - win - loss};
}

function validateFiles(folder, manifest, lock, expected, auditors) {
  const {project, cycle, stage, variant, first} = expected;
  const msg = `${project}/${cycle}/${stage}/${first}`;
  const last = first + 9;
  assert.deepEqual([lock.project, lock.cycle, lock.stage, lock.variant, lock.first, lock.last],
    [project, cycle, stage, variant, first, last], msg);
  assert.deepEqual([manifest.project, manifest.cycle, manifest.stage, manifest.firstGame, manifest.lastGame, manifest.seatBase],
    [project, cycle, stage, first, last, 0], msg);
  const policyHashes = [lock.policyHash, lock.policyBHash].filter(Boolean);
  assert.equal(policyHashes.length, stage === 'agents' ? 2 : 1, msg);
  assert.deepEqual([lock.effort, lock.restrictionId, lock.opponentPreset],
    [1, '10_26_JPN', stage === 'medium' ? 'medium-next-macro' : null], msg);
  for (const digest of policyHashes) {
    assert.match(digest, /^[0-9a-f]{64}$/, msg);
    assert.equal(sha(readFileSync(join(folder, 'policies', digest + '.mjs'))), digest, msg);
  }
  for (const deck of lock.decks) assert.equal(sha(JSON.stringify(deck.list)), deck.hash, msg);
  const hashes = lock.decks.map(deck => deck.hash);
  assert.deepEqual(manifest.deckHashes, hashes, msg);
  assert.equal(manifest.policyHash, lock.policyHash, msg);
  assert.equal(lock.decks[0].list.main.filter(card => card === slots[variant]).length, 3, msg);
  const games = manifest.games;
  assert.equal(games.length, 10, msg);
  assert.equal(games.filter(game => game.first === 0).length, 5, msg);
  const {win, loss, draw} = score(games);
  const {wins, losses, draws, firstWins, secondWins} = manifest.stats[0];
  assert.deepEqual([wins, losses, draws], [win, loss, draw], msg);
  assert.deepEqual([firstWins, secondWins],
    [0, 1].map(seat => score(games.filter(game => game.first === seat)).win), msg);

  return games.map((game, index) => {
    const ordinal = first + index;
    const gameId = 'g' + pad(ordinal, 4);
    const name = `replays/${gameId}.json`;
    assert.deepEqual([game.game, game.id, game.replay], [ordinal, gameId, name], msg);
    assert.equal(game.first, (ordinal - 1) % 2, msg);
    assert([0, 1, null].includes(game.winner), msg);
    assert.equal(game.seed, lock.seedBank + ':' + Math.ceil((ordinal - lock.seedOffset) / 2), msg);
    assert.deepEqual(game.botSeeds, [game.seed + ':A', game.seed + ':B'], msg);
    assert.deepEqual(game.deckHashes, hashes, msg);
    assert.deepEqual([game.policyHash, game.policyBHash], [lock.policyHash, lock.policyBHash], msg);
    if (stage === 'medium') {
      assert.equal(game.opponentPreset, 'medium-next-macro', msg);
      const sources = Object.keys(game.counts[1]);
      assert(sources.includes('medium-bot') && sources.every(id => ['forced', 'medium-bot'].includes(id)), msg);
    }
    for (const seat of [1, 2]) assert(existsSync(join(folder, 'logs', `player${seat}-${gameId}.txt`)), msg);
    const file = join(folder, name);
    if (!auditors) {
      assert(existsSync(file), msg);
      return {game, lock};
    }
    const blob = readFileSync(file);
    assert.equal(sha(blob), game.replaySHA256, msg);
    const replay = JSON.parse(blob);
    assert.deepEqual(replay.options.decks, lock.decks.map(deck => deck.list), msg);
    assert.deepEqual([replay.options.seed, replay.options.turnOrder, replay.options.restrictionList,
      replay.training.game, replay.training.first, replay.training.botSeeds, replay.info.result.winner, replay.inputs.length],
    [game.seed, 'player' + (game.first + 1), lock.restrictionId,
      game.game, game.first, game.botSeeds, game.winner, game.inputCount], msg);
    const audit = auditors.auditDamage(replay, auditors.rt, auditors.engine);
    assert.deepEqual(audit.result, replay.info.result, msg);
    return {game, lock, audit};
  });
}

function readBatch(root, meta, auditors) {
  const {project, cycle, stage, variant, first} = meta;
  const dir = `${project}/cycle-${pad(cycle, 2)}/${stage}/${pad(first, 4)}-${pad(first + 9, 4)}`;
  const folder = join(root, dir);
  const manifestFile = join(folder, 'manifest.json');
  if (!existsSync(manifestFile)) return null;
  const manifest = read(manifestFile);
  const lockBytes = readFileSync(join(folder, 'lock.json'));
  assert.equal(sha(lockBytes), manifest.lockSHA256, dir);
  const lock = JSON.parse(lockBytes);
  // seal.py writes the frozen policies after the manifest. A live report can skip this short interval.
  const hashes = [lock.policyHash, lock.policyBHash].filter(Boolean);
  if (hashes.some(hash => /^[0-9a-f]{64}$/.test(hash) && !existsSync(join(folder, 'policies', hash + '.mjs')))) return null;
  return validateFiles(folder, manifest, lock, meta, auditors).map(row => ({
    ...row, project, cycle, stage, variant, path: `${dir}/${row.game.replay}`
  }));
}

function validatePair(base, trial) {
  const {game: old, lock: original} = base;
  const {game: next, lock: candidate} = trial;
  const msg = `${base.project}/${base.cycle}/${base.stage} 第 ${old.game}／${next.game} 局`;
  assert.deepEqual([old.game + 50, old.seed, old.first, old.botSeeds],
    [next.game, next.seed, next.first, next.botSeeds], msg);
  for (const key of ['engine', 'restrictionId', 'effort', 'opponentPreset', 'settings', 'policyHash', 'policyBHash']) {
    assert.deepEqual(original[key], candidate[key], `${msg} ${key}`);
  }
  assert.deepEqual(original.decks[1].list, candidate.decks[1].list, msg);
  const from = original.decks[0].list, to = candidate.decks[0].list;
  assert.deepEqual({...from, main: from.main.map(card => card === slots.misato ? slots.snake : card)}, to, msg);
}

function pairRows(rows, visited) {
  const grouped = new Map();
  for (const row of rows) {
    const {project, cycle, stage, variant, game} = row;
    const key = JSON.stringify([game.seed, game.first, game.botSeeds]);
    const scope = [project, cycle, stage].join('/');
    assert(!visited.has(key) || visited.get(key) === scope, `跨组复用了配对键 ${key}`);
    visited.set(key, scope);
    const pair = grouped.get(key) ?? {};
    assert(!pair[variant], `在 ${scope} 重复运行了 ${variant} ${key}`);
    pair[variant] = row;
    grouped.set(key, pair);
  }
  return [...grouped.values()].filter(pair => {
    if (!pair.misato || !pair.snake) return false;
    validatePair(pair.misato, pair.snake);
    return true;
  });
}

function tally(rows) {
  const base = score(rows.map(row => row.game));
  if (!rows.some(row => row.audit)) return base;
  const count = predicate => rows.filter(({audit}) => predicate(audit)).length;
  return {...base,
    turn1: count(audit => audit.oneDrop.playedOnTurn1),
    survived3: count(audit => audit.oneDrop.survivesToThree),
    survived4: count(audit => audit.oneDrop.survivesToFour),
    threeOn3: count(audit => audit.ward.reachedThreeOnTurn3),
    threeOn4: count(audit => audit.ward.reachedThreeOnTurn4),
    usedCrest3: count(audit => audit.ward.activatedCrestOnTurn3),
    usedDestroy4: count(audit => audit.ward.activatedDestroyOnTurn4),
    damage: digestDamage(rows, audit => audit),
    onTestCard: digestDamage(rows, audit => audit.oneDrop)};
}

function digestDamage(rows, select) {
  const add = (out, input) => {
    for (const [key, value] of Object.entries(input ?? {})) out[key] = (out[key] ?? 0) + value;
  };
  const result = {};
  for (const window of Object.keys(windows)) {
    result[window] = {};
    for (const category of Object.keys(categories)) {
      const amounts = {}, sources = {};
      for (const {audit} of rows) {
        const group = select(audit)[window][category];
        add(amounts, group.amounts);
        for (const [source, counts] of Object.entries(group.sources ?? {})) add(sources[source] ??= {}, counts);
      }
      const leading23 = Object.entries(sources).map(([source, counts]) => [source, (counts[2] ?? 0) + (counts[3] ?? 0)])
        .filter(([,n]) => n > 0).sort(compareCounts).slice(0, 6)
        .map(([source]) => [source, sources[source]]);
      const leading = Object.entries(sources)
        .map(([source, amounts]) => [source, Object.values(amounts).reduce((sum, count) => sum + count, 0)])
        .sort(compareCounts).slice(0, 4).map(([source]) => [source, sources[source]]);
      result[window][category] = {amounts, leading23, leading};
    }
  }
  return result;
}

function example(row, hit) {
  return {path: row.path, game: row.game.game, turn: hit.turn, input: hit.input,
    source: hit.source, amount: hit.amount, defenseBefore: hit.defenseBefore,
    survivedInput: hit.survivedInput, defenseAfterInput: hit.defenseAfterInput};
}

function examples(pairs) {
  let retained, lost, paired;
  for (const {misato, snake} of pairs) {
    const qualifies = (hit, variant, defense) => hit.targetDef === slots[variant] && hit.category === 'effect' &&
      hit.amount === 2 && hit.defenseBefore === defense &&
      (hit.ownTurn < 3 || (hit.ownTurn === 3 && hit.activePlayer === 0));
    const one = misato.audit?.hits.find(hit => qualifies(hit, 'misato', 2) &&
      (!hit.survivedInput || (Number.isFinite(hit.defenseAfterInput) && hit.defenseAfterInput <= 0)));
    const two = snake.audit?.hits.find(hit => qualifies(hit, 'snake', 3) &&
      hit.survivedInput && hit.defenseAfterInput > 0);
    if (one) lost ??= example(misato, one);
    if (two) retained ??= example(snake, two);
    if (one?.source && one.source === two?.source) paired ??= [example(misato, one), example(snake, two)];
  }
  return {retained, lost, paired};
}

function summarize(pairs) {
  const byVariant = {};
  for (const variant of Object.keys(variants)) {
    const rows = pairs.map(pair => pair[variant]);
    byVariant[variant] = {...tally(rows), bySeat: [0, 1].map(first => score(rows.filter(row => row.game.first === first).map(row => row.game)))};
  }
  const paired = {played: pairs.length, gains: 0, losses: 0, ties: 0, drawChanges: 0};
  const bothOpened = {played: 0, misatoSurvived3: 0, snakeSurvived3: 0};
  for (const {misato, snake} of pairs) {
    const a = misato.game.winner, b = snake.game.winner;
    if (a === b) paired.ties++;
    else if (a === null || b === null) paired.drawChanges++;
    else if (b === 0) paired.gains++;
    else paired.losses++;
    if (misato.audit?.oneDrop.playedOnTurn1 && snake.audit?.oneDrop.playedOnTurn1) {
      bothOpened.played++;
      bothOpened.misatoSurvived3 += Number(misato.audit.oneDrop.survivesToThree);
      bothOpened.snakeSurvived3 += Number(snake.audit.oneDrop.survivesToThree);
    }
  }
  return {paired, byVariant, bothOpened, examples: examples(pairs)};
}

async function aggregate(options) {
  let auditors;
  if (options.damage) {
    const [{default: rt}, {auditDamage}] = await Promise.all([import(pathToFileURL(options.runtime)), import('./damage.mjs')]);
    auditors = {rt, auditDamage, engine: rt.createEngine({cards: rt.ALL_CARDS, scripts: rt.ALL_SCRIPTS})};
  }
  const state = {batches: 0, games: 0, expectedBatches: expectedGames / gamesPerBatch, expectedGames,
    projects: {}, damage: options.damage};
  const visited = new Map();
  const frozen = new Map();
  for (const [project, {label, rounds: plannedRounds}] of Object.entries(projects)) {
    const rounds = [];
    const combined = Object.fromEntries(Object.keys(stages).map(stage => [stage, []]));
    for (let cycle = 1; cycle <= plannedRounds; cycle++) {
      const summaries = {};
      for (const stage of Object.keys(stages)) {
        const begin = gamesPerRound * (cycle - 1) + (stage === 'agents' ? 0 : gamesPerStage);
        const rows = [];
        for (const [i, variant] of Object.keys(variants).entries()) {
          for (let number = 1; number <= gamesPerStage / 2; number += gamesPerBatch) {
            const first = begin + i * gamesPerStage / 2 + number;
            const data = readBatch(options.root, {project, cycle, stage, variant, first}, auditors);
            if (!data) continue;
            const {lock} = data[0];
            const fields = [lock.decks.map(deck => deck.hash), lock.engine, lock.restrictionId,
              lock.effort, lock.settings, lock.policyHash, lock.policyBHash, lock.opponentPreset];
            const key = [project, stage, variant].join('/');
            if (frozen.has(key)) assert.deepEqual(fields, frozen.get(key), `${key} 第 ${cycle} 轮配置变化`);
            else frozen.set(key, fields);
            rows.push(...data);
            state.batches++;
            state.games += data.length;
          }
        }
        const pairs = pairRows(rows, visited);
        combined[stage].push(...pairs);
        summaries[stage] = {archived: rows.length, ...summarize(pairs)};
      }
      rounds.push({cycle, stages: summaries});
    }
    state.projects[project] = {label, plannedRounds, rounds,
      stages: Object.fromEntries(Object.entries(combined).map(([stage, pairs]) => [stage, summarize(pairs)]))};
  }
  state.complete = state.batches === state.expectedBatches && state.games === state.expectedGames;
  const pairedGames = Object.values(state.projects).reduce((sum, project) =>
    sum + Object.values(project.stages).reduce((n, stage) => n + stage.paired.played * 2, 0), 0);
  state.pairedGames = pairedGames;
  if (state.complete) assert.equal(pairedGames, state.games, '正式归档齐全却有无法配对的对局');
  if (options.requireComplete) assert(state.complete, `尚缺 ${state.expectedBatches - state.batches} 批`);
  return state;
}

const wld = row => row.played ? [row.win, row.loss, row.draw].join('–') : '—';
const countFourPlus = amounts => Object.entries(amounts)
  .reduce((sum, [n, count]) => Number(n) >= 4 ? sum + count : sum, 0);
const counts = group => {
  const {amounts} = group;
  return `1 点 ${amounts[1] ?? 0}，2 点 ${amounts[2] ?? 0}，3 点 ${amounts[3] ?? 0}，4 点及以上 ${countFourPlus(amounts)}`;
};
const source23Label = counts => counts.leading23.map(([id, amounts]) =>
  `${id}（2 点 ${amounts[2] ?? 0}，3 点 ${amounts[3] ?? 0}）`).join('、') || '—';
const leadingLabel = counts => counts.leading.map(([id, amounts]) =>
  `${id}（${Object.entries(amounts).map(([n, count]) => n + ' 点 ' + count + ' 次').join('、')}）`).join('、') || '—';
const replayPoint = e => `第 ${e.game} 局总 T${e.turn}，恢复前 ${e.input - 1} 次输入`;
const replayLink = (e, label) => `[${label}录像](${e.path})`;

function damageLines(data, label, lines) {
  const {misato, snake} = data.byVariant;
  if (!misato.damage) return;
  lines.push('', `### ${label}的前期守护和伤害`, '',
    '| 指标 | 美里 2/2 | 蛇祭司 1/3 |', '|---|---:|---:|',
    `| 首回合出本轮测试卡 | ${misato.turn1} | ${snake.turn1} |`,
    `| 首回合出的同一随从存活到 3 费 | ${misato.survived3}/${misato.turn1} | ${snake.survived3}/${snake.turn1} |`,
    `| 首回合出的同一随从存活到 4 费 | ${misato.survived4}/${misato.turn1} | ${snake.survived4}/${snake.turn1} |`,
    `| 3 费回合达到三守护 | ${misato.threeOn3} | ${snake.threeOn3} |`,
    `| 4 费回合达到三守护 | ${misato.threeOn4} | ${snake.threeOn4} |`,
    `| 3 费发动纹章 | ${misato.usedCrest3} | ${snake.usedCrest3} |`,
    `| 4 费发动光灿维尔伯特破坏 | ${misato.usedDestroy4} | ${snake.usedDestroy4} |`,
    '', '| 时间 | 目标 | 伤害分类 | 美里版受击次数 | 蛇祭司版受击次数 |',
    '|---|---|---|---|---|');
  for (const [window, time] of Object.entries(windows)) {
    for (const [category, type] of Object.entries(categories)) {
      lines.push(`| ${time} | 所有我方随从 | ${type} | ${counts(misato.damage[window][category])} | ${counts(snake.damage[window][category])} |`);
    }
    lines.push(`| ${time} | 本轮测试卡 | 能力伤害 | ${counts(misato.onTestCard[window].effect)} | ${counts(snake.onTestCard[window].effect)} |`);
  }
  lines.push('',
    `两版均首回合打出测试卡的 ${data.bothOpened.played} 对里，活到 3 费的美里有 ${data.bothOpened.misatoSurvived3} 只、蛇祭司有 ${data.bothOpened.snakeSurvived3} 只。`,
    '',
    `前四回合最常见的能力伤害来源。美里版 ${leadingLabel(misato.damage.round4.effect)}。蛇祭司版 ${leadingLabel(snake.damage.round4.effect)}。`,
    '',
    `全局的 2／3 点能力伤害，按来源合计次数列出前六。美里版 ${source23Label(misato.damage.total.effect)}。蛇祭司版 ${source23Label(snake.damage.total.effect)}。`);
  const {retained, lost, paired} = data.examples;
  if (retained || lost) lines.push('');
  if (paired) {
    const [a, b] = paired;
    const outcome = a.survivedInput ? '降到零防' : '离场';
    lines.push(`- 同种子的两局都出现来自 ${a.source} 的早期 2 伤。美里${outcome}，蛇祭司仍有 ${b.defenseAfterInput} 防。美里版${replayPoint(a)}，蛇祭司版${replayPoint(b)}。`,
      `  ${replayLink(a, '美里')} · ${replayLink(b, '蛇祭司')}`);
  } else {
    if (retained) lines.push(`- 蛇祭司以 3 防吃到 2 点能力伤害，该输入结束仍在场。${replayPoint(retained)}。 ${replayLink(retained, '蛇祭司')}`);
    if (lost) {
      const outcome = lost.survivedInput ? '该输入结束已降至零防，随后离场' : '该输入结束已离场';
      lines.push(`- 美里以 2 防吃到 2 点能力伤害，${outcome}。${replayPoint(lost)}。 ${replayLink(lost, '美里')}`);
    }
  }
}

function overview(state) {
  const lines = [];
  for (const [stage, label] of Object.entries(stages)) {
    const rows = [];
    for (const {label: matchup, plannedRounds, stages: data} of Object.values(state.projects)) {
      const entry = data[stage];
      const pairs = entry.paired.played;
      if (!pairs) continue;
      const {misato, snake} = entry.byVariant;
      const cards = `| ${matchup} | ${pairs}/${plannedRounds * gamesPerStage / 2} | ${wld(misato)} | ${wld(snake)} |`;
      if (!state.damage) {
        rows.push(cards);
        continue;
      }
      const amounts = [misato, snake].map(row => row.damage.round4.effect.amounts);
      const two = amounts.reduce((sum, hits) => sum + (hits[2] ?? 0), 0);
      const three = amounts.reduce((sum, hits) => sum + (hits[3] ?? 0), 0);
      const fourPlus = amounts.reduce((sum, hits) => sum + countFourPlus(hits), 0);
      const pressure = [two, three, fourPlus].map(n => (n * 100 / (2 * pairs)).toFixed(1)).join('／');
      rows.push(`${cards} ${pressure} | ${misato.threeOn3} → ${snake.threeOn3} |`);
    }
    if (!rows.length) continue;
    const columns = '| 对局 | 完整配对 | 美里胜–负–和 | 蛇祭司胜–负–和 |';
    const dividing = '|---|---:|---:|---:|';
    lines.push('', `## ${label}对比`, '',
      state.damage ? columns + ' 2／3／≥4 点每百局命中 | 3 费三守护 |' : columns,
      state.damage ? dividing + '---:|---:|' : dividing, ...rows);
  }
  return lines;
}

function markdown(state) {
  const lines = ['# BP21 守护教 1／3 与 2／2 配对结果', '',
    `已归档 **${state.games}/${state.expectedGames} 局**（${state.batches}/${state.expectedBatches} 批），其中 ${state.pairedGames} 局两版齐全。`,
    '表中每组使用同一洗牌种子、双方 Bot 种子和先后手。未成对的已归档比赛等配对齐全后进入各项汇总。'];
  if (state.damage) lines.push(
    '能力伤害按实际命中守护教随从的事件逐目标计数。一次全体效果伤到三个目标就记三次。单局可以贡献多次命中，因此用这些次数比较常见伤害档位，估计对局出现概率需以局为单位。',
    '前 3／4 回合截至守护教该回合结束，包含此前对手回合。存活到 3／4 费跟踪首回合实际出场的同一随从。',
    '对比表的每百局命中按前 4 回合能力伤害计算，合并两种构筑后除以局数。',
    'BP11-075 的减 2 防按原生录像的施放和目标精确统计，包含致死减防。其他减防按可观察的引擎效果计数，同一次输入内出现并移除的效果可能漏计。减防单列于表中。');
  lines.push(...overview(state));
  for (const data of Object.values(state.projects)) {
    const plannedGames = data.plannedRounds * gamesPerStage;
    lines.push('', `## 对阵${data.label}`, '',
      '| 轮 | 阶段 | 已归档 | 完整配对 | 美里胜–负–和 | 蛇祭司胜–负–和 | 蛇版负转胜／胜转负 |',
      '|---:|---|---:|---:|---:|---:|---:|');
    for (const round of data.rounds) for (const [stage, entry] of Object.entries(round.stages)) {
      if (!entry.archived) continue;
      const p = entry.paired;
      lines.push(`| ${round.cycle} | ${stages[stage]} | ${entry.archived}/${gamesPerStage} | ${p.played}/${gamesPerStage / 2} | ${wld(entry.byVariant.misato)} | ${wld(entry.byVariant.snake)} | ${p.gains}／${p.losses} |`);
    }
    for (const [stage, entry] of Object.entries(data.stages)) {
      const p = entry.paired;
      const {misato, snake} = entry.byVariant;
      lines.push(`| 合计 | ${stages[stage]} | ${data.rounds.reduce((sum, round) => sum + round.stages[stage].archived, 0)}/${plannedGames} | ${p.played}/${plannedGames / 2} | ${wld(misato)} | ${wld(snake)} | ${p.gains}／${p.losses} |`);
    }
    for (const [stage, entry] of Object.entries(data.stages)) {
      const {misato, snake} = entry.byVariant;
      if (!entry.paired.played) continue;
      const [first, second] = [0, 1].map(seat => `${wld(misato.bySeat[seat])} → ${wld(snake.bySeat[seat])}`);
      lines.push('', `${stages[stage]}先攻胜–负–和 ${first}，后攻 ${second}；涉及和局的变化 ${entry.paired.drawChanges} 对。`);
      damageLines(entry, stages[stage], lines);
    }
  }
  return lines.join('\n') + '\n';
}

const options = args(process.argv.slice(2));
const state = await aggregate(options);
process.stdout.write(options.json ? JSON.stringify(state, null, 2) + '\n' : markdown(state));
