"""uv run python cmd/verify.py: everything that must pass before a merge. CI runs the same checks."""

import argparse
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
PYTHON = [sys.executable, "-m"]
CHECKS = {
    "format": (BACKEND, [*PYTHON, "ruff", "format", "--check", "."]),
    "lint": (BACKEND, [*PYTHON, "ruff", "check", "."]),
    "security": (BACKEND, [*PYTHON, "bandit", "-q", "-ll", "-c", "pyproject.toml", "-r", "app", "cmd"]),
    "contract": (BACKEND.parent / "api", [shutil.which("npm") or "npm", "run", "--silent", "lint"]),
    "tests": (BACKEND, [*PYTHON, "pytest", "-n", "4"]),  # every worker has its own database
    "release": (BACKEND, [*PYTHON, "pytest", "-m", "release"]),
}


def run(name: str) -> tuple[bool, str]:
    folder, command = CHECKS[name]
    done = subprocess.run(command, cwd=folder, capture_output=True, text=True, encoding="utf-8", errors="replace")
    return done.returncode == 0, done.stdout + done.stderr


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", nargs="+", choices=CHECKS, default=[c for c in CHECKS if c != "release"])
    parser.add_argument("--release", action="store_true", help="also fail while a picture or the speed is missing")
    args = parser.parse_args()
    names = args.only + ["release"] * args.release
    failed = False
    with ThreadPoolExecutor() as pool:
        for name, (ok, output) in zip(names, pool.map(run, names), strict=True):
            print(f"{'ok  ' if ok else 'FAIL'} {name}")
            if not ok:
                failed = True
                print(output)
    sys.exit(failed)
