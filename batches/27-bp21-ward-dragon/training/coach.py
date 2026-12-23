import json, gzip, sys, collections, statistics, subprocess, csv, io, shutil
from pathlib import Path
from archive import rating, table, row, explain
P=Path(__file__).resolve().parent
def rd(fn):return json.loads(fn.read_text('utf8'))
def gz(fn):return json.loads(gzip.decompress(fn.read_bytes()))
limit=int(sys.argv[1])
assert 1<=limit<=100
duels=[];tests=[];plans=[]
for i in range(1,limit+1):
 d=P/'results'/f'{i:02}'
 plans.append(rd(d/'agents.json'))
 duels.extend(gz(d/'agents-archive.gz'))
 tests.extend(gz(d/'bot-archive.gz'))
assert len(tests)==len(duels)==limit*100
old=[g for g in duels if g['game']<=20]
new=[g for g in duels if 20<g['game']<=40]
training=[g for g in duels if g['game']>40]
pairs=list(zip(old,new,strict=True))
def order(g):return (g['round'],g['seed'],g['first'],*g['bots'])
assert all(order(x)==order(y) and x['sa']==y['sa'] and x['policyB']==y['policyB'] for x,y in pairs)
def extras(g,key):
 m=g['sources'][key]
 return m['held']-m['originsByCard'].get('BP20-T05',{}).get('heldEX',0)
def both(g):return any(t['mid']['maxSameCardLooks']>=2 and t['big']['maxSameCardHits']>=2 for t in g['metrics']['turns'])
def group(gs):
 v=rating(gs)
 for k in ['mid','big']:
  v[k+'held']=sum(extras(g,k) for g in gs)
  v[k+'any']=sum(extras(g,k)>0 for g in gs)
  v[k+'turns']=sum(g['metrics'][k]['sameCardTurns'] for g in gs)
 v['chainwin']=sum(both(g) and g['winner']==1 for g in gs)
 return v
def strat(x):return x['policyB'][:8]
def compare(gs1,gs2,name):
 o=group(gs1);n=group(gs2)
 return '| '+name+' | '+str(n['n'])+' | '+' | '.join(str(o[k])+' → '+str(n[k])for k in ['win','mm','bm','both','me','bh','midheld','bigheld'])+' |'
a,b,c=map(group,[old,new,training])
def wins(gs):
 return sum(g['winner']==0 for g in gs)
def split(gs):
 return ' / '.join(str(sum(g['winner']==0 and g['first']==x for g in gs))for x in [0,1])
def paired(f):
 x=sum(f(a) and not f(b) for a,b in pairs);y=sum(f(b) and not f(a) for a,b in pairs)
 return f'新增 {y} 局，失去 {x} 局，净变化 {y-x:+} 局'
def source(gs,k):
 v=collections.Counter()
 for g in gs:
  for card,places in g['sources'][k]['originsByCard'].items():
   v[card]+=sum(places.get(z,0)for z in ['heldHand','heldField','heldEX'])
 return '、'.join(x+' × '+str(y)for x,y in v.most_common(6) if y)
print('groups',limit,'duels ward',wins(duels),split(duels),'bot ward',wins(tests),split(tests))
lines=[f'# 守护教对侮蔑龙 · 截至第 {limit} 轮','',
 f'共 {limit*200:,} 场，双席和人机各 {limit*100:,} 场。守护教双席 {wins(duels)} 胜（先后攻 {split(duels)}），人机 {wins(tests)} 胜（先后攻 {split(tests)}）。两个阶段的对手不同，龙席专项只看双席。','',
 f'每轮前 20 场旧龙席与第 21–40 场新版龙席逐局对应。以下 {len(pairs):,} 组对照固定双方牌表、先手、守护教策略、洗牌与决策种子。随后 {len(training):,} 场按前面结果选择策略和练习，单列展示。','',explain(),'',*table(),row('旧版配对',a),row('新版配对',b),row('另行加练',c),'',
 '### 同牌序中，哪些局改变了结果','',
 '- 龙获胜，'+paired(lambda g:g['winner']==1)+'。',
 '- 同张中五妹同回合至少看两次，'+paired(lambda g:g['metrics']['mid']['sameCardTurns']>0)+'。',
 '- 同张大五妹同回合至少命中两次，'+paired(lambda g:g['metrics']['big']['sameCardTurns']>0)+'。',
 '- 两者在同一回合分别连续生效，'+paired(both)+'。',
 f"- 上述双连锁局中，原龙方胜 {a['chainwin']}/{a['both']}，新版龙方胜 {b['chainwin']}/{b['both']}，后续加练胜 {c['chainwin']}/{c['both']}。能做出连锁的局容易本就有更多资源，这项不能当因果胜率。",'',
 '### 攒源是否实际用上','',
 '直接自伤来源只计生效次数。下表「旧资源」包括上个龙回合结束时已有的手牌、场上牌和 EX，排除自动留场的 BP20-T05 纹章。墓场重打和本回合刚翻出的牌不算攒下来的资源。同一张来源若同时伤到两张五妹会分别计数。','',
 '| 按录像配对 | 组数 | 龙胜 | 中连 | 大连 | 两者均连 | 减费实出 | 大命中 | 中用旧资源 | 大用旧资源 |','|---|---:|---:|---:|---:|---:|---:|---:|---:|',compare(old,new,'全部')]
for version in dict.fromkeys(strat(g) for g in new):
 samples=[(x,y)for x,y in pairs if strat(y)==version]
 lines.append(compare([x for x,y in samples],[y for x,y in samples],version))
for sb in range(1,6):
 samples=[(x,y)for x,y in pairs if y['sb']==sb]
 if samples:lines.append(compare([x for x,y in samples],[y for x,y in samples],'策略 '+str(sb)))
lines+=['',f"中五妹用上旧资源的对局从 {a['midany']} 局到 {b['midany']} 局。大五妹从 {a['bigany']} 局到 {b['bigany']} 局。不能仅凭某张牌上回合在手，就判断玩家是刻意保留。",'','新版龙方中五妹的跨回合来源（含纹章）按次数为 '+source(new,'mid')+'。','',
 '新版龙方大五妹的跨回合来源（含纹章）按次数为 '+source(new,'big')+'。','',
 '### 守护教的同牌序比较','',
 '每 20 轮轮换 50 个洗牌种子，每个种子各打一次先攻和后攻。只选已经完成的 20 轮组，表中所有候选都和各组的基础方案打相同牌序。结果按净胜场排列。小差距需要另取新牌序复测。','',
 '| 方案 | 胜 / 场 | 先攻胜 / 后攻胜 | 对基础版新增 / 失去 | 分组胜场差 |','|---|---:|---:|---:|---|']
def head(g):return (g['seed'],g['first'],*g['bots'])
complete=limit//20
by={}
if complete:
 for sa in range(20):
  ss=[g for g in tests if g['sa']==sa and g['round']<=complete*20]
  assert len(ss)==complete*100
  if not sa: ref=ss
  assert all(head(x)==head(y)for x,y in zip(ref,ss))
  plus=sum(x['winner']!=0 and y['winner']==0 for x,y in zip(ref,ss));minus=sum(x['winner']==0 and y['winner']!=0 for x,y in zip(ref,ss))
  delta=[wins(ss[i:i+100])-wins(ref[i:i+100]) for i in range(0,len(ss),100)]
  by[sa]=(wins(ss),split(ss),plus,minus,delta)
 for sa,(n,sp,plus,minus,delta) in sorted(by.items(),key=lambda z:-z[1][0]):
  lines.append('| '+str(sa)+' '+plans[sa]['a']+' | '+str(n)+' / '+str(len(ref))+' | '+sp+' | '+str(plus)+' / '+str(minus)+' | '+', '.join(f'{x:+}' for x in delta)+' |')
lines+=['','### 实战定位','', '录像包可在对应轮次下载。下列输入数表示从开局回放至该回合开始的位置。','']
for desc,gs,method in [('同回合连续触发两种五妹',[g for g in new+training if both(g) and g['winner']==1],lambda t:min(t['mid']['maxSameCardLooks'],t['big']['maxSameCardHits'])),('同一张大五妹连续命中',[g for g in new+training if g['winner']==1],lambda t:t['big']['maxSameCardHits']),('同一张中五妹连续看牌',[g for g in new+training if g['winner']==1],lambda t:t['mid']['maxSameCardLooks'])]:
 if not gs:continue
 g=max(gs,key=lambda g:max([method(t)for t in g['metrics']['turns']]+[0]))
 rnd=f"{g['round']:02}";gid=f"{g['game']:03}"
 path=P/'results'/rnd
 rec=gz(path/'agents'/(gid+'.json.gz'))
 turn=max(rec['summary']['metrics']['turns'],key=method)
 tr=gz(path/'agents-sources.json.gz')[g['game']-1]
 acts=next(t['details']for t in tr['turns']if t['prefix']==turn['prefix'])
 effects=' → '.join(d['source']+{'look':'看牌','board':'解场','face':'打脸'}[d['effect']]for d in acts if d['effect'])
 m,h=turn['mid'],turn['big']
 lines.extend([f"**{desc}**　[第 {rnd} 轮第 {gid} 局](./{rnd}/agents.zip) 的 replays/g{gid}.json，前 {turn['prefix']} 个输入。龙方第 {turn['dragonTurn']} 回合。中五妹共看 {m['looks']} 次，减费打出 {m['discountPlays']} 张。大五妹共命中 {h['hits']} 次，打脸 {h['faceDamage']} 点，解场 {h['boardDamage']} 点。单卡最高分别为 {m['maxSameCardLooks']} 和 {h['maxSameCardHits']}。",'',effects+'。',''])
print(*(v for v in lines if v.startswith('| 全部')or v.startswith('| 策略')or v.startswith('| b066')or v.startswith('**同回合')),sep='\n')
print('top Ward',sorted(by.items(),key=lambda z:-z[1][0])[:3])
if limit>=70:
 subprocess.run(['node',str(P/'saved.mjs'),'1',str(limit)],check=True)
 observed=[]
 stream=io.StringIO(newline='')
 writer=csv.writer(stream)
 writer.writerow(['轮','局','龙方策略','国度场上编号','主动保留的输入序号','发动输入','墓场编号','五妹生效对应自伤输入','龙方回合','生效类别','同张五妹当回合生效总次'])
 for r in range(1,limit+1):
  rows=gz(P/'saved'/f'{r:02}.json.gz')
  assert [x['game']for x in rows]==list(range(21,101))
  for x in rows:
   x['round']=r
   observed.append(x)
   for c in x['cards']:
    assert len(c['used'])<=1
    d=(c['used']or[{}])[0]
    writer.writerow([r,x['game'],x['style'],c['id'],' / '.join(map(str,c['ended'])),c['activated'],c['grave'],d.get('n'),d.get('turn'),{None:'','look':'中看牌','board':'大解场','face':'大打脸'}[d.get('effect')],d.get('count')])
 block=['### 主动留国度后，哪一张真的触发了五妹','',
   '只追踪龙方明确决定保留《侮蔑之国》并结束主要阶段、当时有合法发动选项的局。记录当时场上可发动的每一张，同一张跨数回合只计一次。沿场上编号追踪到墓场编号，核对它确实造成自伤以及后续看牌或伤害结算。纹章、其他手牌或新抽到的同名牌不混入。','',
   '| 样本 | 总局 | 有主动留牌的局 | 同一张实际触发五妹的局 | 留下张数 | 后续发动 | 中看牌 | 大解场 | 大打脸 | 其中用于同张五妹当回合连续生效 |',
   '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|']
 for name,gs in [('新版配对',[x for x in observed if x['game']<=40]),('后续加练',[x for x in observed if x['game']>40]),('第 81 轮起的新版配对',[x for x in observed if x['round']>=81 and x['game']<=40])]:
  if not gs:continue
  cards=[c for x in gs for c in x['cards']]
  effects=[d for c in cards for d in c['used']]
  values=[len(gs),sum(bool(x['cards'])for x in gs),sum(any(c['used']for c in x['cards'])for x in gs),len(cards),sum(c['activated']is not None for c in cards),*[sum(d['effect']==e for d in effects)for e in ['look','board','face']],sum(d['count']>=2 for d in effects)]
  block.append('| '+name+' | '+' | '.join(map(str,values))+' |')
 block+=['','后三种效果按张数计，最后一列是其中一部分，包含发动连锁的第一发。某局留两张只用一张触发，仍只记一局。后 20 轮数据是新版配对的子集。这个统计能确认被保留的牌后来确实用上，不能单独说明提前交掉会输。','',
  '[逐张核对表](saved.csv) · [第 37 轮第 27 局录像](examples/37-agents-027.json) · [逐步解析](practice.md)','']
 pos=lines.index('### 守护教的同牌序比较')
 lines[pos:pos]=block
 if '--write' in sys.argv:
  output=P/'reports'/'saved.csv'
  output.with_suffix('.tmp').write_bytes(stream.getvalue().encode('utf-8-sig'))
  output.with_suffix('.tmp').replace(output)
if limit>=80 and '--write' in sys.argv:
 end=limit//20*20
 analysis=P/'devWard'
 script=analysis/'ward_pairs.py'
 report=f'ward-pairs-{end:03}'
 if limit==end or not (analysis/(report+'.md')).exists():
  subprocess.run([sys.executable,'-X','utf8','-B',str(script),str(end)],check=True)
 public=P/'reports'/'training'/'devWard'
 public.mkdir(exist_ok=True,parents=True)
 for name in ['pairs.py','lib.mjs','evidence.mjs','ward_pairs.py']+[report+t for t in ('.md','.csv','-all.csv','.json')]:
  shutil.copyfile(analysis/name,public/name)
 focus=rd(analysis/(report+'.json'))['stats']['主样本']
 pos=lines.index('### 实战定位')
 lines[pos:pos]=['### 大五妹已进化，还能靠堆守护挡过去吗','',
  f"截至第 {end} 轮，人机录像中有 {focus['n']} 组在分歧前输入完全相同，一边解掉刚打过伤害的进化大五妹，另一边让她留场、增加守护且至少有两体守护。解掉她的路线，下一龙回合败北 {focus['clearDiedNext']} 局。留她在场的路线，下一龙回合败北 {focus['leaveDiedNext']} 局。两条路线最终分别赢 {focus['clearWins']} 和 {focus['leaveWins']} 局。",'',
  f"先检查能不能当回合收掉对手。没有斩杀时，若放着大五妹让她继续借自伤打脸，优先考虑把她处理掉。配对之后两条路线的其他动作也可能变化。[分组数据与选局方法](training/devWard/{report}.md) · [逐组回放定位](training/devWard/{report}.csv)",'']
if '--write' in sys.argv:
 (P/'coach.md').write_text('\n'.join(lines)+'\n','utf8')
 (P/'reports'/'coach.md').write_text('\n'.join(lines)+'\n','utf8')
