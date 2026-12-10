"""只读汇总自动训练归档。退出码 0 齐全，1 尚有缺批，2 数据或读取异常。"""
from collections import Counter, defaultdict
from hashlib import sha256
from itertools import groupby
import json
from pathlib import Path
import subprocess
import sys


SCRIPT = Path(__file__).resolve()
REPO = SCRIPT.parents[3] if SCRIPT.parents[2].name == "batches" else SCRIPT.parents[4] / ".tools" / "sve-exp-publish"
ROOT = "batches/21-bp21-ward"
PROJECTS = {"levin": "守护教对雷维翁皇", "mirror": "守护教内战"}
GUIDE = sys.argv[1:] == ["guide"] or SCRIPT.parents[1].name == "23-bp21-ward-levin-guide"
DRAGON = sys.argv[1:] == ["dragon"] or SCRIPT.parents[1].name == "24-bp21-ward-disdain"
if DRAGON:
    ROOT = "batches/24-bp21-ward-disdain"
    PROJECTS = {"dragon": "守护教对侮蔑龙"}
elif GUIDE:
    ROOT = "batches/23-bp21-ward-levin-guide"
    PROJECTS.pop("mirror")
PRESETS = {"hard": "hard-next-macro-in", "medium": "medium-next-macro"}
LABELS = {"agents": "双席", "holdout": "其中留出", "medium": "正式中等"}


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


def batch(project, cycle, stage, offset):
    start = (cycle - 1) * 200 + offset + 1
    folder = f"{project}/cycle-{cycle:02}/{stage}/{start:04}-{start+9:04}"
    return folder, (cycle, stage, offset, start)


def expected(project):
    for cycle in range(1, 11):
        for offset in range(0, 200, 10):
            yield batch(project, cycle, "agents" if offset < 100 else "medium", offset)


def historical(project):
    # 两条线的历史困难可以与中等同号，完整阶段路径才是批次标识。
    for cycle in range(1, 11):
        for offset in range(100, 200, 10):
            yield batch(project, cycle, "hard", offset)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def pair_key(game):
    bots = game["botSeeds"]
    require(isinstance(bots, list) and len(bots) == 2 and all(isinstance(s, str) and s for s in bots),
            f"第 {game['game']} 局缺少双方 Bot 种子")
    return game["seed"], game["first"], tuple(bots)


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
    if DRAGON:
        require(lock["effort"] == 1 and lock["restrictionId"] == "10_26_JPN",
                "侮蔑龙系列的验收强度或禁限表错误")
        b_policy = lock.get("policyBHash")
        require(b_policy != policy and bool(b_policy) == (stage == "agents"),
                "B 席自写策略与阶段不符")
        if b_policy:
            require(f"{folder}/policies/{b_policy}.mjs" in paths, "缺少 B 策略快照")
        require(lock.get("opponentPreset") == PRESETS.get(stage), "锁定的 B 席预设错误")
    for g in games:
        n = g["game"]
        require(g["first"] in (0, 1) and g["winner"] in (0, 1, None) and g["seed"],
                f"第 {n} 局座次、胜负或种子异常")
        pair_key(g)
        require(g["policyHash"] == policy and g["deckHashes"] == decks, f"第 {n} 局配置不符")
        if stage in PRESETS:
            require(g["opponentPreset"] == PRESETS[stage], f"第 {n} 局验收预设错误")
        if DRAGON:
            require(g.get("policyBHash") == b_policy, f"第 {n} 局 B 席策略与锁定不符")
            if stage == "medium":
                sources = set(g["counts"][1])
                require(sources <= {"forced", "medium-bot"} and "medium-bot" in sources,
                        f"第 {n} 局含非中等的龙方输入")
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


def history(project, paths, blobs):
    """只检查确实存在的历史批次。历史成绩不进入正式对局、配对或完整性统计。"""
    extra = {} if GUIDE or DRAGON else dict(historical(project))
    actual = {s.rsplit("/", 1)[0] for s in blobs if s.startswith(project + "/")}
    unexpected = actual - dict(expected(project)).keys() - extra.keys()
    require(not unexpected, f"重复或计划外批次 {sorted(unexpected)}")
    if GUIDE or DRAGON:
        return
    rows = defaultdict(list)
    for folder, meta in extra.items():
        if folder in actual:
            games, _ = validate(folder, meta, paths, blobs)
            rows[meta[0], meta[1]].extend(games)
    print("\n### 历史困难加测（不计入正式成绩）")
    total = []
    for (cycle, _), games in sorted(rows.items()):
        total.extend(games)
        spans = ranges([g["game"] for g in games if g["game"] % 10 == 1])
        print(f"- 第 {cycle} 轮困难，局号 {spans}，{len(games)} 局，{score(games)}。")
    print(f"- 历史困难共 {len(total)} 局，{score(total)}。")


def report(project, paths, blobs):
    plan = dict(expected(project))
    actual = {s.rsplit("/", 1)[0] for s in blobs if s.startswith(project + "/")}
    errors = []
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
    print("| 轮次 | 冻结版本 | 正式验收局号 | 双席 | 其中留出 | 正式中等 | 相对前轮新增验收配对键 |")
    print("|---:|---|---|---|---|---|---:|")
    totals = defaultdict(list)
    seen = set()
    complete = 0
    for i in range(1, 11):
        row = by_round[i]
        if len(versions[i]) > 1:
            errors.append(f"第 {i} 轮留出与验收的冻结设置、牌表或策略不一致")
        keys = {pair_key(g) for g in row["medium"]}
        if len(keys) != len(row["medium"]):
            errors.append(f"第 {i} 轮中等验收的配对键在批次间重复")
        if (GUIDE or DRAGON) and keys & seen:
            errors.append(f"第 {i} 轮中等验收使用了前轮种子")
        complete += len(row["agents"]) == 100 and len(keys) == 100 and len(versions[i]) == 1
        variant = "、".join(sorted({v[0] for v in versions[i]})) or "—"
        spans = ranges([g["game"] for g in row["medium"] if g["game"] % 10 == 1]) or "—"
        print(f"| {i} | {variant} | {spans} | " + " | ".join(score(row[s]) for s in LABELS) +
              f" | {len(keys-seen)}/{len(keys)} |")
        seen.update(keys)
        for stage in LABELS:
            totals[stage].extend(row[stage])
    print("| 合计 | — | — | " + " | ".join(score(totals[s]) for s in LABELS) +
          f" | {len(seen)}/{len(totals['medium'])} |")
    total = len(totals["agents"]) + len(totals["medium"])
    print(f"\n完整轮次 {complete}/10，已核对正式批次 {total//10}/200 批，共 {total}/2000 局。")
    for stage, label in LABELS.items():
        games = totals[stage]
        unique = len({pair_key(g) for g in games})
        print(f"- {label} {len(games)} 局，{len({g['seed'] for g in games})} 个洗牌种子，"
              f"{unique} 个不同配对键，重复使用 {len(games)-unique} 局。")
    if missing:
        print(f"正式未归档 {len(missing)} 批，局号 {ranges(missing)}。")
    try:
        history(project, paths, blobs)
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        errors.append(f"历史归档校验失败。{exc}")
    for error in errors:
        print("异常 " + error)
    return 2 if errors else int(complete != 10)


def main():
    head, paths, blobs = snapshot()
    print(f"# BP21 守护教自动训练 · HEAD {head[:12]}")
    print("各格依次为 A 总计 / 先攻 / 后攻，均按胜-负-和排列。破折号表示该阶段无记录。")
    print("每轮双席前 80 局供四个候选配对比较，末 20 局为胜出版本留出，已计入双席。")
    print("本系列每轮 100 局双席、100 局中等验收。每轮第 101–200 局只计中等。"
          "排除基准测试、实席训练和历史困难加测。")
    print("按实际洗牌种子、先后攻及双方 Bot 种子识别配对键，新增数以此前所有轮次为参照。"
          "跨轮重复运行不增加独立证据，不同配对键也不保证统计独立。")
    status = max(report(project, paths, blobs) for project in PROJECTS)
    print("\n" + ["十轮已全部归档。", "十轮尚未全部归档。", "存在异常，需核对归档。"][status])
    return status


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        sys.exit(main())
    except (subprocess.CalledProcessError, OSError, ValueError) as exc:
        print(f"读取归档失败。{exc}", file=sys.stderr)
        sys.exit(2)
