# Standalone Pi runner

## With `pi-subagents`

Follow the `pi-subagents` skill. Resolve the absolute path to the shared recipe
in [the recipes directory](../../recipes/). Run
`subagent({ workflow: absoluteRecipePath, cwd, args: inputs })`. Use the
original request as `inputs.request` and the target repository as `cwd`.
The extension supplies `runs.run` and `runs.all` and starts separate Pi agent
sessions. Follow its workflow notifications and permissions.

## Without `pi-subagents`

If the extension is missing, the standalone Pi runner can launch fresh `pi`
CLI processes. Do not use this fallback if a permission or policy denied
subagent use, or after an extension run started. It is only for standalone Pi,
not a substitute for T3 Code, Codex, or OpenCode tools.

Write a private JSON input file outside the target checkout with the original
request and the recipe inputs from the skill, for example:

```json
{"recipe":"builder-verifier","inputs":{"request":"Independently verify this change without editing files.","snapshot":"commit <resolved SHA>"}}
```

From the target repository, resolve the skill's real path if symlinked and run:

```sh
node /absolute/workspace-stack/workflows/orchestration/runners/pi/run.mjs < /path/to/input.json
```

The script launches all required children and returns a JSON result. It uses
`pi` from `PATH` with the CLI's configured model and credentials (which may
be different from the parent session). It doesn't load extensions, skills,
or MCP in children, and doesn't persist their chats. Remove the input file
when done. Do not rerun a timed-out or interrupted write workflow without
checking the process and checkout first.

Supports Builder–Verifier, read-only parallel lanes, specialist reviewers, and
verbatim handoff. Review children are told not to edit; this is not a separate
filesystem sandbox. If enforced read-only access or an exact model is required,
report that the fallback cannot guarantee it. Writing lanes, Best of N,
Council, and Super Team stop before dispatch.
