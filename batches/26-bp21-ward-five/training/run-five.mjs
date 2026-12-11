import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const training = dirname(here);
const archive = resolve(here, '../../../../../.tools/sve-exp-publish/batches/26-bp21-ward-five');
const projects = {
  inferno: 'ward-study/inferno-b.mjs',
  handless: 'ward-study/inferno-b.mjs',
  puppet: 'ward-study/puppet-b.mjs',
  academy: 'ward-study/academy-b.mjs',
  mirror: 'ward-five/mirror-b.mjs',
};
const pad = (n, width = 4) => String(n).padStart(width, '0');
const read = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const range = (start, count) => Array.from({length:count}, (_, i) => start + i);

function writeOnce(file, bytes) {
  if (!existsSync(file)) {
    mkdirSync(dirname(file), {recursive:true});
    const tmp = file + '.' + process.pid + '.tmp';
    writeFileSync(tmp, bytes);
    renameSync(tmp, file);
  }
  assert(readFileSync(file).equals(bytes), 'Frozen file differs: ' + file);
}

function save(file, data) {
  writeOnce(file, Buffer.from(JSON.stringify(data, null, 2) + '\n'));
  return data;
}

// run.mjs expects paths relative to ward-training. Keep every locked asset at
// an immutable path so an updated working copy cannot invalidate a resumed wave.
function asset(file, project) {
  const bytes = readFileSync(join(training, file));
  const path = ['ward-five', 'frozen', project, hash(bytes), basename(file)].join('/');
  writeOnce(join(training, path), bytes);
  return path;
}

function studyDecks(project) {
  const file = join(here, 'frozen', project, 'decks.json');
  if (existsSync(file)) return read(file);
  const deckA = asset('ward-study/decks/snake.json', project);
  const snake = read(join(training, deckA));
  assert.equal(snake.main['BP01-146'], 3);
  assert(!snake.main['CP04-101']);
  const deckB = project === 'mirror' ? deckA : asset('ward-study/decks/' + project + '.json', project);
  return save(file, {deckA, deckB});
}

function roundPlan(project, cycle) {
  const file = join(here, 'configs', project, 'cycle-' + pad(cycle, 2), 'candidates.json');
  if (existsSync(file)) return read(file);
  const spec = read(join(here, 'proposals.json'));
  const baseline = spec.baseline;
  const labels = spec.rounds[project]?.[cycle];
  assert.equal(labels?.length, 3, 'Missing three proposals for ' + project + ' cycle ' + cycle);
  assert.equal(new Set([baseline.label, ...labels]).size, 4, 'Duplicate candidate label');
  const candidates = [baseline, ...labels.map(label => {
    const variant = spec.variants[label];
    assert(variant?.settings && variant.reason, 'Missing candidate ' + label);
    const settings = {...baseline.settings, ...variant.settings};
    for (const key of ['weights', 'tactics']) {
      if (baseline.settings[key] || variant.settings[key]) {
        settings[key] = {...baseline.settings[key], ...variant.settings[key]};
      }
    }
    return {label, reason:variant.reason, settings};
  })].map(({label, reason, settings}) => {
    assert(typeof label === 'string' && typeof reason === 'string' && settings);
    return {label, reason, settings};
  });
  return save(file, {
    ...studyDecks(project), candidates,
    policy:asset('ward-five/ward-five-a.mjs', project),
    policyB:asset(projects[project], project),
  });
}

function location(project, cycle, segment) {
  const first = (cycle - 1) * 200 + segment * 10 + 1;
  const last = first + 9;
  const stage = segment < 10 ? 'agents' : 'medium';
  const loc = [project, 'cycle-' + pad(cycle, 2), stage, pad(first) + '-' + pad(last)].join('/');
  return {first, last, stage, loc};
}

function batch(project, cycle, segment, plan, winner) {
  const {first, last, stage, loc} = location(project, cycle, segment);
  const trainingGroup = segment < 8;
  const index = trainingGroup ? Math.floor(segment / 2) : winner;
  const item = plan.candidates[index];
  const kind = trainingGroup ? 'train' : stage === 'agents' ? 'holdout' : 'medium';
  const offset = trainingGroup ? index * 20 : stage === 'agents' ? 80 : 100;
  const options = {
    project, cycle, stage, first, last, variant:item.label, settings:item.settings, reason:item.reason,
    policy:plan.policy, policyB:stage === 'agents' ? plan.policyB : null,
    deckA:plan.deckA, deckB:plan.deckB,
    seedBank:'bp21-ward-five-v1-' + project + '-' + kind + '-c' + cycle,
    seedOffset:(cycle - 1) * 200 + offset, effort:1,
    opponentPreset:stage === 'medium' ? 'medium-next-macro' : null,
    output:'ward-five/output/' + loc,
  };
  return {loc, options, file:join(here, 'configs', loc + '.json')};
}

function sealed({loc, options}) {
  const dir = join(archive, loc);
  if (!existsSync(join(dir, 'manifest.json'))) return false;
  const m = read(join(dir, 'manifest.json'));
  const lockFile = join(dir, 'lock.json');
  const lock = read(lockFile);
  assert.equal(m.lockSHA256, hash(readFileSync(lockFile)));
  for (const key of ['project','cycle','stage','first','last','variant','settings','seedBank','seedOffset','effort','opponentPreset']) {
    assert.deepEqual(lock[key], options[key], loc + ' ' + key);
  }
  assert.equal(m.games.length, 10);
  for (const [key, field] of [['policy','policyHash'], ['policyB','policyBHash']]) {
    const digest = options[key] ? basename(dirname(options[key])) : undefined;
    assert.equal(lock[field], digest, loc + ' ' + field);
    if (digest && !existsSync(join(dir, 'policies', digest + '.mjs'))) return false;
  }
  return true;
}

function selectWinner(project, cycle, batches) {
  const scores = range(0,4).map(index => {
    const [first, second] = batches.slice(index * 2, index * 2 + 2);
    const games = [first,second].flatMap(x => read(join(archive,x.loc,'manifest.json')).games);
    const split = [0,1].map(seat => {
      const rows = games.filter(g => g.first === seat);
      assert.equal(rows.length, 10);
      return rows.reduce((sum,g) => sum + (g.winner === 0 ? 1 : g.winner === null ? 0.5 : 0), 0);
    });
    return {index, label:first.options.variant, split, points:split[0] + split[1]};
  });
  const [best] = [...scores].sort((a,b) => b.points - a.points ||
    Math.min(...b.split) - Math.min(...a.split) || a.index - b.index);
  save(join(here,'output',project,'cycle-' + pad(cycle,2),'selection.json'), {winner:best.index, variant:best.label, candidates:scores});
  return best.index;
}

function processExit(child) {
  return new Promise((ok, fail) => {
    child.once('error', fail);
    child.once('close', (code, signal) => code === 0 ? ok() : fail(Error('Child exited ' + (signal ?? code))));
  });
}

async function seal(item) {
  await processExit(spawn('python', ['-X','utf8','-B',join(training,'ward-study','seal.py'),
    join(training,item.options.output),join(archive,item.loc)], {cwd:training, windowsHide:true, stdio:'inherit'}));
}

async function wave(batches, workers) {
  const pending = batches.filter(x => !sealed(x));
  if (!pending.length) return;
  pending.forEach(({file, options}) => save(file, options));
  const child = spawn(process.execPath, [join(training,'run.mjs'),'wave',String(workers),...pending.map(x=>x.file)],
    {cwd:training, windowsHide:true, stdio:['ignore','pipe','inherit']});
  const ready = new Set();
  const lines = createInterface({input:child.stdout});
  let archiveJobs = Promise.resolve();
  let failure;
  lines.on('line', line => {
    const match = /^BATCH READY (\d+)$/.exec(line);
    if (!match) return;
    const i = Number(match[1]);
    if (!pending[i] || ready.has(i)) { failure ??= Error('Invalid batch marker: ' + line); return; }
    ready.add(i);
    archiveJobs = archiveJobs.then(() => seal(pending[i])).catch(err => { failure ??= err; });
  });
  try { await processExit(child); } finally { await archiveJobs; }
  if (failure) throw failure;
  assert.equal(ready.size, pending.length);
  assert(batches.every(sealed), 'Wave incompletely archived');
}

const [command, project, workersArg='8', lastArg='10'] = process.argv.slice(2);
assert(['run','prepare','status'].includes(command), 'Use run, prepare, or status');
assert(Object.hasOwn(projects, project), 'Choose inferno, handless, puppet, academy or mirror');
const workers = Number(workersArg), last = Number(lastArg);
assert(Number.isInteger(workers) && workers > 0);
assert(Number.isInteger(last) && last >= 1 && last <= 10);
for (const cycle of range(1,last)) {
  if (command === 'status') {
    const counts = [0,0];
    for (const segment of range(0,20)) {
      const {loc} = location(project,cycle,segment);
      const file = join(archive,loc,'manifest.json');
      if (existsSync(file)) counts[Number(segment >= 10)] += read(file).games.length;
    }
    console.log(project,cycle,...counts);
    continue;
  }
  const plan = roundPlan(project,cycle);
  const candidates = range(0,8).map(i => batch(project,cycle,i,plan));
  if (command === 'prepare') {
    candidates.forEach(({file,options}) => save(file,options));
    console.log('PREPARED',project,cycle,candidates.length);
    break;
  }
  await wave(candidates,workers);
  const winner = selectWinner(project,cycle,candidates);
  console.log('SELECTED',project,cycle,plan.candidates[winner].label);
  await wave(range(8,2).map(i=>batch(project,cycle,i,plan,winner)),workers);
  await wave(range(10,10).map(i=>batch(project,cycle,i,plan,winner)),workers);
  console.log('SEALED',project,cycle,200);
}
