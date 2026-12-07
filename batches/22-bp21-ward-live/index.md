# BP21 守护教实席训练

沿用 SVE NEXT 0.4.4 与日版 Standard BP21 卡池。每个项目每轮 100 局练习，随后以当轮冻结策略对桌面 Medium 验收 10 局。每段先后攻各半。

A 子 agent 在轮首复盘并确定牌表、策略和参数。轮中使用冻结版本。练习阶段对雷维翁的 B 席为 dragon，守护教内战的 B 席为 meta。B 席通过仅展示本席合法视图的操作入口直接提交每个非强制选择，裁判负责强制动作。缺少 B 输入时停在该选择处，验收阶段由原生 Medium 担任对手。

每十局核对行动来源、记录先后攻与结果、归档两席日志和原生录像。等待 B 选择的局面与洗牌信息留在本机，完成后再归档。先前自动策略对局保留在原记录中，实席训练从第 1 局独立编号。

[旧训练记录](../21-bp21-ward/index.md) · [雷维翁首轮 A 席策略](levin/cycle-01/proposal.json) · [内战首轮 A 席策略](mirror/cycle-01/proposal.json)

## 实席停档

实席流程在各线首局完成后停档，未完成局不计入成绩。用户随后恢复[自动策略训练](../21-bp21-ward/index.md)。

[雷维翁首局录像](levin/cycle-01/first-game/replay.json)与[行动核对](levin/cycle-01/first-game/audit.json) · [内战首局录像](mirror/cycle-01/first-game/replay.json)与[行动核对](mirror/cycle-01/first-game/audit.json)
