"""按同一归档提交核对 A 席策略差异。只读，退出码 0 完整、1 未完、2 数据异常。"""
from collections import Counter, defaultdict, namedtuple
from itertools import combinations
from pathlib import Path
import json
import re
import runpy
import subprocess
import sys

# 复用同目录的只读 Git 快照、历史分段及批次校验，避免两份报告的取数口径分叉。
archive = runpy.run_path(str(Path(__file__).with_name("ten-round-report.py")))
Game = namedtuple("Game", "key winner number log")
Version = namedtuple("Version", "label policy settings context")
RULES = {
    "L3": ("guard",),
    "L4": ("guard", "清雷灭卿"),
    "L5": ("guard", "clearEngine"),
    "M4": ("先补守护", "随后进化希萝"),
    "M5": ("mirrorLowGuard",),
}
INTERVENTIONS = {
    ("L0", "L3"): "guard", ("L3", "L4"): "清雷灭卿", ("L3", "L5"): "clearEngine",
    ("M0", "M4"): "先补守护", ("M0", "M5"): "mirrorLowGuard",
}


def code(version):
    return version.label if version.label.startswith("D-") else version.label.split("-", 1)[0]


def load_project(project, paths, blobs):
    groups = defaultdict(dict)
    missing = Counter()
    planned = dict(archive["expected"](project))
    versions = {}
    for folder, meta in planned.items():
        cycle, stage, offset, start = meta
        kind = "中等" if stage == "medium" else "留出" if offset >= 80 else "候选"
        if folder + "/manifest.json" not in blobs:
            if folder + "/lock.json" in blobs:
                raise ValueError(f"仅有锁定文件 {folder}")
            missing[kind] += 1
            continue
        games, frozen = archive["validate"](folder, meta, paths, blobs)
        if offset >= 80 and versions.setdefault(cycle, frozen) != frozen:
            raise ValueError(f"{folder} 正式验收与留出冻结版本不符")
        lock = json.loads(blobs[folder + "/lock.json"])
        label, policy, decks, settings = frozen
        group = (cycle, kind, offset // 20 if kind == "候选" else 0)
        for g in games:
            context = (decks, lock["engine"], lock["restrictionId"], lock["effort"],
                       lock.get("policyBHash"), g["opponentPreset"])
            version = Version(label, policy, settings, context)
            if group in groups and groups[group][0] != version:
                raise ValueError(f"{folder} 同一组配置变化")
            rows = groups.setdefault(group, (version, {}))[1]
            key = archive["pair_key"](g)
            if key in rows:
                raise ValueError(f"{folder} 组内配对键重复")
            rows[key] = Game(key, g["winner"], g["game"], f"{folder}/logs/player1-{g['id']}.txt")
    return groups, missing


def marked_actions(text):
    """仅统计 A 席策略明确标注的动作，不能将自然发生的同类操作算成规则触发。"""
    turn = pending = None
    hits = []
    for line in text.splitlines():
        if re.fullmatch(r"T\d+", line):
            turn, pending = line, None
            continue
        match = re.match(r"#(\d+) P1〔守护策略〕 (.*)", line)
        if not match or not turn:
            continue
        n, action = match.groups()
        verb, sep, details = action.partition(" · ")
        if not sep:
            continue
        reason = details.rsplit(" · ", 1)[-1]
        if verb in ("选牌或目标", "selectCards") and reason in ("guard", "mirrorLowGuard"):
            hits.append((reason, turn, n))
        elif (verb, reason) in {("起手", "opening"), ("出牌", "oneDrop"),
                                ("出牌", "albertPlay"), ("发动能力", "albert"),
                                ("选牌或目标", "albertTarget"), ("出牌", "crestOrder"),
                                ("发动能力", "crestOrderResume")}:
            hits.append((reason, turn, n))
        elif verb in ("宣告攻击", "攻击", "attack") and reason in ("clearAlbert", "clearEngine"):
            hits.append(("清雷灭卿" if reason == "clearAlbert" else reason, turn, n))
        elif verb == "出牌" and re.fullmatch(r"先补 \S+，希萝群伤升到 \d+ 可多清随从", reason):
            pending = reason.split("升到 ")[1].split()[0]
            hits.append(("先补守护", turn, n))
        elif (verb in ("进化", "超进化") and pending and
              reason == f"补守护后按原支付进化希萝，群伤为 {pending}"):
            hits.append(("随后进化希萝", turn, n))
            pending = None
    return hits


def read_hits(head, groups):
    logs = [g.log for _, rows in groups.values() for g in rows.values()]
    hits = {}
    for i in range(0, len(logs), 100):
        names = logs[i:i+100]
        query = "".join(f"{head}:{archive['ROOT']}/{s}\n" for s in names)
        data = archive["git"]("cat-file", "--batch", payload=query.encode())
        pos = 0
        for name in names:
            end = data.index(b"\n", pos)
            _, kind, size = data[pos:end].split()
            if kind != b"blob":
                raise ValueError(f"缺少日志 {name}")
            pos = end+1
            actions = marked_actions(data[pos:pos+int(size)].decode("utf-8-sig"))
            if actions:
                hits[name] = actions
            pos += int(size)+1
    return hits


def score(rows):
    c = Counter(g.winner for g in rows.values())
    return f"{c[0]}-{c[1]}-{c[None]}"


def compare(a, b, left, right, hits):
    if a.context != b.context:
        return f"{a.label} → {b.label} 的牌表、引擎、对手或强度不同，跳过。"
    common = sorted(left.keys() & right.keys(), key=lambda k: left[k].number)
    if not common:
        return f"{a.label} → {b.label} 暂无相同种子与座次。"
    counts = Counter((left[k].winner, right[k].winner) for k in common)
    gain, loss = counts[1, 0], counts[0, 1]
    draws = sum(v for k, v in counts.items() if None in k)
    delta = sum((right[k].winner == 0) - (left[k].winner == 0) for k in common)
    detail = (f"{a.label} → {b.label}，{len(common)} 对，共胜 {counts[0, 0]}，共负 {counts[1, 1]}，"
              f"负转胜 {gain}，胜转负 {loss}，含和 {draws}，净胜场变化 {delta:+d}")
    flips = []
    for k in common:
        one, two = left[k], right[k]
        if one.winner != two.winner:
            outcome = {0: "胜", 1: "负", None: "和"}
            flips.append(f"{one.number}{outcome[one.winner]}→{two.number}{outcome[two.winner]}")
    if flips:
        detail += "，局号 " + "、".join(flips)
    # 对指定单项修改单列实际介入过的样本，避免将未触发的对局算为规则收益。
    rule = INTERVENTIONS.get((code(a), code(b)))
    if rule:
        # L4、L5 同时继承 L3 的 guard，不能把普通横置守护计为新攻击规则介入。
        changed = Counter((left[k].winner, right[k].winner) for k in common
                          if any(name == rule for name, _, _ in hits.get(right[k].log, ())))
        detail += f"。其中 {rule} 介入 {sum(changed.values())} 对，负转胜 {changed[1,0]}，胜转负 {changed[0,1]}"
    return detail + "。"


def pooled(project, groups, hits):
    print("\n### 跨轮同版配对汇总")
    if project == "dragon":
        labels = {code(version) for version, _ in groups.values()}
        pairs = [("D0", label) for label in sorted(labels - {"D0"})]
    elif project == "levin":
        pairs = [("L0", "L3"), ("L2", "L3"), ("L3", "L4"), ("L3", "L5")]
    else:
        pairs = [("M0", "M1"), ("M0", "M2"), ("M0", "M3"), ("M0", "M4"), ("M0", "M5")]
    pools = defaultdict(lambda: ({}, {}, []))
    for i in range(1, 11):
        parts = {code(v): (v, rows) for (cycle, kind, _), (v, rows) in groups.items()
                 if cycle == i and kind == "候选"}
        for base, test in pairs:
            if base not in parts or test not in parts:
                continue
            (a, one), (b, two) = parts[base], parts[test]
            if len(one) != 20 or len(two) != 20 or one.keys() != two.keys() or a.context != b.context:
                continue
            left, right, rounds = pools[a, b]
            if one.keys() & left.keys():
                raise ValueError(f"第 {i} 轮配对种子与先前同版训练重复，不能累加")
            left.update(one)
            right.update(two)
            rounds.append(str(i))
    print("仅合并双方均满 20 局、配对键完全相同且跨轮不重复的候选组。")
    for (a, b), (left, right, rounds) in pools.items():
        print(f"- 第 {'、'.join(rounds)} 轮，" + compare(a, b, left, right, hits))


def medium(groups, hits):
    print("\n### 正式中等验收按冻结版本去重")
    by_version = defaultdict(list)
    all_keys = set()
    total = 0
    for (cycle, kind, _), (version, rows) in groups.items():
        if kind != "中等":
            continue
        ids = archive["ranges"]([row.number for row in rows.values() if row.number % 10 == 1])
        print(f"- 第 {cycle} 轮 {version.label}，局号 {ids}，{len(rows)}/100 局，{score(rows)}，"
              f"相对之前各轮新增 {len(rows.keys()-all_keys)} 个键，复用 {len(rows.keys() & all_keys)} 个。")
        total += len(rows)
        by_version[version].append(rows)
        all_keys.update(rows)
    unique = {}
    for version, rounds in by_version.items():
        same = defaultdict(list)
        for rows in rounds:
            for key, g in rows.items():
                same[key].append(g)
        # 同一版本同键若复测结果不一致，不任意采用某一轮，也不把重复运行当成多对。
        unique[version] = {k: v[0] for k, v in same.items() if len({g.winner for g in v}) == 1}
        n = sum(map(len, rounds))
        print(f"- {version.label}（{version.policy[:8]}）运行 {n} 局，同版本重复 {n-len(same)} 局，"
              f"剔除胜负不一致的 {len(same)-len(unique[version])} 个键，"
              f"可比较 {len(unique[version])} 局，{score(unique[version])}。")
    print(f"正式中等运行 {total}/1000 局，共有 {len({k[0] for k in all_keys})} 个洗牌种子、"
          f"{len(all_keys)} 个不同配对键，跨轮复用 {total-len(all_keys)} 局。")
    if len(unique) < 2:
        print("尚无第二个冻结版本，不能比较策略变化。")
    for a, b in combinations(unique, 2):
        print("- " + compare(a, b, unique[a], unique[b], hits))


def triggers(groups, hits):
    print("\n### A 席日志中明确标记的规则动作")
    print("按阶段和冻结版本分别计数。触发局按局号去重，同局可执行多次动作。"
          "无标记只说明日志没有记录这些规则，不能据此判断估分是否改变了选择。")
    print("| 阶段 | 版本 | 标记 | 触发局 / 总局 | 动作数 | 涉及回合 | 触发配对键 / 总键 |")
    print("|---|---|---|---:|---:|---:|---:|")
    details = []
    for kind in ("候选", "留出", "中等"):
        samples = defaultdict(list)
        for (_, stage, _), (v, rows) in groups.items():
            if stage == kind:
                samples[v].extend(rows.values())
        for version, games in sorted(samples.items(), key=lambda item: item[0].label):
            label = f"{version.label}（{version.policy[:8]}）"
            events = [(g, rule, turn, n) for g in games for rule, turn, n in hits.get(g.log, ())]
            rules = list(dict.fromkeys([*RULES.get(code(version), ()), *(entry[1] for entry in events)]))
            total_keys = len({g.key for g in games})
            for rule in [None, *rules]:
                subset = [(g, turn, n) for g, tag, turn, n in events if rule is None or rule == tag]
                matched = {g.number: g for g, _, _ in subset}
                turns = {(g.number, turn) for g, turn, _ in subset}
                keys = {g.key for g in matched.values()}
                print(f"| {kind} | {label} | {rule or '全部标记'} | {len(matched)}/{len(games)} | "
                      f"{len(subset)} | {len(turns)} | {len(keys)}/{total_keys} |")
                if rule and subset:
                    where = "、".join(f"g{g.number:04} {turn} #{n}" for g, turn, n in subset)
                    details.append(f"- {kind} · {label} · {rule}，{where}。")
    if details:
        print("\n触发位置按局号、回合和输入编号列出。")
        print("\n".join(details))


def report(head, paths, blobs, project):
    groups, missing = load_project(project, paths, blobs)
    hits = read_hits(head, groups)
    print(f"\n## {archive['PROJECTS'][project]}")
    total = sum(len(rows) for _, rows in groups.values())
    print(f"正式批次 {total//10}/200 批，共 {total}/2000 局。尚缺批次 " +
          "、".join(f"{k} {missing[k]}" for k in ("候选", "留出", "中等")) + "。")
    print("\n### 同轮前 80 局")
    for cycle in range(1, 11):
        parts = [groups[cycle, "候选", i] for i in range(4) if (cycle, "候选", i) in groups]
        if not parts:
            continue
        n = sum(len(rows) for _, rows in parts)
        scores = "，".join(f"{v.label} {score(rows)}" for v, rows in parts)
        print(f"\n第 {cycle} 轮（{n}/80{'，未齐' if n < 80 else ''}）{scores}。")
        for (a, left), (b, right) in combinations(parts, 2):
            print("- " + compare(a, b, left, right, hits))
    pooled(project, groups, hits)
    medium(groups, hits)
    triggers(groups, hits)
    archive["history"](project, paths, blobs)
    return int(bool(missing))


def main():
    head, paths, blobs = archive["snapshot"]()
    print(f"# BP21 自动训练配对复盘 · HEAD {head[:12]}")
    print("每轮 100 局双席加 100 局正式中等，从首轮起第 101–200 局只计中等。"
          "旧困难单列为历史加测，同号不能替代中等。实席排除。")
    print("战绩均为 A 席胜-负-和。历史加测依次列出总计 / 先攻 / 后攻。")
    print("配对键由洗牌种子、先后攻和双方 Bot 种子构成。每个候选计划 20 局，"
          "只比较相同键的交集。留出仅查规则动作。中等按实际种子统计，同版本同键比较时只计一次，"
          "不同键也不保证统计独立。")
    print("规则动作按本席日志标记计数，合击可能连续记录两次攻击。未触发不能说明规则有效。")
    return max(report(head, paths, blobs, p) for p in archive["PROJECTS"])


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        sys.exit(main())
    except (KeyError, TypeError, IndexError, ValueError, OSError, subprocess.CalledProcessError) as exc:
        print(f"归档读取或校验失败。{exc}", file=sys.stderr)
        sys.exit(2)
