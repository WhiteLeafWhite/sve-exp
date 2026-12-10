import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const training = dirname(here);
const workspace = resolve(here, '../../../../..');
const archive = join(workspace, '.tools/sve-exp-publish/batches/25-bp21-ward-13-inferno-levin');
const rounds = {levin: 10, inferno: 10, handless: 10, puppet: 1, academy: 1};
const policies = {
  levin: 'levin-b.mjs',
  inferno: 'ward-study/inferno-b.mjs',
  handless: 'ward-study/inferno-b.mjs',
  puppet: 'ward-study/puppet-b.mjs',
  academy: 'ward-study/academy-b.mjs',
};
const stages = ['agents','medium'];
const variants = ['misato','snake'];
const settings = {
  weights: {pressure: 0.08},
  opening: false,
  tactics: {oneDrop: false, guard: true, albert: false},
};
const read = file => JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const asId = (n, width) => String(n).padStart(width,'0');
const relative = (project,cycle,stage,first,last) =>
  [project,'cycle-'+asId(cycle,2),stage,asId(first,4)+'-'+asId(last,4)].join('/');

function freeze(file, value) {
  if (existsSync(file)) {
    assert.deepEqual(read(file),value,file);
  } else {
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file,JSON.stringify(value,null,2)+'\n');
  }
}

function plan(project, cycle, stage) {
  const stageStart = 200*(cycle-1) + (stage === 'medium' ? 100 : 0);
  // Interleave corresponding 10-game batches for earlier paired review.
  return Array.from({length:5},(_,group)=>variants.map((variant,index)=>{
    const seedOffset = stageStart + 50*index;
    const first = seedOffset + 10*group + 1;
    const last = first+9;
    const loc = relative(project,cycle,stage,first,last);
    const options = {
      project,cycle,stage,first,last,variant,settings,seedOffset,
      seedBank: `bp21-ward-body-v1-${project}-${stage}-c${asId(cycle,2)}`,
      reason: '同组相同洗牌、座次和 Bot 种子。守护教仅替换三张一费守护。',
      policy: 'ward-study/ward-a.mjs',
      policyB: stage === 'agents' ? policies[project] : null,
      opponentPreset: stage === 'medium' ? 'medium-next-macro' : null,
      effort: 1,
      deckA: `ward-study/decks/${variant}.json`,
      deckB: `ward-study/decks/${project}.json`,
      output: 'ward-study/output/'+loc,
    };
    return {loc,options,file:join(here,'configs',loc+'.json')};
  })).flat();
}

function checkDeckOrder() {
  const main = deck => Object.entries(deck.main).flatMap(([card,n])=>Array(n).fill(card));
  const first = read(join(here,'decks/misato.json'));
  const second = read(join(here,'decks/snake.json'));
  assert.equal(first.leader,second.leader);
  assert.deepEqual(first.evolve,second.evolve);
  assert.equal(main(first).filter(id=>id==='CP04-101').length,3);
  assert.deepEqual(main(first).map(id=>id==='CP04-101'?'BP01-146':id),main(second));
}

function sealed(batch) {
  const folder = join(archive,batch.loc);
  const manifestPath = join(folder,'manifest.json');
  if (!existsSync(manifestPath)) return false;
  const lockPath = join(folder,'lock.json');
  const manifest = read(manifestPath);
  const lock = read(lockPath);
  assert.equal(manifest.lockSHA256,hash(lockPath));
  for (const key of ['project','cycle','stage','first','last','variant','seedBank','seedOffset','settings'])
    assert.deepEqual(lock[key],batch.options[key],`${batch.loc} ${key}`);
  assert.equal(manifest.games.length,10);
  return [lock.policyHash,lock.policyBHash].filter(Boolean)
    .every(digest=>existsSync(join(folder,'policies',digest+'.mjs')));
}

function run(bin,args) {
  const child=spawn(bin,args,{cwd:training,stdio:'inherit',windowsHide:true});
  return new Promise((ok,reject)=>{
    child.once('error',reject);
    child.once('close',code=>code===0?ok():reject(Error(`${bin} exited ${code}`)));
  });
}

async function wave(batches, workers) {
  const pending = batches.filter(batch=>!sealed(batch));
  if (!pending.length) return;
  for (const {file,options} of pending) freeze(file,options);
  const args = [join(training,'run.mjs'),'wave',String(workers),...pending.map(b=>b.file)];
  const child = spawn(process.execPath,args,{cwd:training,stdio:['ignore','pipe','inherit'],windowsHide:true});
  const received = new Set();
  const lines = createInterface({input:child.stdout});
  let archival = Promise.resolve();
  let error;
  lines.on('line',line=>{
    const match = /^BATCH READY (\d+)$/.exec(line);
    if (!match) return;
    const i = Number(match[1]);
    if (!pending[i] || received.has(i)) {
      error ??= Error(line);
      return;
    }
    received.add(i);
    const {loc,options} = pending[i];
    archival = archival.then(()=>run('python',['-X','utf8','-B',join(here,'seal.py'),
      join(training,options.output),join(archive,loc)])).catch(err=>{error ??= err;});
  });
  const exit = await new Promise((ok,reject)=>{
    child.once('error',reject);
    child.once('close',ok);
  });
  await archival;
  if (error) throw error;
  assert.equal(exit,0,'game runner failed');
  assert.equal(received.size,pending.length);
  assert(batches.every(sealed));
}

const [command,project,workersText = '12'] = process.argv.slice(2);
assert(['status','run'].includes(command),'use run or status');
assert(Object.hasOwn(rounds,project),'choose levin, inferno, handless, puppet or academy');
const workers = Number(workersText);
assert(Number.isInteger(workers) && workers > 0);
checkDeckOrder();

if (command === 'run') {
  const deck = join(here,'decks',project+'.json');
  assert(existsSync(deck),'Missing locked opponent deck: '+deck);
  if (project === 'puppet' || project === 'academy') {
    for (const prior of ['inferno','handless']) {
      for (let cycle = 1; cycle <= rounds[prior]; cycle++) {
        assert(stages.every(stage=>plan(prior,cycle,stage).every(sealed)),
          `Finish ${prior} before starting ${project}`);
      }
    }
  }
  for (let cycle = 1; cycle <= rounds[project]; cycle++) {
    for (const stage of stages) {
      await wave(plan(project,cycle,stage),workers);
      console.log(`SEALED ${project} ${cycle} ${stage} 100`);
    }
  }
} else {
  for (let cycle = 1; cycle <= rounds[project]; cycle++) {
    const count = stages.map(stage=>plan(project,cycle,stage).filter(sealed).length * 10);
    console.log(project,cycle,count.join(' '));
  }
}
