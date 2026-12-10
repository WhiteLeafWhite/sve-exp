"""Commit ready ten-game archives to the local training branch."""
import json
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3] / ".tools" / "sve-exp-publish"
LIVE = "live" in sys.argv[1:]
GUIDE = "guide" in sys.argv[1:]
DRAGON = "dragon" in sys.argv[1:]
ARCHIVE = REPO / "batches" / ("24-bp21-ward-disdain" if DRAGON else "23-bp21-ward-levin-guide" if GUIDE else "22-bp21-ward-live" if LIVE else "21-bp21-ward")
BRANCH = "codex/bp21-ward"
PROJECTS = {"levin": "守护教对雷维翁皇", "mirror": "守护教内战"}
if DRAGON:
    PROJECTS = {"dragon": "守护教对侮蔑龙"}
elif GUIDE:
    PROJECTS.pop("mirror")
PHASES = {"agents": "双席对练", "hard": "困难验证", "medium": "中等验证", "live": "B 席直接对练"}


def git(*args):
    return subprocess.run(
        ["git", "-C", str(REPO), *map(str, args)], check=True,
        text=True, encoding="utf-8", capture_output=True,
    ).stdout.strip()


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def official(folder):
    return LIVE or folder.parent.name in ("agents", "medium")


def ready(folder):
    lock = read(folder / "lock.json")
    hashes = [lock[key] for key in ("policyHash", "policyBHash") if lock.get(key)]
    return all((folder / "policies" / (value + ".mjs")).is_file() for value in hashes)


def manifests(project):
    return sorted((ARCHIVE / project).glob("cycle-*/*/*/manifest.json"),
                  key=lambda path: (path.parents[2].name, path.parent.name))


def tracked_archives():
    archive_path = ARCHIVE.relative_to(REPO).as_posix()
    return {line for line in git("ls-tree", "-r", "--name-only", "HEAD", "--", archive_path).splitlines()
            if line.endswith("/manifest.json")}


def batch_index(project, newest, tracked):
    folder = ARCHIVE / project
    rules = [
        "每轮 100 局练习，再用冻结版验收 10 局桌面 Medium。",
        "B 子 agent 直接完成练习局全部非强制选择，验收由 Medium 担任对手。",
    ] if LIVE else [
        "每轮 100 局双席训练，再以冻结版对桌面 Medium 预设验收 100 局。",
        "先前的困难批次作为历史加测保留。",
        "双席阶段 A 使用守护估分，B 使用可见信息规则，缺省由公平搜索补足。",
    ]
    if DRAGON:
        rules.remove("先前的困难批次作为历史加测保留。")
    lines = [
        f"# {PROJECTS[project]}", "", *rules,
        "",
        "| 轮 | 阶段 | 局号 | A 胜–负–和 | A 先攻胜 | A 后攻胜 |",
        "|---:|---|---|---:|---:|---:|",
    ]
    for manifest in manifests(project):
        if manifest != newest and manifest.relative_to(REPO).as_posix() not in tracked:
            continue
        data = read(manifest)
        stats = data["stats"][0]
        phase = PHASES[data["stage"]] if official(manifest.parent) else PHASES[data["stage"]] + "（历史加测）"
        index = manifest.parent.relative_to(folder).as_posix() + "/index.md"
        lines.append(
            f"| {data['cycle']} | {phase} | [{data['firstGame']}–{data['lastGame']}]({index}) | "
            f"{stats['wins']}–{stats['losses']}–{stats['draws']} | {stats['firstWins']} | {stats['secondWins']} |"
        )
    path = folder / "index.md"
    path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    return path.relative_to(REPO)


def checkpoint():
    if git("branch", "--show-current") != BRANCH:
        raise RuntimeError(f"Expected the local archival branch {BRANCH}")
    tracked = tracked_archives()
    total = 0
    for project, title in PROJECTS.items():
        for manifest in manifests(project):
            key = manifest.relative_to(REPO).as_posix()
            if key in tracked:
                total += official(manifest.parent)
                continue
            folder = manifest.parent
            if not ready(folder):
                continue
            result = read(manifest)
            last, first = result["lastGame"], result["firstGame"]
            if last - first != 9 or len(result["games"]) != 10:
                raise RuntimeError(f"Incomplete archive: {manifest}")
            index = batch_index(project, manifest, tracked)
            phase = PHASES[result["stage"]]
            paths = (folder.relative_to(REPO), index)
            git("-c", "core.autocrlf=false", "add", "--", *paths)
            git("-c", "core.autocrlf=false", "commit", "-q", "--only", "-m",
                f"{title} {phase}第 {first}–{last} 局", "--", *paths)
            tracked.add(key)
            print(f"{git('rev-parse', '--short', 'HEAD')} {title} {phase} {first}–{last}", flush=True)
            total += official(folder)
    return total


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    follow = "follow" in sys.argv[1:]
    total_batches = 200 if GUIDE or DRAGON else 220 if LIVE else 400
    pause_marker = HERE / ("dragon-checkpoint.pause" if DRAGON else "guide-checkpoint.pause" if GUIDE else "live-checkpoint.pause" if LIVE else "checkpoint.pause")
    while True:
        try:
            complete = checkpoint()
        except subprocess.CalledProcessError as error:
            if not follow or ".lock" not in (error.stderr or ""):
                raise
            complete = 0
        if complete >= total_batches or not follow or pause_marker.exists():
            break
        time.sleep(10)
