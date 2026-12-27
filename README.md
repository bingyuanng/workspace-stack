# Shared Pi setup

Keep the same `workspace-stack` Git revision on each machine. With Pi, Python 3.9+, Node.js, and npm available, run from this checkout:

```sh
python3 sync-pi.py
```

The script sets Pi's user-level `packages` and `skills` lists to the shared baseline, backs up `settings.json` before changing it, and links the checkout's `AGENTS.md` into the Pi agent directory. It installs the pinned npm packages through Pi and sets up the Rex skill if the Rex CLI is installed. Run `/reload` in open Pi sessions afterward.

Update the package versions in `sync-pi.py`, then pull the same revision and rerun it on each machine. The script does not copy credentials, model preferences, session history, or machine-local integrations such as Herdr. Project-local Pi settings and resources may still differ.
