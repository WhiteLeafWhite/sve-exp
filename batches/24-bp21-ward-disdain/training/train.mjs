import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const here = dirname(fileURLToPath(import.meta.url));
const workspace = resolve(here,'../../../..');
const repo = join(workspace,'.tools/sve-exp-publish');
const [command, project, workersText='6', profile] = process.argv.slice(2);
assert(['prepare','next','loop','wave-loop','status'].includes(command), 'Use prepare, next, loop, wave-loop, or status');
assert(['levin','mirror','dragon'].includes(project), 'Choose levin, mirror or dragon');
assert(profile === undefined || (profile === 'guide' && project === 'levin'));
const guide = profile === 'guide';
const dragon = project === 'dragon';
const archiveBatch = dragon ? '24-bp21-ward-disdain' : guide ? '23-bp21-ward-levin-guide' : '21-bp21-ward';
const archive = join(repo,'batches',archiveBatch);
const experimentPath = guide ? 'guide/' : '';
const seedPrefix = dragon ? 'bp21-ward-disdain-v1' : guide ? 'bp21-levin-guide-v1' : `bp21-${project}`;
const workers = Number(workersText);
assert(Number.isInteger(workers) && workers > 0);
const pad = n => String(n).padStart(4,'0');
const read = path => JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
const validation = read(join(here,'validation-plan.json'));
assert.equal(validation.preset,'medium-next-macro');
assert.equal(validation.effort,1);
assert.equal(validation.games,100);
const segments=Array.from({length:10+validation.games/10},(_,i)=>i);
const initialDeck = '../decks/ward.json';
const opponent = dragon ? '../decks/disdain-bp21.json' : '../decks/token.json';
const agentB = `${project}-b.mjs`;
const location = (cycle,segment) => {
  const first = (cycle-1)*200+segment*10+1;
  const last = first+9;
  const stage = segment < 10 ? 'agents' : 'medium';
  const path = [project,'cycle-'+String(cycle).padStart(2,'0'),stage,pad(first)+'-'+pad(last)].join('/');
  return {first,last,stage,path};
};

function save(path,value) {
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,JSON.stringify(value,null,2)+'\n');
}

function spawnChecked(binary,args) {
  return new Promise((accept,reject)=>{
    const child = spawn(binary,args,{cwd:here,stdio:'inherit',windowsHide:true});
    child.on('error',reject);
    child.on('close',code=>code === 0 ? accept() : reject(Error(`${binary} exited with ${code}`)));
  });
}

function frozen(cycle,segment) {
  return read(join(here,'output',experimentPath,location(cycle,segment).path,'lock.json'));
}

function games(cycle,segment) {
  const path = join(here,'output',experimentPath,location(cycle,segment).path,'games');
  return readdirSync(path).filter(file=>/^g\d+\.json$/.test(file)).sort().map(file=>read(join(path,file)));
}

function group(cycle,index) {
  return [...games(cycle,index*2),...games(cycle,index*2+1)];
}

function score(rows) {
  const points = row => row.winner === 0 ? 1 : row.winner === null ? 0.5 : 0;
  return [0,1].map(s => rows.filter(g=>g.first===s).reduce((sum,g)=>sum+points(g),0));
}

function selection(cycle) {
  const path = join(here,'output',experimentPath,project,'cycle-'+String(cycle).padStart(2,'0'),'selection.json');
  if (existsSync(path)) return read(path);
  const groups = [0,1,2,3].map(i=> {
    const locked = frozen(cycle,i*2);
    const second = frozen(cycle,i*2+1);
    assert.equal(locked.policyHash,second.policyHash);
    assert.equal(locked.policyBHash,second.policyBHash);
    assert.deepEqual(locked.decks,second.decks);
    assert.deepEqual(locked.settings,second.settings);
    const split = score(group(cycle,i));
    return {index:i,label:locked.variant,split,points:split[0]+split[1],config:locked};
  });
  const selected = [...groups].sort((a,b)=>b.points-a.points ||
    Math.min(...b.split)-Math.min(...a.split) || a.index-b.index)[0];
  const {config} = selected;
  const frozenPolicy = join(here,'revisions',config.policyHash+'.mjs');
  mkdirSync(dirname(frozenPolicy),{recursive:true});
  const aDeck = frozenDeck(config.decks[0]);
  const bDeck = frozenDeck(config.decks[1]);
  cpSync(join(config.folder,'policies',config.policyHash+'.mjs'),frozenPolicy);
  const bPolicy = config.policyBHash ? join(here,'revisions',config.policyBHash+'.mjs') : null;
  if (bPolicy) cpSync(join(config.folder,'policies',config.policyBHash+'.mjs'),bPolicy);
  const outcome={variant:config.variant,settings:config.settings,policy:frozenPolicy,policyB:bPolicy,
    deckA:aDeck,deckB:bDeck,reason:'同一批配对种子下以胜场、先后攻较弱一侧、基线优先排序。',
    candidates:groups.map(({index,label,split,points})=>({index,label,split,points}))};
  save(path,outcome);
  return outcome;
}

function frozenDeck({name,list,hash}) {
  const counts = zone => {
    const n={};
    for (const card of zone) n[card]=(n[card]??0)+1;
    return n;
  };
  const path = join(here,'revisions',hash+'.json');
  save(path,{format:'sve-deck',version:1,name,leader:list.leader,main:counts(list.main),evolve:counts(list.evolve)});
  return path;
}

function candidate(cycle,index) {
  let base, test;
  if (dragon) {
    const {baseline,variants,rounds} = read(join(here,'proposals-dragon.json'));
    if (index === 0) return baseline;
    const label = rounds[cycle]?.[index-1];
    assert(variants[label], `Missing Dragon candidate for round ${cycle}, seat ${index}`);
    base=baseline;
    test={label,...variants[label]};
  } else {
    const proposals = read(join(here,'proposals.json'))[project];
    if (!guide || cycle === 1 || index === 0) return proposals[index];
    base=proposals[0];
    test=read(join(here,'proposals-guide.json'))[cycle][index-1];
  }
  return {...base,...test,settings:{...base.settings,...test.settings,
    weights:{...base.settings.weights,...test.settings.weights},
    tactics:{...base.settings.tactics,...test.settings.tactics}}};
}

function configured(cycle,segment) {
  const loc = location(cycle,segment);
  const configPath = join(here,'configs',experimentPath,loc.path+'.json');
  if (existsSync(configPath)) return configPath;
  let variant,settings,policy,policyB,reason,deckA,deckB;
  const offset = (cycle-1)*200;
  let seedOffset,seedBank;
  if (segment < 8) {
    const i = Math.floor(segment/2);
    const sourcePath = join(here,'configs',experimentPath,location(cycle,i*2).path+'.json');
    if (segment % 2) {
      ({variant,settings,policy,policyB,reason,deckA,deckB,seedOffset,seedBank}=read(sourcePath));
    } else {
      const item = candidate(cycle,i);
      assert(item?.label && item?.settings);
      ({label:variant,settings,reason}=item);
      deckA=item.deckA ?? initialDeck;
      deckB=project==='mirror'?deckA:opponent;
      policy=item.policy??'ward-evaluator.mjs';
      policyB=agentB;
      seedOffset=offset+i*20;
      seedBank=`${seedPrefix}-train-c${cycle}`;
    }
  } else {
    ({variant,settings,policy,policyB,reason,deckA,deckB}=selection(cycle));
    const isValidation = loc.stage!=='agents';
    if (isValidation) policyB=null;
    seedOffset=offset+(isValidation?100:80);
    const standardBank=`${seedPrefix}-medium-fixed-v1`;
    const validationBank=guide || dragon ? `${seedPrefix}-medium-c${cycle}` :
      cycle===1 ? validation.firstCycleSeedBank[project] ?? standardBank : standardBank;
    seedBank=isValidation ? validationBank : `${seedPrefix}-train-holdout-c${cycle}`;
  }
  save(configPath,{project,cycle,stage:loc.stage,first:loc.first,last:loc.last,
    output:'output/'+experimentPath+loc.path,variant,settings,reason,policy,policyB,deckA,deckB,seedBank,seedOffset,
    ...(loc.stage==='medium'?{opponentPreset:validation.preset}:{}),effort:validation.effort});
  return configPath;
}

async function run(cycle,segment) {
  await spawnChecked(process.execPath,[join(here,'run.mjs'),'batch',configured(cycle,segment),String(workers)]);
  await archiveSegment(cycle,segment);
}

async function archiveSegment(cycle,segment) {
  const loc = location(cycle,segment);
  const source = join(here,'output',experimentPath,loc.path);
  const dest = join(archive,loc.path);
  await spawnChecked('python',['-X','utf8','-B',join(here,'archive.py'),source,dest]);
  const lock = frozen(cycle,segment);
  const hashes = [lock.policyHash,lock.policyBHash].filter(Boolean);
  for (const digest of hashes) {
    const policy = join('policies',digest+'.mjs');
    mkdirSync(join(dest,'policies'),{recursive:true});
    cpSync(join(source,policy),join(dest,policy));
  }
}

function sealed(cycle,segment) {
  const path=join(archive,location(cycle,segment).path);
  const manifest=join(path,'manifest.json');
  return existsSync(manifest) && existsSync(join(path,'policies',read(manifest).policyHash+'.mjs'));
}

async function runWave(cycle,segments) {
  const pending=segments.filter(segment=>!sealed(cycle,segment));
  if (!pending.length) return;
  const configs=pending.map(segment=>configured(cycle,segment));
  const child=spawn(process.execPath,[join(here,'run.mjs'),'wave',String(workers),...configs],
    {cwd:here,stdio:['ignore','pipe','inherit'],windowsHide:true});
  const lines=createInterface({input:child.stdout});
  const ready=new Set();
  let archival=Promise.resolve(), archivalError;
  lines.on('line',line=>{
    const marker=/^BATCH READY (\d+)$/.exec(line);
    if (!marker) { console.log(line); return; }
    const i=Number(marker[1]);
    if (pending[i]===undefined || ready.has(i)) {
      archivalError=Error('Unexpected archive marker '+line);
      return;
    }
    ready.add(i);
    archival=archival.then(()=>archiveSegment(cycle,pending[i])).catch(error=>{archivalError??=error;});
  });
  const exit=await new Promise((accept,reject)=>{
    child.once('error',reject);
    child.once('close',accept);
  });
  await archival;
  if (archivalError) throw archivalError;
  assert.equal(exit,0,'Wave driver failed');
  assert.equal(ready.size,pending.length,'Some batches did not reach archival');
}

function status() {
  const rows = [];
  for (let cycle=1;cycle<=10;cycle++) {
    const summaries = new Map();
    for (const segment of segments) {
      const loc = location(cycle,segment);
      const manifest = join(archive,loc.path,'manifest.json');
      if (!existsSync(manifest)) continue;
      const result = read(manifest);
      assert.equal(result.stage,loc.stage);
      const summary = summaries.get(loc.stage) ?? {cycle,stage:loc.stage,games:0,wins:0,batches:[]};
      summary.games+=result.games.length;
      summary.wins+=result.stats[0].wins;
      summary.batches.push(loc.path);
      summaries.set(loc.stage,summary);
    }
    rows.push(...summaries.values());
  }
  console.log(JSON.stringify({project,rows},null,2));
}

if (command==='status') status();
else if (command==='wave-loop') {
  outer: for (let cycle=1;cycle<=10;cycle++) {
    const waves=[segments.slice(0,8),segments.slice(8,10),segments.slice(10)];
    for (const wave of waves) {
      if (existsSync(join(here,(guide?'guide-':'')+project+'.pause'))) break outer;
      await runWave(cycle,wave);
    }
  }
  status();
}
else {
  outer: for (let cycle=1;cycle<=10;cycle++) {
    for (const segment of segments) {
      const loc = location(cycle,segment);
      if (sealed(cycle,segment)) continue;
      if (existsSync(join(here,(guide?'guide-':'')+project+'.pause'))) break outer;
      if (command==='prepare') {
        console.log(configured(cycle,segment));
        break outer;
      }
      await run(cycle,segment);
      if (command==='next') break outer;
    }
  }
  status();
}
