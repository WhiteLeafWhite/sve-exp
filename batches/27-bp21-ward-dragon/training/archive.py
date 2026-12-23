from pathlib import Path
import hashlib, gzip, json, io, csv, zipfile, shutil, subprocess, sys, datetime, collections
D=Path(__file__).resolve().parent
REPO=D.parents[3]/'.tools'/'sve-exp-publish'
BATCH='batches/27-bp21-ward-dragon'
PUB=D/'reports'
def obj(p):
 return json.loads(p.read_text('utf-8-sig'))
def gz(p):
 return json.loads(gzip.decompress(p.read_bytes()))
def save(fn,contents):
 f=PUB/fn
 f.parent.mkdir(parents=True,exist_ok=True)
 f.write_text(contents.rstrip()+'\n','utf-8')
def compact(o):
 return json.dumps(o,ensure_ascii=False,separators=(',',':'))+'\n'
def csvfile(rows):
 f=io.StringIO(newline='')
 csv.writer(f,lineterminator='\n').writerows(rows)
 return '\ufeff'+f.getvalue()
def addfile(z,name,data):
 info=zipfile.ZipInfo(name,(2026,12,22,0,0,0))
 info.compress_type=zipfile.ZIP_DEFLATED
 z.writestr(info,data.encode('utf-8'))
def sha(f):
 return hashlib.sha256(f.read_bytes()).hexdigest()
def rating(xs):
 cols=['n','w','a','b','win','mp','ml','mt','md','me','mm','mmax','bp','be','bh','bf','bb','bm','bmax','same','both','stack','hand','crest','grave','new','unknown']
 vals=[len(xs),sum(g['winner']==0 for g in xs),sum(g['first']==0 and g['winner']==0 for g in xs),sum(g['first']==1 and g['winner']==0 for g in xs),sum(g['winner']==1 for g in xs)]
 m,b=[ [g['metrics'][key] for g in xs] for key in ('mid','big') ]
 def numbers(rows,keys):return [sum(row[k]for row in rows)for k in keys.split()]
 vals+=numbers(m,'plays looks takes discounts discountPlays')+[sum(x['sameCardTurns']>0 for x in m),max(x['maxSameCardLooks'] for x in m)]
 vals+=numbers(b,'plays evolves hits faceDamage boardDamage')+[sum(x['sameCardTurns']>0 for x in b),max(x['maxSameCardHits']for x in b)]
 vals+=[sum(any(t['mid']['looks'] and t['big']['hits'] for t in g['metrics']['turns']) for g in xs),sum(any(t['mid']['maxSameCardLooks']>=2 and t['big']['maxSameCardHits']>=2 for t in g['metrics']['turns'])for g in xs)]
 origins=collections.Counter()
 for g in xs:
  for k in ['mid','big']: origins.update(g['sources'][k]['origins'])
 vals+=[sum(origins[k] for k in ['heldHand','heldEX','heldField']),origins['heldHand'],sum(g['sources'][k]['originsByCard'].get('BP20-T05',{}).get('heldEX',0)for g in xs for k in ['mid','big']),origins['grave']+origins['graveAbility'],origins['draw']+origins['reveal'],origins['unknown']]
 assert len(vals)==len(cols)
 return dict(zip(cols,vals))
def row(name,x):
 return '| '+name+' | '+' | '.join(str(x[k])for k in ['n','win','mm','bm','ml','me','bh','bf','bb','same','both'])+' |'
def table():
 return ['| 龙席 | 场 | 龙胜 | 中连局 | 大连局 | 看牌 | 减费出牌 | 命中 | 打脸伤害 | 解场伤害 | 同回合双效果局 | 两者均连局 |','|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|']
def explain():
 return '中连、大连均指同一张中五妹在龙方同一回合实际看牌至少两次，或同一张进化大五妹实际造成至少两次伤害。每局每类最多计一次。看牌按效果次数计，减费出牌只计当回合从这次看牌放进 EX 且确认少付 PP 的牌。双效果要求同回合既有看牌又有命中，两者均连要求同回合两者分别连两次以上。'
def review(round,phase):
 loc=f'{round:02}'
 f=D/'results'/loc
 src=gz(f/(phase+'-sources.json.gz'))
 assert len(src)==100
 notes=[obj(f/'reviews'/f'{phase}-{i:02}.json')for i in range(1,11)]
 gs=[]
 lines=['# 第 '+str(round)+' 轮 · '+('双席' if phase=='agents' else '原生人机'),'']
 stage=obj(f/'agents.json')
 lines+=['守护教采用'+stage['a'].rstrip('。')+'。','']
 if phase=='agents':
  lines+=['本轮配对试验为 '+stage['b'][stage['trial']],'']
 else: lines+=['人机基于本席可见信息决策，龙席策略不参与这 100 场。','']
 base=loc+'/'+phase
 data=io.BytesIO()
 statshead=['局','先手','胜者','总回合','守护教终局血','龙终局血','守护方案','龙方案','中看牌','中实取','中当回合减费出','中单卡最高','大命中','大打脸伤害','大解场伤害','大单卡最高','旧手来源次数','旧场来源次数','旧EX来源次数','墓地来源次数','新抽翻来源次数','双方的洗牌标识']
 csvrows=[statshead]
 with zipfile.ZipFile(data,'w')as z:
  for i in range(1,101):
   raw=gz(f/phase/f'{i:03}.json.gz')
   g=raw['summary'];rep=raw['replay'];count=g['counts']
   assert g['round']==round and g['game']==i and g['phase']==phase and g['first']==(i-1)%2
   assert g['winner']==rep['info']['result']['winner'] and g['turn']==rep['info']['turn']
   assert g['policyA']==stage['policyA'] and g['sa']==stage['sa']
   assert len(raw['trace'])==len(rep['inputs'])==sum(sum(x.values())for x in count)
   if phase=='bot':
    assert rep['options']['controllers'][1]=='medium' and count[1]['bot'] and not count[1]['rule'] and g['policyB'] is None and g['seed']==f'ward-1222-bot-block{(round-1)//20+1}:{(i+1)//2}'
   else:
    assert g['policyB']==stage['policyB'] and g['sb']==stage['active'][(i-1)//10] and rep['options']['controllers'][1]=='medium'
    if 21<=i<=40:assert rep['training']['botSeeds']==gs[i-21]['bots'] and g['first']==gs[i-21]['first']
   g['bots']=rep['training']['botSeeds']
   g['sources']=src[i-1]
   gs.append(g)
   name=f'g{i:03}.json'
   addfile(z,'replays/'+name,compact(rep))
   addfile(z,'logs/'+name,compact({'game':g,'decisions':raw['trace']}))
   m,b=g['metrics']['mid'],g['metrics']['big']
   counts=collections.Counter()
   for k in ('mid','big'):counts.update(g['sources'][k]['origins'])
   csvrows.append([i,['教','龙'][g['first']],{0:'教',1:'龙',None:'和'}[g['winner']],g['turn'],*g['hp'],g['sa'],g['sb'] if phase=='agents' else '人机',m['looks'],m['takes'],m['discountPlays'],m['maxSameCardLooks'],b['hits'],b['faceDamage'],b['boardDamage'],b['maxSameCardHits'],counts['heldHand'],counts['heldField'],counts['heldEX'],counts['grave']+counts['graveAbility'],counts['draw']+counts['reveal'],g['seed']])
  addfile(z,'reviews.json',compact(notes))
  addfile(z,'plan.json',compact(stage))
  addfile(z,'games.csv',csvfile(csvrows))
 with zipfile.ZipFile(data)as ziptest:assert ziptest.testzip()is None and len(ziptest.namelist())==203
 save(base+'.csv',csvfile(csvrows))
 (PUB/(base+'.zip')).write_bytes(data.getvalue())
 lines+=['[100 场原生录像、决策日志、每十局复盘](%s.zip) · [逐局表](%s.csv)'%(phase,phase),'',explain(),'',*table()]
 parts=[gs[:20],gs[20:40],gs[40:]] if phase=='agents' else [gs]
 labels=['旧版配对','新版配对','随后加练'] if phase=='agents' else ['人机']
 lines.extend(row(k,rating(xs)) for k,xs in zip(labels,parts))
 lines+=['','## 每十局复盘','']
 for j,note in enumerate(notes):
  batch=gs[10*j:10*j+10]
  s=rating(batch)
  assert note['stats']['wins']==s['w'] and note['stats']['bigMulti']==s['bm'] and note['stats']['midMulti']==s['mm']
  style='B'+str(note['sb']) if phase=='agents' else '人机'
  lines+=[f"**{10*j+1}–{10*j+10} 局 · {style}**　教 {s['w']} 胜，龙 {s['win']} 胜。中连 {s['mm']} 局，大连 {s['bm']} 局。中五妹看 {s['ml']} 次，减费打出 {s['me']} 张，大五妹对主战者造成 {s['bf']} 点。"+note['aNote']+note['bNote'],'']
  if phase=='agents' and j<9:lines+=['下一批 B'+str(stage['active'][j+1])+'，'+stage['b'][stage['active'][j+1]],'']
 lines+=['## 同一张五妹单回合的最高纪录','']
 picks=[]
 for kind,field,cn in [('mid','maxSameCardLooks','中五妹看牌'),('big','maxSameCardHits','大五妹命中')]:
  peak,g,t=max(((t[kind][field],g,t)for g in gs for t in g['metrics']['turns']),key=lambda x:x[0])
  if not peak:continue
  stem=phase+'-'+kind+'.json'
  save(loc+'/'+stem,compact(gz(f/phase/('%03d.json.gz'%g['game']))['replay']))
  trace=next(v for v in g['sources']['turns']if v['prefix']==t['prefix'])
  effects=[d for d in trace['details']if d['effect']and d['kind']==kind]
  focus=collections.Counter(d['instance']for d in effects).most_common(1)[0][0]
  desc=' → '.join(d['source']+'（'+d['origin']+'）' for d in effects if d['instance']==focus)
  lines+=[f"[第 {g['game']} 局]({stem})，还原前 {t['prefix']} 次输入。龙方第 {t['dragonTurn']} 回合，{cn} {peak} 次，"+desc+'。','']
  picks.append([peak,g['game'],t['dragonTurn'],t['prefix'],desc])
 save(base+'.md','\n'.join(lines))
 save(loc+'/plan.json',compact(stage))
 if phase=='bot':save(loc+'/bot-result.json',compact(obj(f/'summary.json')))
 for h in (stage['policyA'],stage['policyB']):
  path=D/'frozen'/(h+'.mjs')
  assert sha(path)==h
  (PUB/'training'/'frozen').mkdir(parents=True,exist_ok=True)
  shutil.copyfile(path,PUB/'training'/'frozen'/path.name)
 return gs
def main():
 PUB.mkdir(parents=True,exist_ok=True)
 (PUB/'training').mkdir(exist_ok=True)
 files=['manifest.json','ward.json','dragon.json','match.mjs','metrics.mjs','reserve.mjs','attribute.mjs','cycle.mjs','worker.mjs','archive.py','coach.py','saved.mjs']
 for file in files:shutil.copyfile(D/file,PUB/'training'/file)
 for f,h in obj(D/'manifest.json')['hashes'].items():
  assert sha(D/f)==h
 stages=[]
 for r in range(1,101):
  folder=D/'results'/f'{r:02}'
  if not (folder/'agents.json').exists(): break
  stages.append((r,'agents'))
  if not (folder/'summary.json').exists():break
  stages.append((r,'bot'))
 assert stages
 todo=[f'{r:02}/{s}'for r,s in stages if not (D/'results'/f'{r:02}'/(s+'-sources.json.gz')).exists()]
 if todo:subprocess.run(['node',str(D/'attribute.mjs'),*todo],check=True)
 group={'原龙方配对':[],'专项龙方配对':[],'专项后续加练':[],'原生人机':[]}
 rounds=[]; previous=None
 for r,s in stages:
  folder=D/'results'/f'{r:02}'
  cache=folder/(s+'-archive.gz')
  stem=PUB/f'{r:02}'/s
  if cache.exists() and stem.with_suffix('.zip').exists() and stem.with_suffix('.md').exists() and '--rebuild' not in sys.argv:
   gs=gz(cache)
  else:
   gs=review(r,s)
   for v in gs:
    v['metrics']['turns']=[{'mid':{k:t['mid'][k] for k in ('looks','maxSameCardLooks')},'big':{k:t['big'][k] for k in ('hits','maxSameCardHits')}}for t in v['metrics']['turns']if t['mid']['looks']or t['big']['hits']]
    v['sources'].pop('turns')
   cache.write_bytes(gzip.compress(compact(gs).encode()))
  assert len(gs)==100
  if s=='agents':
   group['原龙方配对']+=gs[:20]
   group['专项龙方配对']+=gs[20:40]
   group['专项后续加练']+=gs[40:]
   rounds.append([r,rating(gs),obj(folder/'agents.json'),None])
  else:
   group['原生人机']+=gs
   assert len(rounds)==r
   rounds[-1][3]=obj(folder/'summary.json')
   assert rating(gs)['w']==rounds[-1][3]['bot']['wins']
 n=100*len(stages)
 lines=['# BP21 三蛇守护教对侮蔑龙 · 连续自伤训练','',f'已完成 {n:,} / 20,000 场，{len(stages)*10} 份十局复盘。每轮先双席 100 场，再由守护教对原生人机 100 场。每段先后攻各 50 场。','',
 '[守护教](training/ward.json) · [侮蔑龙 wEE8K4](training/dragon.json) · [训练参数](training/manifest.json) · [各版策略](training/frozen)','',
 '## 龙方专项','',explain(),'',*table()]
 for name,xs in group.items():
  if xs:lines.append(row(name,rating(xs)))
 lines+=['','## 自伤的直接来源','',
 '下表统计直接给中五妹或进化大五妹造成自伤并实际产生看牌或命中的来源次数。同一来源可以贡献多次。「旧」指上个龙方回合结束时已经在该区域。旧 EX 包含常驻纹章。统计可以确认哪些资源留到之后并用上，无法独立证明是否刻意留牌。','',
 '| 龙席 | 旧手牌 | 旧场 | 旧 EX | 旧 EX 中的纹章 | 墓场重打或消灭 | 当轮新抓或翻出 | 新生成 | 对手回合取得 | 未归因 |','|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|']
 for name,xs in group.items():
  if not xs:continue
  origins=collections.Counter()
  for g in xs:
   for k in ('mid','big'):origins.update(g['sources'][k]['origins'])
  s=rating(xs)
  vals=[s['hand'],origins['heldField'],origins['heldEX'],s['crest'],s['grave'],s['new'],origins['generated'],origins['otherTurn'],s['unknown']]
  assert sum(vals)-s['crest']==s['ml']+s['bh']
  lines+=['| '+name+' | '+' | '.join(map(str,vals))+' |']
 lines+=['','## 逐轮战绩与原生回放','',
 '下表双席、人机 都是守护教胜场，括号内为先攻胜场和后攻胜场。点进胜场可看复盘和下载回放。龙方配对列记录龙在各 20 场里的胜场。','',
 '|轮|守护教试验|双席|人机|龙方配对 旧 → 新|人机相对前版新增胜局 / 失去胜局|保留轮次|','|---:|---|---|---|---:|---:|---:|']
 for r,a,stage,h in rounds:
  d=f'{r:02}'
  agents=f"[{a['w']}（{a['a']} / {a['b']}）]({d}/agents.md)"
  v=h['bot'] if h else None
  bot=f"[{v['wins']}（{v['first']} / {v['second']}）]({d}/bot.md)" if h else '进行中'
  pairs=f"{stage['old']['dragonWins']} → {stage['matched']['dragonWins']}"
  delta=(str(len(h['plus']))+' / '+str(len(h['minus']))) if h and r>1 else '—'
  lines+=[f"|{r}|{stage['a']}|{agents}|{bot}|{pairs}|{delta}|{h['keep'] if h else '—'}|"]
 lines+=['','## 复盘与复现口径','',
 '1. SVE NEXT 66433590，按模拟器日版 Standard 10_26_JPN 禁限表与 BP21 上限检查双方牌表。侮蔑龙含一张 BP15-066。所有对局都经过原生输入重放，核对终局和回合数。','2. 两个子 agent 分别编写守护教和龙席策略，程序自动出牌。仅使用本席可见信息。原规则没选定动作时，由原生公平搜索补足。记录中 forced、rule、bot 分别表示引擎强制动作、席位策略和原生搜索。','3. 每轮前 20 场使用旧龙席，21–40 场用当轮专项龙席重打相同洗牌和决策种子，守护教策略相同。41–100 场使用新牌序，按每十局的连锁、命中和胜负调整。后两批按此前专项表现筛选，龙胜计 4 分，两种连锁各按出现局数计 1 分，每张减费打出加 0.15，每点打脸伤害加 0.025，按场均比较。训练成绩受牌序和打法选择影响。','4. 每轮守护教采用一种候选。原生人机使用公平视野，全程不使用专项龙方策略。每 20 轮换一组 50 个洗牌种子，各打两种先后手。每组都检验同样的 20 个守护教方案，轮换龙方专项顺序。每组单独从首轮开始筛选，候选对上次保留打法总胜场至少多 2，先攻最多少 1、后攻最多少 2 才暂留。重复使用的牌序只适合做配对比较。','5. 每轮策略以 plan.json 内的哈希对应 training/frozen 文件。录像包内 replays 为原生输入，logs 附两席动作来源、策略说明、龙方逐回合触发和自伤来源。heldHand、heldField、heldEX 分别为旧手牌、旧场牌和旧 EX，grave 为墓场重打，graveAbility 为墓地消灭自身，draw、reveal、generated 分别为新抓、新翻出、新生成。脚本为本地工作区快照，依赖相邻 ward-training/runtime.cjs 和 SVE NEXT。']
 if n==20000 and (D/'complete.json').exists():
  assert obj(D/'complete.json')['reviews']==2000
 if (D/'prior.zip').exists():
  if not (PUB/'prior.zip').exists():shutil.copyfile(D/'prior.zip',PUB/'prior.zip')
  lines+=['','[切换前另存的 252 场人机与原配置](prior.zip)不计入这 100 轮。前 3 轮双席沿用已完成的 300 场原生录像，策略与牌表不变。']
 if (D/'coach.md').exists():
  lines[3:3]=['[专项实战复盘](coach.md)','']
  shutil.copyfile(D/'coach.md',PUB/'coach.md')
 if (D/'practice.md').exists():
  lines[3:3]=['[六个复练题与单局录像](practice.md)','']
  shutil.copyfile(D/'practice.md',PUB/'practice.md')
  save('examples/31-agents-021.json',compact(gz(D/'results/31/agents/021.json.gz')['replay']))
  shutil.copyfile(D/'devWard/31-agents-021-change.json',PUB/'examples/31-agents-021-change.json')
  for r,phase,i in [(37,'agents',7),(37,'agents',27),(1,'agents',50),(45,'agents',19),(45,'agents',39),(24,'agents',10),(24,'agents',30),(41,'bot',65),(60,'bot',65),(21,'bot',64),(40,'bot',64)]:
   rep=gz(D/'results'/f'{r:02}'/phase/f'{i:03}.json.gz')['replay']
   save(f'examples/{r:02}-{phase}-{i:03}.json',compact(rep))
 if n==20000 and (PUB/'summary.md').is_file():
  lines[3:3]=['','[100 轮总复盘与实战判断](summary.md)','']
  shutil.copyfile(D/'verify_archive.py',PUB/'training'/'verify_archive.py')
  save('examples/74-agents-039.json',compact(gz(D/'results/74/agents/039.json.gz')['replay']))
 save('README.md','\n'.join(lines))
 if '--verify' in sys.argv:
  import re
  for f in PUB.rglob('*.md'):
   for rel in re.findall(r'\]\(([^)]+)\)',f.read_text('utf8')):
    if '://' not in rel: assert (f.parent/rel).exists(),(f,rel)
  for f in PUB.rglob('*.zip'):
   with zipfile.ZipFile(f)as z:assert z.testzip()is None and (len(z.namelist())==203 or f.name=="prior.zip")
 print('Archive ready',n,len(stages)*10,flush=True)
if __name__=='__main__':main()

