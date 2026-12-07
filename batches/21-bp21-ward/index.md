# BP21 守护教双线训练

SVE NEXT 0.4.4，提交 664335902db628e5ca017f9895ae81755c047667。主补充包截至 BP21，日版 Standard 使用 10_26_JPN。

## 牌表确认

[守护教 1GX79A](decks/ward.json) 对 [雷维翁 1Q4Z00](decks/token.json)。公平席只用本方可见信息。困难席读取隐藏信息。

| 验证 | 守护教胜负 | 先攻 | 后攻 |
|---|---:|---:|---:|
| 旧困难 hard-next，完整强度 | 27–3 | 13/15 | 14/15 |
| 新版桌面困难 hard-next-macro-in，完整强度 | 12–18 | 6/15 | 6/15 |
| 双席直接输入加公平搜索补足 | 2–0 | 1/1 | 1/1 |
| 加估分并扩大搜索后对新版桌面 Hard，同种子前 20 局 | 10–10 | 4/10 | 6/10 |

旧困难与新版困难的种子不同。两局双席样本主要验证可见信息与操作流程。新版桌面困难的结果不足以确认原表优势。加入估分并扩大搜索后打平，同一组种子的原始成绩为 8–12。两项改动一起测试，胜场变化不能归结为单一参数。1GX79A 作为两线可修订的训练起点，不把新困难验证写成通过。

[估分复测 1–10](confirmation/desktop-hard-eval/0001-0010/index.md) · [11–20](confirmation/desktop-hard-eval/0011-0020/index.md)

[桌面 Hard 1–10](confirmation/desktop-hard/0001-0010/index.md) · [11–20](confirmation/desktop-hard/0011-0020/index.md) · [21–30](confirmation/desktop-hard/0021-0030/index.md) · [双席先攻录像](confirmation/direct-agents/replays/g0001.json) · [双席后攻录像](confirmation/direct-agents/replays/g0002.json)

使用同样 20 个配对座位与洗牌、对手和 Bot 种子，公平预设改执雷维翁原表时为 0–20，守护教原表为 8–12。这个对照衡量面对会读取隐藏信息的新版 Hard 时，换牌表能否改善表现。

[雷维翁同表对照 1–10](confirmation/desktop-hard-calibration/0001-0010/index.md) · [11–20](confirmation/desktop-hard-calibration/0011-0020/index.md)

另打一局直接操作对桌面 Hard，守护教胜。A 席直接提交 9 项决策，其余由公平估分补足。T9 用希萝复活贝尔迪俪亚打 2 解弓手，再付 1 PP 进化扫掉剩 1 血的高文，实测清场。单局不计入批量胜率。

[直接对 Hard 录像](confirmation/direct-hard/replays/g0001.json)

## 训练进度

[对雷维翁批次](levin/index.md) · [内战批次](mirror/index.md)

守护教的陪练与复评入口附可导入牌表、估分模块和命令行复评。 [守护教 skill](../../skills/sve-bp21-ward-vs-levin/SKILL.md)

## 训练口径

雷维翁与内战各十轮。每轮先打 100 局双席对练，再以当轮胜出的冻结 A 策略打 100 局桌面中等人机验收（`medium-next-macro`，强度 1）。每线共 1000 局对练和 1000 局正式验收。双方只使用本席可见信息。

每轮后 100 个局号为中等验收，复用已封存的同档对局。雷维翁首轮沿用第 101–110 局的中等种子组补齐其余 90 局。内战首轮按既有中等种子组补齐第 101–130 局。此前的困难验收保留为历史加测。

每十局封存锁定配置、分席日志、原生录像、复盘切入点与复练计划。A 可修订牌表及估分。内战双方随 A 的当局构筑保持同表。双席对练的 B 使用自己的可见信息规则，未覆盖的动作交给公平搜索。验收阶段的对手使用原生预设。每局记录先后攻、种子及行动来源。两条线分别固定后续 Medium 验收种子，先后攻各半。

[初始估分脚本](training/ward-evaluator.mjs) · [当前候选参数](training/proposals.json) · [训练运行器](training/train.mjs) · [验收配置](training/validation-plan.json)

## 后续实席训练

[B 席直接操作的 100 局练习与 10 局中等验收](../22-bp21-ward-live/index.md)采用独立编号。这个目录保留之前的自动策略对局和验收。

## 恢复自动对练

恢复两线各十轮的自动策略对练与 Medium 验收。接续原批次，先前的 Hard 和实席档案保留各自口径。每批继续归档 10 局，已冻结且互不依赖的对局使用共享进程池并行。对两组已跑局的同种子复测核对，录像输入和胜负逐项一致。

[十轮统计工具](training/ten-round-report.py) · [同种子打法对照](training/policy-effects.py)

## 后续候选

对雷维翁从第 6 轮测试 L5。在双方 0 PP 且无其他行动时，守护可以一击清掉对方唯一的指定雷维翁随从并存活，才接管原本结束主阶段的决定。第 802、806、819 局重放确认可清掉目标并留下守护。第 815 局的两个节点仍选择结束。 [L5 脚本](training/ward-clear-engine.mjs) · [第 819 局录像](levin/cycle-05/agents/0811-0820/replays/g0819.json)

内战从第 4 轮测试 M5。己方血量为 14 或更低时，在原计划上追加能减少公开场攻风险的守护。第 149、153 局重放阻断原攻击路线，第 133 局重放承伤相同。这些局部复测用于核对动作，配对胜负在后续批次统计。 [M5 脚本](training/ward-mirror-low-guard.mjs) · [第 153 局录像](mirror/cycle-01/medium/0151-0160/replays/g0153.json)
