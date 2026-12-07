"""Commit ready ten-game archives to the local training branch."""
import json
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3] / ".tools" / "sve-exp-publish"
ARCHIVE = REPO / "batches" / "21-bp21-ward"
BRANCH = "codex/bp21-ward"
PROJECTS = {"levin": "守护教对雷维翁皇", "mirror": "守护教内战"}
PHASES = {"agents": "双席对练", "hard": "困难验证", "medium": "中等验证"}


def git(*args):
    return subprocess.run(
        ["git", "-C", str(REPO), *map(str, args)], check=True,
        text=True, encoding="utf-8", capture_output=True,
    ).stdout.strip()


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def ready(folder):
    lock = read(folder / "lock.json")
    hashes = [lock[key] for key in ("policyHash", "policyBHash") if lock.get(key)]
    return all((folder / "policies" / (value + ".mjs")).is_file() for value in hashes)


def manifests(project):
    return sorted((ARCHIVE / project).glob("cycle-*/*/*/manifest.json"),
                  key=lambda path: (path.parents[2].name, path.parent.name))


def in_head(path):
    try:
        git("cat-file", "-e", "HEAD:" + path.relative_to(REPO).as_posix())
        return True
    except subprocess.CalledProcessError:
        return False


def batch_index(project, newest):
    folder = ARCHIVE / project
    lines = [
        f"# {PROJECTS[project]}", "",
        "每轮 100 局双席训练，再以冻结版对桌面 Medium 预设验证 100 局。",
        "切换前的 Hard 批次仍按困难验证记录，分别统计先后攻与胜负。",
        "双席阶段 A 使用守护估分，B 使用可见信息规则，缺省由公平搜索补足。",
        "",
        "| 轮 | 阶段 | 局号 | A 胜–负–和 | A 先攻胜 | A 后攻胜 |",
        "|---:|---|---|---:|---:|---:|",
    ]
    for manifest in manifests(project):
        if manifest != newest and not in_head(manifest):
            continue
        data = read(manifest)
        stats = data["stats"][0]
        phase = PHASES[data["stage"]]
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
    total = 0
    for project, title in PROJECTS.items():
        for manifest in manifests(project):
            if in_head(manifest):
                total += 1
                continue
            folder = manifest.parent
            if not ready(folder):
                continue
            result = read(manifest)
            last, first = result["lastGame"], result["firstGame"]
            if last - first != 9 or len(result["games"]) != 10:
                raise RuntimeError(f"Incomplete archive: {manifest}")
            index = batch_index(project, manifest)
            phase = PHASES[result["stage"]]
            paths = (folder.relative_to(REPO), index)
            git("-c", "core.autocrlf=false", "add", "--", *paths)
            git("-c", "core.autocrlf=false", "commit", "-q", "--only", "-m",
                f"{title} {phase}第 {first}–{last} 局", "--", *paths)
            print(f"{git('rev-parse', '--short', 'HEAD')} {title} {phase} {first}–{last}", flush=True)
            total += 1
    return total


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    follow = sys.argv[1:] == ["follow"]
    while True:
        try:
            complete = checkpoint()
        except subprocess.CalledProcessError as error:
            if not follow or ".lock" not in (error.stderr or ""):
                raise
            complete = 0
        if complete >= 400 or not follow or (HERE / "checkpoint.pause").exists():
            break
        time.sleep(10)
