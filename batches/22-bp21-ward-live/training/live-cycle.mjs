import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const here=dirname(fileURLToPath(import.meta.url));
const repo=resolve(here,'../../../../.tools/sve-exp-publish');
const archive=join(repo,'batches/22-bp21-ward-live');
const [command,project,cycleText='1']=process.argv.slice(2);
const cycle=Number(cycleText);
assert(['start','status'].includes(command));
assert(['levin','mirror'].includes(project));
assert(Number.isInteger(cycle)&&cycle>=1&&cycle<=10);
const round='cycle-'+String(cycle).padStart(2,'0');
const folder=join(here,'live-cycles',project,round);
const lockPath=join(folder,'cycle-lock.json');
const proposalPath=join(folder,'proposal.json');
const read=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const pad=n=>String(n).padStart(4,'0');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

function save(path,value) {
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
}

function snapshot(file) {
  const source=resolve(here,file);
  const bytes=readFileSync(source);
  const path=join(folder,'inputs',digest(bytes)+source.slice(source.lastIndexOf('.')));
  mkdirSync(dirname(path),{recursive:true});
  if (!existsSync(path)) writeFileSync(path,bytes,{flag:'wx'});
  assert.equal(digest(readFileSync(path)),digest(bytes));
  return path;
}

function freeze() {
  if (existsSync(lockPath)) return read(lockPath);
  const proposal=read(proposalPath);
  assert(proposal.policy&&proposal.deckA&&proposal.deckB&&proposal.settings);
  const lock={...proposal,project,cycle,policy:snapshot(proposal.policy),deckA:snapshot(proposal.deckA),
    deckB:snapshot(proposal.deckB),seedBank:randomUUID()};
  save(lockPath,lock);
  return lock;
}

function location(segment) {
  const first=(cycle-1)*110+segment*10+1;
  const last=first+9, stage=segment<10?'live':'medium';
  const rel=[project,round,stage,pad(first)+'-'+pad(last)].join('/');
  return {first,last,stage,rel,source:join(here,'output/live',rel),destination:join(archive,rel)};
}

function configFor(lock,segment) {
  const stage=location(segment);
  const path=join(folder,'batches',pad(stage.first)+'.json');
  if (!existsSync(path)) {
    const {policy,deckA,deckB,settings,variant,reason}=lock;
    save(path,{project,cycle,stage:stage.stage,first:stage.first,last:stage.last,output:'output/live/'+stage.rel,
      policy,deckA,deckB,settings,variant,reason,effort:1,
      ...(stage.stage==='medium'
        ? {opponentPreset:'medium-next-macro',seedBank:'bp21-live-medium-'+project,seedOffset:(cycle-1)*110+100}
        : {seedBank:lock.seedBank})});
  }
  return path;
}

function execute(program,args) {
  return new Promise((accept,reject)=>{
    const child=spawn(program,args,{cwd:here,stdio:'inherit',windowsHide:true});
    child.on('error',reject);
    child.on('close',code=>code===0?accept():reject(new Error(program+' exited with '+code)));
  });
}

if (command==='status') {
  const rows=[];
  for (let segment=0;segment<11;segment++) {
    const {stage,first,last,source,destination}=location(segment);
    const games=Array.from({length:10},(_,i)=>join(source,'games','g'+pad(first+i)+'.json'))
      .filter(existsSync).map(read);
    if (games.length||existsSync(join(source,'lock.json'))) {
      rows.push({stage,first,last,games:games.length,aWins:games.filter(x=>x.winner===0).length,
        bDirectChoices:games.flatMap(x=>x.decisions).filter(x=>x.by===1&&x.source==='agent-direct').length,
        archived:existsSync(join(destination,'manifest.json'))});
    }
  }
  console.log(JSON.stringify({project,cycle,rows}));
} else {
  const lock=freeze();
  for (let segment=0;segment<11;segment++) {
    const {stage,source,destination}=location(segment);
    if (existsSync(join(destination,'manifest.json'))) continue;
    await execute(process.execPath,[join(here,'run.mjs'),stage==='live'?'live-batch':'batch',
      configFor(lock,segment),stage==='live'?'1':'7']);
    await execute('python',['-X','utf8','-B',join(here,'archive.py'),source,destination]);
    const batchLock=read(join(source,'lock.json'));
    const policyName=batchLock.policyHash+'.mjs';
    mkdirSync(join(destination,'policies'),{recursive:true});
    copyFileSync(join(source,'policies',policyName),join(destination,'policies',policyName));
  }
}
