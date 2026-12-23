from pathlib import Path
import json,gzip,hashlib,collections,time,sys
from itertools import combinations
here=Path(__file__).resolve().parent
D=here.parent/'results'
def get(r,s):
 return json.loads(gzip.decompress((D/f'{r:02}'/(s+'.gz')).read_bytes()))
def run(first):
 groups=collections.defaultdict(dict)
 num=numtarget=numturn=0
 for r in range(first,first+20):
  sources=get(r,'bot-sources.json')
  if len(sources)!=100:raise ValueError(f'Round {r}: expected 100 sources')
  for n,src in enumerate(sources,1):
   watch=[]
   for t in src['turns']:
    targets={d['instance'] for d in t['details'] if d['kind']=='big' and d['effect']}
    if not targets:continue
    end=max(d['effectInput'] for d in t['details'] if d['kind']=='big' and d['effect'])
    watch.append((t['turn'],targets,end))
   if not watch:continue
   row=get(r,f'bot/{n:03}.json')
   rp=row['replay']
   inputs=rp['inputs']
   num+=1
   key=tuple(row['summary'].get(f) for f in ('seed','first','game'))
   hashes=[];h=hashlib.sha256()
   for item in inputs:
    h.update(json.dumps(item,sort_keys=True,separators=(',',':')).encode())
    hashes.append(h.hexdigest())
   for turn,targets,end in watch:
    stop=next((j for j in range(end-1,len(inputs)) if inputs[j]['by']==1 and inputs[j]['input'].get('action',{}).get('type')=='endMainPhase'),None)
    if stop is None:continue
    close=next((j for j in range(stop+1,len(inputs)) if inputs[j]['by']==0 and inputs[j]['input'].get('action',{}).get('type')=='endMainPhase'),len(inputs)-1)
    if close<=stop:continue
    numturn+=1
    for target in targets:
     aim=[]
     for j in range(stop+1,close+1):
      if inputs[j]['by']!=0:continue
      i=inputs[j]['input']
      if target in i.get('cards',[]) or i.get('action',{}).get('target')==target:aim.append(j+1)
     if aim:numtarget+=1
     group=groups[(*key,turn,target,stop,hashes[stop])]
     if hashes[close] in group:
      group[hashes[close]]['same'].append(r)
      continue
     group[hashes[close]]=dict(r=r,n=n,aim=aim,same=[r],inputs=inputs[stop+1:close+1],hashes=hashes[stop+1:close+1])
  if r%5==0:print('read',r,'replays',num,'big turns',numturn,'aim',numtarget,flush=True)
 output=[]
 for (seed,firstPlayer,n,turn,target,stop,h0),vals in groups.items():
  if len(vals)<2:continue
  for a,b in combinations(vals.values(),2):
   if not a['aim'] and not b['aim']:continue
   k=next((i for i,(x,y) in enumerate(zip(a['hashes'],b['hashes'])) if x!=y),None)
   if k is None:continue
   if a['inputs'][k]['by']!=0 or b['inputs'][k]['by']!=0:continue
   if not any(x>stop+1+k for x in a['aim']+b['aim']):continue
   if not a['aim']:a,b=b,a
   output.append(dict(first=first,seed=seed,firstPlayer=firstPlayer,n=n,turn=turn+1,target=target,idx=stop+1+k,a=a['r'],b=b['r'],aa=a['same'],bb=b['same'],aimA=a['aim'],aimB=b['aim']))
 print('block',first,'candidate pairs',len(output),'seeds',len({x['n'] for x in output}),flush=True)
 (here/f'candidates-{first}.json').write_text(json.dumps(output,indent=1),encoding='utf-8')
if __name__=='__main__':
 for first in map(int,sys.argv[1:]):run(first)

