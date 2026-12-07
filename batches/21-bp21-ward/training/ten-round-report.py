"""只读汇总自动训练归档。退出码 0 齐全，1 尚有缺批，2 数据或读取异常。"""
from collections import Counter, defaultdict
from hashlib import sha256
from itertools import groupby
import json
from pathlib import Path
import subprocess
import sys


REPO = Path(__file__).resolve().parents[4] / ".tools" / "sve-exp-publish"
ROOT = "batches/21-bp21-ward"
PROJECTS = {"levin": "守护教对雷维翁皇", "mirror": "守护教内战"}
PRESETS = {"hard": "hard-next-macro-in", "medium": "medium-next-macro"}
LABELS = {"agents": "双席", "holdout": "留出", "hard": "困难", "medium": "中等"}


def git(*args, payload=None):
    return subprocess.check_output(["git", "-C", str(REPO), *args], input=payload)


def snapshot():
    # 固定同一提交，避免边训练边读取时看到一半写入的批次。
    head = git("rev-parse", "--verify", "HEAD^{commit}").decode().strip()
    tree = git("ls-tree", "-r", "-z", "--name-only", head, "--",
               *(f"{ROOT}/{p}" for p in PROJECTS))
    cycles = {f"cycle-{i:02}" for i in range(1, 11)}
    paths = {s.decode()[len(ROOT)+1:] for s in tree.split(b"\0") if s}
    paths = {s for s in paths if s.split("/")[1] in cycles}
    names = sorted(s for s in paths if s.endswith(("/manifest.json", "/lock.json")))
    query = "".join(f"{head}:{ROOT}/{s}\n" for s in names)
    data = git("cat-file", "--batch", payload=query.encode())
    pos, blobs = 0, {}
    for name in names:
        end = data.index(b"\n", pos)
        oid, kind, size = data[pos:end].split()
        if kind != b"blob":
            raise ValueError(f"无法读取 {name}")
        pos = end + 1
        blobs[name] = data[pos:pos+int(size)]
        pos += int(size) + 1
    return head, paths, blobs


def expected(project):
    for cycle in range(1, 11):
        for offset in range(0, 200, 10):
            start = (cycle - 1) * 200 + offset + 1
            hard_end = 200 if project == "levin" else 130
            stage = "agents" if offset < 100 else "hard" if start <= hard_end else "medium"
            folder = f"{project}/cycle-{cycle:02}/{stage}/{start:04}-{start+9:04}"
            yield folder, (cycle, stage, offset, start)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def validate(folder, meta, paths, blobs):
    cycle, stage, offset, start = meta
    manifest = json.loads(blobs[folder + "/manifest.json"])
    raw = blobs[folder + "/lock.json"]
    lock = json.loads(raw)
    require(sha256(raw).hexdigest() == manifest["lockSHA256"], "锁定文件摘要不符")
    for doc, first, last in ((manifest, "firstGame", "lastGame"), (lock, "first", "last")):
        require((doc["project"], doc["cycle"], doc["stage"], doc[first], doc[last]) ==
                (folder.split("/")[0], cycle, stage, start, start+9), "批号、轮次或阶段不符")
    games = manifest["games"]
    require(manifest["seatBase"] == 0 and sorted(g["game"] for g in games) ==
            list(range(start, start+10)), "席位、重复局号或缺局")
    decks = [deck["hash"] for deck in lock["decks"]]
    policy = lock["policyHash"]
    require(manifest["policyHash"] == policy and manifest["deckHashes"] == decks,
            "牌表或策略摘要不符")
    require(f"{folder}/policies/{policy}.mjs" in paths, "缺少 A 策略快照")
    for g in games:
        n = g["game"]
        require(g["first"] in (0, 1) and g["winner"] in (0, 1, None) and g["seed"],
                f"第 {n} 局座次、胜负或种子异常")
        require(g["policyHash"] == policy and g["deckHashes"] == decks, f"第 {n} 局配置不符")
        if stage in PRESETS:
            require(g["opponentPreset"] == PRESETS[stage], f"第 {n} 局验收预设错误")
        require(f"{folder}/{g['replay']}" in paths and
                all(f"{folder}/logs/player{s}-g{n:04}.txt" in paths for s in (1, 2)),
                f"第 {n} 局缺录像或分席日志")
    require(len({(g["seed"], g["first"]) for g in games}) == 10 and
            sum(g["first"] for g in games) == 5, "批内种子与座次重复或先后攻失衡")
    st = manifest["stats"][0]
    require((st["wins"], st["losses"], st["draws"]) == results(games) and
            (st["firstWins"], st["secondWins"]) ==
            tuple(results(games, s)[0] for s in (0, 1)), "A 席汇总与逐局记录不同")
    frozen = (lock["variant"], policy, tuple(decks), json.dumps(lock["settings"], sort_keys=True))
    return games, frozen


def results(games, first=None):
    counts = Counter(g["winner"] for g in games if first is None or g["first"] == first)
    return counts[0], counts[1], counts[None]


def score(games):
    if not games:
        return "—"
    return " / ".join("-".join(map(str, results(games, s))) for s in (None, 0, 1))


def ranges(starts):
    groups = groupby(enumerate(sorted(starts)), lambda pair: pair[1] - pair[0]*10)
    parts = []
    for _, group in groups:
        numbers = [n for _, n in group]
        parts.append(f"{numbers[0]}–{numbers[-1]+9}")
    return "、".join(parts)


def report(project, paths, blobs):
    plan = dict(expected(project))
    actual = {s.rsplit("/", 1)[0] for s in blobs if s.startswith(project + "/")}
    errors = [f"重复或计划外批次 {p}" for p in sorted(actual - plan.keys())]
    by_round = defaultdict(lambda: defaultdict(list))
    versions = defaultdict(set)
    missing = []
    for folder, meta in plan.items():
        cycle, stage, offset, start = meta
        if folder not in actual:
            missing.append(start)
            continue
        try:
            games, version = validate(folder, meta, paths, blobs)
        except (KeyError, IndexError, TypeError, ValueError) as exc:
            errors.append(f"{folder} 异常，未计入成绩。{exc}")
            continue
        by_round[cycle][stage].extend(games)
        if offset >= 80:
            versions[cycle].add(version)
            if stage == "agents":
                by_round[cycle]["holdout"].extend(games)

    print(f"\n## {PROJECTS[project]}")
    print("| 轮次 | 冻结版本 | 双席 | 其中留出 | 困难 | 中等 |")
    print("|---:|---|---|---|---|---|")
    totals = defaultdict(list)
    complete = 0
    for i in range(1, 11):
        row = by_round[i]
        if len(versions[i]) > 1:
            errors.append(f"第 {i} 轮留出与验收的冻结设置、牌表或策略不一致")
        size = sum(len(row[s]) for s in ("agents", "hard", "medium"))
        complete += size == 200 and len(versions[i]) == 1
        variant = "、".join(sorted({v[0] for v in versions[i]})) or "—"
        print(f"| {i} | {variant} | " + " | ".join(score(row[s]) for s in LABELS) + " |")
        for stage in LABELS:
            totals[stage].extend(row[stage])
    print("| 合计 | — | " + " | ".join(score(totals[s]) for s in LABELS) + " |")
    total = sum(len(totals[s]) for s in ("agents", "hard", "medium"))
    print(f"\n完整轮次 {complete}/10，已核对 {total//10}/200 批，共 {total}/2000 局。")
    for stage, label in LABELS.items():
        games = totals[stage]
        unique = len({(g["seed"], g["first"]) for g in games})
        print(f"- {label} {len(games)} 局，{len({g['seed'] for g in games})} 个洗牌种子，"
              f"{unique} 个不同的种子与先后攻组合，重复使用 {len(games)-unique} 局。")
    if missing:
        print(f"未归档 {len(missing)} 批，局号 {ranges(missing)}。")
    for error in errors:
        print("异常 " + error)
    return 2 if errors else int(complete != 10)


def main():
    head, paths, blobs = snapshot()
    print(f"# BP21 守护教自动训练 · HEAD {head[:12]}")
    print("各格依次为 A 总计 / 先攻 / 后攻，均按胜-负-和排列。破折号表示该阶段无记录。")
    print("每轮双席前 80 局供四个候选配对比较，末 20 局为胜出版本留出，已计入双席。")
    print("困难采用桌面 hard-next-macro-in，中等采用 medium-next-macro。首轮对雷维翁为困难 100 局，"
          "内战为困难 30 局和中等 70 局。后续各轮只验收中等。")
    print("验收跨轮复用固定种子，累计运行次数不代表独立样本数。排除基准测试与实席训练。")
    status = max(report(project, paths, blobs) for project in PROJECTS)
    print("\n" + ["两线各十轮均已完整归档。", "两线尚未全部归档。", "存在异常，需核对归档。"][status])
    return status


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        sys.exit(main())
    except (subprocess.CalledProcessError, OSError, ValueError) as exc:
        print(f"读取归档失败。{exc}", file=sys.stderr)
        sys.exit(2)
