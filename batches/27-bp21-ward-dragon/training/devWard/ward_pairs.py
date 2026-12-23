"""Rebuild paired Ward comparisons for finished bot blocks. Run with python -X utf8 -B ward_pairs.py 60|80|100 [--fresh]."""
from pathlib import Path
import argparse,collections,csv,json,statistics,subprocess,sys
from pairs import run,get,here as base

parser=argparse.ArgumentParser(description='Compare archived bot replays without running new games.')
parser.add_argument('end',type=int,choices=range(20,101,20))
parser.add_argument('--fresh',action='store_true',help='Rebuild even immutable completed-block caches.')
args=parser.parse_args()
blocks=range(1,args.end+1,20)
# Verify the 20 rounds in a block used the same seed, seat and opposing bot seeds per game.
for first in blocks:
 ref=None
 for r in range(first,first+20):
  arc=get(r,'bot-archive')
  config=[(x['seed'],x['first'],tuple(x['bots'])) for x in arc]
  if len(arc)!=100 or len(set(config))!=100 or any(x['game']!=j for j,x in enumerate(arc,1)):
   raise ValueError(f'Unexpected game ids or duplicate seed/seats in round {r}')
  if ref is not None and config!=ref:raise ValueError(f'Seed matrix mismatch in round {r}')
  ref=config
 if args.fresh or not (base/f'evidence-{first}.json').is_file():
  run(first)
  subprocess.run(['node',str(base/'evidence.mjs'),str(first)],check=True)
lst=[x for first in blocks for x in json.loads((base/f'evidence-{first}.json').read_text(encoding='utf8'))]
def sample():
 for d in lst:
  a=d['aData'];b=d['bData']; p=a['before']
  if d['turn']!=p['turn'] or not p['big'] or not p['big']['evolved'] or p['big']['muted']: continue
  if a.get('terminal',True) or b.get('terminal',True) or not a.get('next') or not b.get('next'):continue
  if a['out']['big'] and b['out']['big'] is None:a,b=b,a
  if not (a['out']['big'] is None and b['out']['big'] is not None):continue
  ra,rb=(d['a'],d['b']) if a is d['aData'] else (d['b'],d['a'])
  nb=len(b['out']['wards']);na=len(a['out']['wards'])
  add=len(set(b['out']['wards'])-set(p['wards']))
  ha=a['out']['horizontal'];hb=b['out']['horizontal']
  yield dict(d=d,p=p,a=a,b=b,ra=ra,rb=rb,na=na,nb=nb,ha=ha,hb=hb,add=add,det=(d['first'],d['n'],d['idx'],d['target']))
s=list(sample())
def uniq(q,key='seat'):
 rows={}
 for x in sorted(q,key=lambda x:(x['d']['turn'],x['d']['idx'],x['ra'],x['rb'])):
  k=x['det']
  if key=='seat':k=k[:2]
  if key=='seed':k=x['d']['seed']
  if key=='all':k=(k,x['ra'],x['rb'])
  if k not in rows:rows[k]=x
 return list(rows.values())
def brief(xs):
 a=[x['a']for x in xs];b=[x['b']for x in xs]
 def out(li):
  return (sum(x['win']for x in li),sum(x['nextEnd']and not x['win']for x in li),sum(max(0,x['next']['hp']) for x in li))
 return len(xs),out(a),out(b),sum(x['win']>y['win']for x,y in zip(a,b)),sum(x['win']<y['win']for x,y in zip(a,b))
strict=[x for x in s if x['nb']>=2 and x['add']>=1]

def hp(x,phase='next'):return max(0,x[phase]['hp'])
def median(xs):return statistics.median(xs) if xs else None
def stats(xs):
 n,a,b,ab,ba=brief(xs)
 delta=[hp(x['a'])-hp(x['b']) for x in xs]
 dmg=[(hp(x['b'],'out')-hp(x['b']))-(hp(x['a'],'out')-hp(x['a'])) for x in xs]
 return dict(n=n,clearWins=a[0],leaveWins=b[0],clearOnlyWins=ab,leaveOnlyWins=ba,
  clearDiedNext=a[1],leaveDiedNext=b[1],clearHpSum=a[2],leaveHpSum=b[2],
  clearBetterHp=sum(t>0 for t in delta),equalHp=delta.count(0),leaveBetterHp=sum(t<0 for t in delta),
  medianPairedHp=median(delta),medianPairedDamageSaved=median(dmg))
def compare(x):
 d,p,a,b=x['d'],x['p'],x['a'],x['b']
 flags=membership[id(x)]
 row={'分组':str(d['first'])+'-'+str(d['first']+19),'局号':f"{d['n']:03}",'守护教先后手':'先' if not d['firstPlayer'] else '后','牌序种子':d['seed'],
  '回合':d['turn'],'分歧输入':d['idx']+1,'大五妹实体':d['target'],'原防御':p['big']['defense'],'横置':int(p['big']['engaged']),
  '教方PP':p['pp'],'教方生命':p['hp'],'龙方生命':p['opp'],'龙方手牌张数':p['oppHand'],'龙方公开EX':'|'.join(p['revealed']),
  '原场守护':len(p['wards']),'解场轮次':x['ra'],'留场轮次':x['rb'],'留场新增守护':x['add'],'留场大五妹剩余防御':b['out']['big']['defense']}
 for label,branch in [('解场',a),('留场',b)]:
  row.update({label+'首步':branch['first'],label+'回合末守护':len(branch['out']['wards']),label+'回合末横置守护':branch['out']['horizontal'],
   label+'交回合血量':hp(branch,'out'),label+'龙回合结束血量':hp(branch),label+'被立即击败':int(branch['nextEnd'] and not branch['win']),
   label+'教胜':branch['win'],label+'终局回合':branch['endTurn']})
 row.update({'解场后血量优势':hp(a)-hp(b),'入选组别':'|'.join(flags)})
 return row
main=uniq(strict)
subsets={
 '主样本':main,
 '留场线盾更多':uniq([x for x in strict if x['nb']>x['na']]),
 '留场线大五妹防御不变且至少双横盾':uniq([x for x in strict if x['hb']>=2 and x['p']['big']['defense']==x['b']['out']['big']['defense']]),
 '双方路线盾数相同':uniq([x for x in strict if x['nb']==x['na']]),
 '双方路线盾数和交回合血量相同':uniq([x for x in strict if x['nb']==x['na'] and hp(x['a'],'out')==hp(x['b'],'out')]),
 '留场线至少三盾':uniq([x for x in strict if x['nb']>=3]),
 '分歧时大五妹直立':uniq([x for x in strict if not x['p']['big']['engaged']]),
 '分歧时大五妹横置':uniq([x for x in strict if x['p']['big']['engaged']]),
 '每个分歧取一对，牌序可重复':uniq(strict,'node'),
 '全候选对，牌序可重复':uniq(strict,'all'),
}
for first in blocks:subsets[f'主样本第{first}至{first+19}轮']=[x for x in main if x['d']['first']==first]
membership=collections.defaultdict(list)
for name,subset in subsets.items():
 for x in subset:membership[id(x)].append(name)
report={name:stats(xs) for name,xs in subsets.items()}
stem=f'ward-pairs-{args.end:03}'
for suffix,rows in [('',main),('-all',uniq(strict,'all'))]:
 rows=sorted(rows,key=lambda x:(x['d']['first'],x['d']['n'],x['d']['idx'],x['ra'],x['rb']))
 with (base/(stem+suffix+'.csv')).open('w',newline='',encoding='utf-8-sig') as f:
  if rows:
   writer=csv.DictWriter(f,fieldnames=compare(rows[0]).keys())
   writer.writeheader()
   for x in rows:writer.writerow(compare(x))
(base/(stem+'.json')).write_text(json.dumps(dict(rounds=args.end,seedSeatPairs=len(blocks)*100,screenedPairs=len(lst),stats=report),ensure_ascii=False,indent=2),encoding='utf8')
lines=[f'# 守护教遇到已进化的侮蔑绝杰·嘉鲁蜜儿，前 {args.end} 轮人机存档',
 '',f'每格依次列出解掉大五妹、留大五妹铺守护两条路线。血量优势按同组相减后取中位数。','',
 '| 样本 | 对数 | 教方最终胜局 | 教方在下一龙回合败北 | 解场后血量更高 / 相同 / 更低 | 解场后血量优势 | 少损失生命 |',
 '|---|---:|---:|---:|---:|---:|---:|']
for name,t in report.items():
 lines.append(f"| {name} | {t['n']} | {t['clearWins']} / {t['leaveWins']} | {t['clearDiedNext']} / {t['leaveDiedNext']} | {t['clearBetterHp']} / {t['equalHp']} / {t['leaveBetterHp']} | {t['medianPairedHp']} | {t['medianPairedDamageSaved']} |")
lines.extend(['','## 筛选口径','',
 f'1. {len(blocks)} 个完整的 20 轮组共 {len(blocks)*100} 个牌序与先后手组合。选择上一龙回合打出过效果伤害的同一张进化大五妹。只筛至少一条路线有对其选取或攻击输入的候选，故可能漏掉两边都无选取的自动解场。核对双方牌表、先后手、随机种子、分歧前所有输入和当前局面，使用已有录像，不新增训练局。',
 '2. 要求大五妹在分歧处存活且有效。排除教方本回合就结束的局。一路在交回合前清掉她，另一路留她在场，至少新增一个守护且交回合时有两个或更多守护。守护总数包含直立单位，另列横置数。留场不排除造成过非致死伤害。解场包含铺盾后完成解场。',
 '3. 同一回合输入完全一致的打法保留较早轮次。每个牌序和先后手组合按最早回合、最早分歧输入、解场轮次、留场轮次取一对，不依据结局选局。各条件组先筛条件再去重，所以可与主样本重叠，也可能取另一个分歧。最后的分轮统计直接切分主样本。',
 '4. 对方下一回合结束时比较教方血量，败北负值按零。少损失生命还扣掉交回合前各自的回血差。后续策略、翻牌和场面可能不同，存档配对只描述关联，不能外推单卡选择的净胜率收益。','',
 '## 逐组索引','',
 f'主样本见 [{stem}.csv]({stem}.csv)，全部合格路线见 [{stem}-all.csv]({stem}-all.csv)。输入编号从 1 开始。','',
 f'运行 `python -X utf8 -B ward_pairs.py {args.end}` 可复算。使用 `--fresh` 强制重新提取存档。'])
(base/(stem+'.md')).write_text('\n'.join(lines)+'\n',encoding='utf8')
print(stem,report['主样本'])

