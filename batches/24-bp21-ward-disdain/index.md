# BP21 守护教对侮蔑龙十轮训练

守护教 `1GX79A` 对侮蔑龙 `wEE8K4`。双方均为 40 张主牌、10 张进化牌。使用 SVE NEXT `66433590`，日版 Standard 表 `10_26_JPN`，主补充包截至 BP21。[守护教原表](decks/ward.json) · [侮蔑龙原表](decks/disdain.json) · [SVE Helper 原始字段](decks/disdain-source.json)

对手表来自 SVE Helper Win 的 BP21 龙族目录，原名「11111」，发布于 2026 年 10 月 11 日，查询代码为 `wEE8K4`。该版保留一张使徒、完整的侮蔑继承者和团结者，以及三代嘉鲁蜜儿的主轴。牌表沿用较早卡包的卡，烈绝崇拜者 `BP15-066` 投入一张。[SVE Helper Win 牌表列表](https://www.svehelperwin.com/#/deck-list) · [日版限牌公告](https://shadowverse-evolve.com/news/post-554)

十轮已完成，共 1,000 局自动双席对练与 1,000 局中等验收。守护教在中等验收 **602 胜 398 负**，先攻 293/500、后攻 309/500。

每轮先打 100 局自动双席对练，再冻结当轮选出的守护教打法，对 `medium-next-macro`、强度 1 打 100 局。每段先后攻各 50。双席前 80 局为四个版本各 20 局，使用相同的洗牌、座次与双方随机种子。胜出版本另打 20 局留出。每轮的中等验收使用新种子。B 席对练以本方可见信息选择明确的龙方动作，其余由公平搜索补足。

重点检查觉醒前抢血、龙方公开自伤引擎、扫场血线、守护横置与补场。统计分开列出换策略的同轮对照，以及固定牌表的中等验收表现。每十局封存原生录像、分席日志和锁定配置。[对局 Skill](../../skills/sve-bp21-ward-vs-disdain/SKILL.md) · [侮蔑龙对局指南](matchup.md) · [训练成绩](results.md) · [十局批次索引](dragon/index.md) · [候选配置](training/proposals-dragon.json)

在本仓库可直接运行 `python -X utf8 -B batches/24-bp21-ward-disdain/training/ten-round-report.py` 查看归档成绩，或运行同目录的 `policy-effects.py` 查看同种对照。运行器、归档器和策略脚本是工作区快照，启动新训练仍需工作区内的模拟器与批处理依赖。

三张美里对照三张蛇神女祭司，补做了 200 局同种配对验收。[构筑微调记录](deck-tests/one-cost-13/index.md)
