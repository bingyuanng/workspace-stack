#!/usr/bin/env python3
"""Apply the workspace's shared Pi resources to this machine."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
PACKAGES = [
    "npm:pi-web-access@0.48.0",
    "npm:modern-web-guidance@1.0.2",
    "npm:pi-subagents@0.90.0",
]


def sync_settings(agent: Path) -> None:
    settings = agent / "settings.json"
    contents = settings.read_bytes() if settings.exists() else None
    original = json.loads(contents) if contents is not None else {}
    shared = {**original, "packages": PACKAGES, "skills": [str(ROOT / "skills")]}
    if shared == original:
        return

    if contents is not None:
        with tempfile.NamedTemporaryFile(
            prefix="settings.before-sync-", dir=agent, delete=False
        ) as backup:
            backup.write(contents)
        print(f"Backed up {settings} to {backup.name}", flush=True)

    with tempfile.NamedTemporaryFile(
        mode="w", prefix=".settings-", dir=agent, delete=False
    ) as updated:
        json.dump(shared, updated, indent=2)
        updated.write("\n")
    Path(updated.name).replace(settings)


def install_packages(agent: Path, pi: str) -> None:
    # Run outside any repo so project packages and project trust are not involved.
    with tempfile.TemporaryDirectory() as cwd:
        for source in PACKAGES:
            name, version = source.removeprefix("npm:").rsplit("@", 1)
            manifest = agent / "npm" / "node_modules" / name / "package.json"
            if not manifest.exists() or json.loads(manifest.read_text())["version"] != version:
                subprocess.run([pi, "install", source, "--no-approve"], cwd=cwd, check=True)
        if shutil.which("rex"):
            subprocess.run(["rex", "skill", "setup", "--agent", "pi"], cwd=cwd, check=True)
        else:
            print("Rex is not on PATH; skipped its Pi skill.")


def main() -> None:
    agent = Path(os.environ.get("PI_CODING_AGENT_DIR", "~/.pi/agent")).expanduser().resolve()
    pi = shutil.which("pi") or str(agent / "bin/pi")
    if not os.access(pi, os.X_OK):
        raise SystemExit("Install Pi or put it on PATH first.")

    instructions = agent / "AGENTS.md"
    source = ROOT / "AGENTS.md"
    linked = instructions.is_symlink()
    conflict = instructions.resolve() != source if linked else instructions.exists()
    if conflict:
        raise SystemExit(f"{instructions} already exists; reconcile it before syncing.")

    agent.mkdir(parents=True, exist_ok=True)
    sync_settings(agent)
    if not linked:
        instructions.symlink_to(source)
    install_packages(agent, pi)


if __name__ == "__main__":
    main()
