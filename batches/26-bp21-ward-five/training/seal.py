"""Seal a ten-game batch, including the two frozen policies."""
import hashlib
import json
from pathlib import Path
import runpy
import shutil
import sys

HERE = Path(__file__).resolve().parent
ARCHIVE = runpy.run_path(str(HERE.parent / "archive.py"))["archive"]


def seal(source, dest):
    ARCHIVE(source, dest)
    manifest = json.loads((dest / "manifest.json").read_bytes())
    lock = json.loads((dest / "lock.json").read_bytes())
    assert manifest["lockSHA256"] == hashlib.sha256((dest / "lock.json").read_bytes()).hexdigest()
    for field in ("policyHash", "policyBHash"):
        if digest := lock.get(field):
            policy = source / "policies" / (digest + ".mjs")
            assert hashlib.sha256(policy.read_bytes()).hexdigest() == digest, policy
            target = dest / "policies" / policy.name
            target.parent.mkdir(exist_ok=True)
            shutil.copyfile(policy, target)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    seal(*(Path(arg) for arg in sys.argv[1:]))
