"""Verify a published batch from its ZIP files without the simulator. Python 3.10+."""
from pathlib import Path
from collections import Counter
import argparse, csv, hashlib, json, zipfile

def collect(folder,limit):
 def load(path):return json.loads(path.read_bytes())
 def sample(data,trace,rep):
  result=rep['info']['result']
  assert result['winner']==data['winner'] and rep['info']['turn']==data['turn']
  assert len(trace)==len(rep['inputs'])
  assert rep['training']['botSeeds']==data['bots'] and rep['options']['seed']==data['seed']
  assert data['first'] in [0,1] and result['winner'] in [0,1,None]
  stats=data['metrics']
  double=any(t['mid']['maxSameCardLooks']>=2 and t['big']['maxSameCardHits']>=2 for t in stats['turns'])
  deck=any(x.get('player')==1 and x.get('reason')=='deckOut' for x in result.get('losses',[]))
  def origin(card,zone):
   return sum(data['sources'][k]['originsByCard'].get(card,{}).get(zone,0) for k in ('mid','big'))
  return Counter(n=1,ward=int(result['winner']==0),dragon=int(result['winner']==1),draw=int(result['winner'] is None),
    wardFirst=int(result['winner']==0 and data['first']==0),wardSecond=int(result['winner']==0 and data['first']==1),
    double=int(double),dragonDouble=int(double and result['winner']==1),dragonDeck=int(deck),
    mid=int(stats['mid']['sameCardTurns']>0),big=int(stats['big']['sameCardTurns']>0),
    look=stats['mid']['looks'],paid=stats['mid']['discountPlays'],hit=stats['big']['hits'],face=stats['big']['faceDamage'],
    nation=origin('BP20-067','heldField'),fang=origin('BP15-PR13','heldEX'))
 counts={t:Counter() for t in ('agents','bot','old','new','extra','old81','new81','changes','changes81')}
 candidates=[Counter()for _ in range(20)]
 n=0
 ref=None
 for r in range(1,limit+1):
  d=folder/f'{r:02}'
  plan=load(d/'plan.json')
  assert plan['round']==r and plan['sa']==(r-1)%20
  for key in ('policyA','policyB'):
   assert hashlib.sha256((folder/'training'/'frozen'/(plan[key]+'.mjs')).read_bytes()).hexdigest()==plan[key]
  for phase in ('agents','bot'):
   first=Counter()
   baseline=[]
   with zipfile.ZipFile(d/(phase+'.zip')) as z:
    assert len(z.namelist())==203
    notes=json.loads(z.read('reviews.json'))
    assert [(j['round'],j['phase'],j['from'],j['to']) for j in notes]==[(r,phase,10*i+1,10*i+10) for i in range(10)]
    n+=len(notes)
    for i in range(1,101):
     log=json.loads(z.read(f'logs/g{i:03}.json'))
     rep=json.loads(z.read(f'replays/g{i:03}.json'))
     data=log['game']
     assert (data['round'],data['phase'],data['game'],data['sa'])==(r,phase,i,plan['sa'])
     if ref is None:ref=rep['options']['decks']
     assert ref==rep['options']['decks']
     first[data['first']]+=1
     value=sample(data,log['decisions'],rep)
     counts[phase].update(value)
     if phase=='bot':
      candidates[plan['sa']].update(value)
      continue
     group='old' if i<=20 else 'new' if i<=40 else 'extra'
     counts[group].update(value)
     if i>40:continue
     if r>=81:counts[group+'81'].update(value)
     link=data['seed'],data['first'],data['bots'],data['sa'],data['policyA']
     if i<=20:
      assert data['sb']==0
      baseline.append((link,value))
      continue
     oldLink,old=baseline[i-21]
     assert oldLink==link and data['sb']==plan['trial']
     diff=Counter(plus=int(not old['dragon'] and value['dragon']),minus=int(old['dragon'] and not value['dragon']),
       doublePlus=int(not old['double']and value['double']),doubleMinus=int(old['double']and not value['double']),
       winToDeck=int(old['dragon']and value['dragonDeck']),deckToWin=int(old['dragonDeck']and value['dragon']))
     counts['changes'].update(diff)
     if r>=81:counts['changes81'].update(diff)
   assert first=={0:50,1:50}
 assert n==limit*20 and counts['bot']['n']==counts['agents']['n']==limit*100
 assert counts['old']['n']==counts['new']['n']==limit*20
 assert counts['new']['dragon']-counts['old']['dragon']==counts['changes']['plus']-counts['changes']['minus']
 saved={}
 with (folder/'saved.csv').open(encoding='utf-8-sig')as f:
  for row in csv.reader(f):
   if row[0]=='轮':continue
   r,i=int(row[0]),int(row[1])
   if r>limit or i>40:continue
   key=r,i,row[3]
   assert key not in saved and 21<=i and row[4]
   saved[key]=row
   if row[7]:assert row[5] and row[6] and int(row[7])>=int(row[5])
 counts['saved']=dict(games=len({k[:2]for k in saved}),cards=len(saved),
   gamesUsed=len({k[:2]for k,v in saved.items()if v[7]}),used=sum(bool(v[7])for v in saved.values()),
   chain=sum(int(v[10]or 0)>=2 for v in saved.values()))
 return dict(rounds=limit,reviews=n,results=counts,botPlans=candidates)

if __name__=='__main__':
 here=Path(__file__).resolve().parent
 parser=argparse.ArgumentParser()
 parser.add_argument('end',type=int,nargs='?',default=100,choices=[80,100])
 parser.add_argument('--root',type=Path,default=here.parent if here.name=='training' else here/'reports')
 args=parser.parse_args()
 print(json.dumps(collect(args.root,args.end),ensure_ascii=False,indent=2))

