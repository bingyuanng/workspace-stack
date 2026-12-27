# Shared Pi setup

This checkout provides [Pi instructions](AGENTS.md), [skills](skills/), and [orchestration playbooks](skills/orchestration/SKILL.md). The [shared recipes](workflows/orchestration/README.md) run in Pi and T3 Code. Codex and OpenCode can run the supported subset through their native subagents.

## Sync a machine

Use the same Git revision on each machine. With Pi, Python 3.9+, Node.js, and npm available, run:

```sh
python3 sync-pi.py
```

The script uses `~/.pi/agent` unless you set `PI_CODING_AGENT_DIR`. It backs up `settings.json` before replacing the `packages` and `skills` lists. Other settings stay intact. If `AGENTS.md` already exists and doesn't link to this checkout's copy, the script stops before changing settings.

The script links `AGENTS.md`, installs pinned npm packages through Pi, and sets up the Rex skill if the Rex CLI is installed. Keep the checkout in place and run `/reload` in open Pi sessions afterward.

## Update packages

Update the package versions in `sync-pi.py`, then pull the same revision and rerun it on each machine. The script does not copy credentials, model preferences, session history, or machine-local integrations such as Herdr. Project-local Pi settings and resources may still differ.
