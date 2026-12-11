# 训练与复盘脚本

归档中的每批 `lock.json` 记录当批的两个牌表、版本、阶段、种子和实际估分设置。`policies/` 按内容哈希保存两席脚本。中等验收的对方由模拟器直接运行，锁里没有 B 席脚本。`manifest.json` 核对录影哈希及逐局结算。

查看成绩只需 Node.js。在本批目录运行以下命令。

```sh
node training/report-five.mjs .
node training/report-five.mjs . --require-complete --verify-replays
```

两个永火共用 `inferno-b.mjs`，其余对练规则见相应的 B 席脚本。`ward-five-a.mjs` 含守护估分、特殊留牌、首回合出牌及横置保护，`proposals.json` 保存每轮比较的参数。以每批的锁为准读取实际采用值，保留选择前的对照与另种子的留出。

在原训练工作区续跑需要使用原 `analysis/practice/bp21/ward-training/` 布局、已构建的 `runtime.cjs` 和同一份模拟器源码。`run-five.mjs`、`ward-five-a.mjs`、`mirror-b.mjs`、`proposals.json` 放在 `ward-five/`。其余三份 B 席脚本和 `seal.py` 放在 `ward-study/`，五份锁定牌表分别保存为 `ward-study/decks/{snake,inferno,handless,puppet,academy}.json`。共享的 `run.mjs`、`archive.py`、`live-seat.mjs` 和 `runtime.ts` 在训练根目录。运行器从现有归档及冻结配置续接，保留两种席位各自的策略哈希。[五份牌表](../../../skills/sve-bp21-ward-five/assets/decks)

可在 `ward-five/worker-limits.json` 设置各项目下一批的并发上限，例如 `{"mirror":8}`。并发设置只在新一批开始时读取。每局的随机种子、席位、牌表及选用设置继续从原锁定文件读取。

回放任一 `replays/gNNNN.json` 时，在 SVE NEXT 打开已保存的原生录像。复盘要判断第 N 次输入时，把还原位置停在前 N−1 次已执行输入，再用守护教席位接手重算。
