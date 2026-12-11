"""Stage one completed ten-game batch in a dedicated directory. Never runs git."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
import json
import sys

SOURCES = {"agent-direct": "直接输入", "agent-rule": "席位规则", "ward-evaluator": "守护策略", "forced": "强制结算",
           "fair-fallback": "公平搜索", "hard-bot": "困难策略", "medium-bot": "中等人机"}
ACTIONS = {"attack": "宣告攻击", "play": "出牌", "super": "超进化", "evolve": "进化",
           "activate": "发动能力", "endMainPhase": "结束主阶段", "endMain": "结束主阶段",
           "pass": "放过响应", "selectPending": "排列触发", "selectCards": "选牌或目标",
           "orderCards": "排序", "choose": "选择效果", "confirm": "确认选择", "mulligan": "起手"}


def localize(text):
    name, sep, detail = clean(text).partition(" · ")
    return ACTIONS.get(name, name) + sep + detail


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def digest(data):
    return sha256(data).hexdigest()


def check(ok, message):
    if not ok:
        raise ValueError(message)


def clean(value):
    if isinstance(value, (list, dict)):
        value = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    return " ".join(str(value).split()).replace("|", "｜")


def score(games, seat):
    w = sum(g["winner"] == seat for g in games)
    l = sum(g["winner"] == 1 - seat for g in games)
    return f"{w}–{l}–{len(games) - w - l}"


def actor(n):
    return "和局" if n is None else f"选手 {n + 1}"


def kind(step):
    action = step.get("action", {})
    if action.get("type") == "evolve" and action.get("superEvolve"):
        return "super"
    return action.get("type", step["type"])


def describe(d, step, seat):
    # An acting seat's summary can include private selections or hand contents.
    views = d.get("summaries")
    if isinstance(views, list) and len(views) == 2 and views[seat]:
        return localize(views[seat])
    if d["by"] == seat and d.get("summary"):
        return localize(d["summary"])
    if d.get("publicSummary"):
        return clean(d["publicSummary"])
    if step["type"] == "mulligan":
        return "整手重抽" if step["redraw"] else "保留"
    return ACTIONS.get(kind(step), "完成选择")


def read_game(path, src, lock):
    g = read(path)
    gid = path.stem
    expected = f"replays/{gid}.json"
    check(str(g["replay"]).replace(chr(92), "/") == expected, f"{gid} replay path mismatch")
    blob = (src / expected).read_bytes()
    replay = json.loads(blob)
    check(replay["format"] == "sve-replay" and replay["version"] == 1, f"{gid} replay format")
    steps = replay["inputs"]
    check(len(g["decisions"]) == len(steps) > 0, f"{gid} missing decisions")
    check(g["winner"] in (None, 0, 1) and g["first"] in (0, 1), f"{gid} invalid seat")
    check(g["winner"] == replay["info"]["result"]["winner"] and g["turn"] == replay["info"]["turn"],
          f"{gid} result mismatch")
    opt = replay["options"]
    if lock.get("stage") == "live":
        choices = [d["source"] for d in g["decisions"] if d["by"] == 1]
        check(opt["controllers"][1] == "human" and not g.get("policyBHash") and
              g.get("opponentPreset") is None, f"{gid} live B controller")
        check("agent-direct" in choices and all(source in ("agent-direct", "forced") for source in choices),
              f"{gid} all discretionary B choices must be submitted directly")
    if lock.get("stage") == "medium":
        check(opt["controllers"][1] == "medium", f"{gid} Medium controller")
        check(g.get("opponentPreset") == lock.get("opponentPreset") == "medium-next-macro",
              f"{gid} Medium preset")
        check(lock.get("effort") == 1 and not g.get("policyBHash"), f"{gid} Medium configuration")
        check(all(d["source"] in ("medium-bot", "forced") for d in g["decisions"] if d["by"] == 1),
              f"{gid} Medium input sources")
    check(opt["turnOrder"] == f"player{g['first'] + 1}", f"{gid} turn order")
    check(int(gid[1:]) == g["game"], f"{gid} game number")
    if "decks" in lock:
        check(g["deckHashes"] == [d["hash"] for d in lock["decks"]], f"{gid} deck hashes")
        check(opt["decks"] == [d["list"] for d in lock["decks"]], f"{gid} deck lists")
    if "policyHash" in lock:
        check(g["policyHash"] == lock["policyHash"], f"{gid} policy")
    if lock.get("policyBHash"):
        check(g.get("policyBHash") == lock["policyBHash"], f"{gid} seat B policy")
    if "restrictionId" in lock:
        check(opt["restrictionList"] == lock["restrictionId"], f"{gid} restriction list")
    if "seed" in g:
        check(opt["seed"] == g["seed"], f"{gid} seed")
    if "botSeeds" in g:
        check(replay["training"]["botSeeds"] == g["botSeeds"], f"{gid} bot seeds")
    headers = [f"{gid}　{actor(g['first'])}先攻　{actor(g['winner'])}{'获胜' if g['winner'] is not None else ''}",
               f"终局 T{g['turn']}　双方生命 {g['hp'][0]} / {g['hp'][1]}",
               "输入序号从 1 开始。若要接手第 N 个输入，请先恢复录像的前 N−1 次输入。"]
    logs = [[f"{actor(s)}视角", *headers] for s in range(2)]
    counts = [Counter(), Counter()]
    metrics = [dict(attacks=0, evolutions=0, superTurn=None, redraw=None, quick=0) for _ in range(2)]
    probes = [None, None]
    prev = None
    for i, (d, event) in enumerate(zip(g["decisions"], steps), 1):
        who, step, turn = d["by"], event["input"], d["turn"]
        check(who in (0, 1) and event.get("by") in (None, who), f"{gid} input {i} seat")
        source = d["source"]
        counts[who][source] += 1
        k = kind(step)
        m = metrics[who]
        m["attacks"] += int(k == "attack")
        m["evolutions"] += int(k in ("evolve", "super"))
        m["quick"] += int(step["type"] == "quick" and k != "pass")
        if k == "super":
            m["superTurn"] = turn
        if k == "mulligan":
            m["redraw"] = step["redraw"]
        if k in ("attack", "activate", "play", "evolve", "super"):
            probes[who] = (i, turn, describe(d, step, who))
        for s in range(2):
            if turn != prev:
                logs[s].append(f"\nT{turn}")
            title = f"#{i:03} P{who + 1}" + (f"〔{SOURCES.get(source,source)}〕" if s == who else "")
            logs[s].append(f"{title} {describe(d, step, s)}")
        prev = turn
    data = {k: v for k, v in g.items() if k not in ("decisions", "inputs", "trace")}
    data.update(id=gid, number=int(gid[1:]), replaySHA256=digest(blob), counts=counts,
                seed=opt.get("seed"), inputCount=len(steps), metrics=metrics)
    return data, blob, logs, probes


def review(games, probes, seat, stage):
    bot_seats = {"hard": "困难人机席", "medium": "中等人机席"}
    head = bot_seats.get(stage, actor(seat)) if seat == 1 else actor(seat)
    lines = [f"# {head}复盘", "", "以下按录像自动统计。攻击次数只计宣告，未必造成伤害。T 为双方累计回合。", "",
             "| 局 | 先后手 | 结果 | 起手 | 攻击次数 | 进化次数 | 超进化 | Quick 出手 |",
             "|---|---|---|---|---:|---:|---|---:|"]
    for g in games:
        m = g["metrics"][seat]
        result = "和" if g["winner"] is None else "胜" if g["winner"] == seat else "负"
        opening = {None: "未记录", True: "整手重抽", False: "保留"}[m["redraw"]]
        sup = "—" if m["superTurn"] is None else "T" + str(m["superTurn"])
        lines.append(f"| {g['number']} | {'先' if g['first'] == seat else '后'} | {result} | {opening} | "
                     f"{m['attacks']} | {m['evolutions']} | {sup} | {m['quick']} |")
    lines += ["", "## 录像接手点", ""]
    # Use the closest loss and win by surviving leader health. Do not infer a missed win.
    picks = []
    for outcome, label in [(1 - seat, "负局"), (seat, "胜局"), (None, "和局")]:
        pool = [g for g in games if g["winner"] == outcome and probes[g["id"]][seat]]
        if not pool:
            continue
        g = min(pool, key=lambda x: max(x["hp"]))
        gid = g["id"]
        i, turn, action = probes[gid][seat]
        prompt = (f"第 {g['number']} 局 T{turn}，恢复前 {i - 1} 次输入。"
                  f"原选择为「{action}」。终局生命为 {g['hp'][0]} / {g['hp'][1]}。")
        lines += [f"- [{label}]({g['replay']})　{prompt} [本席日志](logs/player{seat + 1}-{gid}.txt)"]
        picks.append(prompt)
    if not picks:
        lines += ["本批没有可提取的出牌、进化、起动或攻击接手点。"]
    return lines, picks[:1]


def archive(src, dest):
    src, dest = src.resolve(), dest.resolve()
    check(src != dest and src not in dest.parents and dest not in src.parents, "Use a separate batch directory")
    files = sorted((src / "games").glob("g[0-9]*.json"), key=lambda p: int(p.stem[1:]))
    check(len(files) == 10, f"Expected ten completed games, got {len(files)}")
    conf = read(src / "lock.json")
    conf.pop("folder", None)  # No workstation paths in the published snapshot.
    for key in ("policy", "policyB", "deckA", "deckB"):
        if conf.get(key):
            conf[key] = str(conf[key]).replace(chr(92), "/").split("/")[-1]
    lock = (json.dumps(conf, ensure_ascii=False, indent=2) + "\n").encode()
    payload = {"lock.json": lock}
    games, probes = [], {}
    for path in files:
        g, blob, logs, marks = read_game(path, src, conf)
        games.append(g)
        probes[g["id"]] = marks
        payload[g["replay"]] = blob
        for s in (0, 1):
            payload[f"logs/player{s + 1}-{g['id']}.txt"] = "\n".join(logs[s]) + "\n"
    a, b = games[0]["number"], games[-1]["number"]
    check([g["number"] for g in games] == list(range(a, a + 10)), "Non-contiguous games")
    check(sum(g["first"] for g in games) == 5, "Unbalanced turn order")
    for key in ("policyHash", "deckHashes"):
        check(all(g[key] == games[0][key] for g in games), f"Changed {key} in batch")
    check(all(g["seed"] for g in games) and len({(g["seed"], g["first"]) for g in games}) == 10,
          "Missing or duplicate seed / first player")
    project, cycle, stage, segment = src.parts[-4:]
    stage, project, cycle = (conf.get(k, v) for k, v in zip(("stage", "project", "cycle"), (stage, project, cycle)))
    stages = {"hard": "困难验证", "medium": "中等验证"}
    practice = {"live": "B 席全程直接对练"}
    phase = stages.get(stage, practice.get(stage, "双席训练"))
    matchup = {"levin":"守护教对雷维翁皇", "mirror":"守护教内战", "dragon":"守护教对侮蔑龙"}.get(project, project)
    round_text = f"第 {cycle} 轮" if isinstance(cycle, int) else cycle
    title = f"{matchup} · {round_text} · {phase} · 第 {a}–{b} 局"
    note = {
        "hard": "困难对手可读取隐藏信息，选手 1 仅使用本席视野。",
        "medium": "对手使用桌面 Medium 预设，强度 1。双方仅使用本席可见信息。",
        "live": "A 席使用轮首冻结的策略。B 子 agent 直接提交全部非强制选择，裁判结算强制动作。",
    }.get(stage, "双席分别按本席视野决策。")
    if len({g["seed"] for g in games}) == 5:
        note += "本批采用五组洗牌种子，每组交换先后攻各打一局。"
    idx = [f"# {title}", "", note, "", "[锁定配置](lock.json) · [校验明细](manifest.json) · "
           "[选手 1 复盘](review-player1.md) · [选手 2 复盘](review-player2.md) · [复练计划](plan.md)", "",
           "| 局 | 先攻 | 获胜 | 生命 P1 / P2 | 总回合 | 原生录像 | 分席日志 |",
           "|---:|---|---|---|---:|---|---|"]
    for g in games:
        gid = g["id"]
        idx.append(f"| {g['number']} | {actor(g['first'])} | {actor(g['winner'])} | {g['hp'][0]} / {g['hp'][1]} | "
                   f"{g['turn']} | [导入]({g['replay']}) | [选手 1](logs/player1-{gid}.txt) · "
                   f"[选手 2](logs/player2-{gid}.txt) |")
    plan = [f"# {title}复练计划", "",
            f"本轮{phase}期间保持战术冻结。以下观察留给下一轮。" if stage in stages else
            "以下供下一批对练比较，尚未验证替代线路。"]
    idx += ["", "| 席位 | 胜–负–和 | 先攻胜–负–和 | 后攻胜–负–和 | 输入来源与次数 |", "|---|---|---|---|---|"]
    totals = []
    for s in (0, 1):
        counts = sum((g["counts"][s] for g in games), Counter())
        by_first = [[g for g in games if g["first"] == p] for p in [s, 1-s]]
        totals.append(dict(wins=sum(g["winner"] == s for g in games), losses=sum(g["winner"] == 1-s for g in games),
                           draws=sum(g["winner"] is None for g in games), firstWins=sum(g["winner"] == s for g in by_first[0]),
                           secondWins=sum(g["winner"] == s for g in by_first[1]), counts=counts))
        sources = "、".join(f"{SOURCES.get(k,k)} {v}" for k, v in sorted(counts.items()))
        idx.append(f"| {actor(s)} | {score(games,s)} | {score(by_first[0],s)} | {score(by_first[1],s)} | {sources} |")
        lines, picks = review(games, probes, s, stage)
        payload[f"review-player{s+1}.md"] = "\n".join(lines) + "\n"
        plan += ["", f"## {actor(s)}", "", *picks,
                 "从该席可见信息重算合法伤害。若有其他选择，比较交换后可攻击的随从、对方仍能使用的守护和下回合所需的生命。" if picks else
                 "复查起手费用与前两个回合可用的出牌选择。"]
    payload["index.md"] = "\n".join(idx) + "\n"
    payload["plan.md"] = "\n".join(plan) + "\n"
    manifest = dict(project=project, cycle=cycle, stage=stage, segment=segment, seatBase=0,
                    firstGame=a, lastGame=b, stats=totals, lockSHA256=digest(lock), deckHashes=games[0]["deckHashes"],
                    policyHash=games[0]["policyHash"], games=games)
    if stage == "medium":
        manifest.update(opponentPreset=conf["opponentPreset"], effort=conf["effort"])
    payload["manifest.json"] = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    for name, content in payload.items():
        out = dest / name
        out.parent.mkdir(parents=True, exist_ok=True)
        data = content if isinstance(content, bytes) else content.encode("utf-8")
        if not out.exists() or out.read_bytes() != data:
            tmp = out.with_suffix(out.suffix + ".tmp")
            tmp.write_bytes(data)
            tmp.replace(out)
    print(f"{title}　P1 {score(games, 0)}　{len(payload)} files")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) != 3:
        raise SystemExit("archive.py <source batch directory> <target batch directory>")
    archive(Path(sys.argv[1]), Path(sys.argv[2]))
