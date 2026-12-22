import {engine,rt,root} from './match.mjs';
import {reserve} from './reserve.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {gunzipSync,gzipSync} from 'node:zlib';
import {join} from 'node:path';
for(const key of process.argv.slice(2)){
 const [round,phase]=key.split('/');
 assert(/^\d{2,3}$/.test(round)&&['agents','bot'].includes(phase));
 const dir=join(root,'results',round);
 const out=join(dir,phase+'-sources.json.gz');
 if(fs.existsSync(out))continue;
 const arr=[];
 for(let i=1;i<=100;i++){
   const {replay,summary}=JSON.parse(gunzipSync(fs.readFileSync(join(dir,phase,String(i).padStart(3,'0')+'.json.gz'))));
   const val=reserve(engine,rt,replay);
   assert.equal(val.mid.effects,summary.metrics.mid.looks);
   assert.equal(val.big.effects,summary.metrics.big.hits);
   for(const [k,t] of val.turns.entries()){
      const m=summary.metrics.turns[k];
      assert.equal(t.prefix,m.prefix);assert.equal(t.mid.effects,m.mid.looks);assert.equal(t.big.effects,m.big.hits);
   }
   arr.push(val);
 }
 fs.writeFileSync(out+'.tmp',gzipSync(JSON.stringify(arr)));
 fs.renameSync(out+'.tmp',out);
 console.log('Sources verified',key);
}
