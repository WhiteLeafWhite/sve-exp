# BP21 守护教一费 1/3 的配对训练

**最终采用的守护教牌表**为三张蛇神女祭司（1 费 1/3 守护）替换三张美里。其余 37 张主牌与 10 张进化牌沿用原表。[最终导入牌表](decks/snake.json)

守护教 `1GX79A` 比较三张美里 `CP04-101` 和同位置的三张蛇神女祭司 `BP01-146`。其余主牌、进化牌与牌表顺序固定。永火梦魇（骰子）、永火梦魇（非骰子）和雷维翁皇各十轮，两种永火完成后再打人偶妖精和学院法各一轮。[美里版](decks/misato.json) · [蛇祭司版](decks/snake.json)

| 对手 | 锁定来源 | 轮数 |
|---|---|---:|
| 永火梦魇（骰子） | SVE Helper Win 的 BP21 原表 `gSPffZ`「21永火骰」 | 10 |
| 永火梦魇（非骰子） | SVE Helper Win 的 `XzxYfL`「19永火梦」，发布于 BP21 期间，网站归为 BP19 | 10 |
| 雷维翁皇 | 沿用 `1Q4Z00` | 10 |
| 人偶妖精 | Bushiroad Decklog `2Y5CXW` 原表 | 1 |
| 学院法 | SVE Helper Win 的 BP21 原表 `lsCddZ`「学院法（无超越）」 | 1 |

每轮 100 局自动双席对练和 100 局原生中等验收。每段两版各打 50 局，同一组 25 个洗牌种子分别先后攻各打一局。不同对手、轮次和阶段用不同种子。固定 BP21 卡池、SVE NEXT `66433590`、日版 `10_26_JPN`、守护教搜索与权重。美里与蛇祭司均纳入低费墓场估值。对练辅助规则及公平搜索只使用本席可见信息。验收对手为原生 `medium-next-macro`、强度 1。[四套新增来源及原表](decks) · [SVE Helper Win](https://www.svehelperwin.com/#/deck-list) · [人偶妖精官方牌表](https://decklog.bushiroad.com/view/2Y5CXW)

使用原生录像，统计对手能力对守护教随从的单次命中。同次群伤按命中随从数计。战斗、减防和直接破坏有各自的留场结果。保留从开局到守护教自己第三、第四回合结束的窗口以及全局统计，核对首只 1 PP 随从是否活到三费、第三只守护是否到位，以及同种子的胜负变化。

[完整胜负与伤害统计](results.md) · [骰子永火录像](inferno) · [非骰子永火录像](handless) · [雷维翁录像](levin) · [人偶妖精录像](puppet) · [学院法录像](academy) · [上一组侮蔑龙换卡](../24-bp21-ward-disdain/deck-tests/one-cost-13/index.md)

运行器及席位策略快照见 `training/`。从 GitHub 归档查历史胜负用 `report.mjs --counts-only`。原生伤害审计另需对应版本的工作区 `runtime.cjs`，以 `--runtime` 指定。

[一费守护对照录像节点](review.md)
