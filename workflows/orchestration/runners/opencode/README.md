# OpenCode runner

Use from an OpenCode session with its native child-agent tool and Node.js.
Resolve the skill's real path if it was installed as a symlink. Run this
command from the target repository:

```sh
node /absolute/workspace-stack/workflows/orchestration/runners/opencode/run.mjs < /path/to/state.json
```

Keep the state file private and outside the target checkout in a location
the session can write. Write JSON with the file tools and treat prompts and
child output as data, never as shell input. Remove the file when finished.

1. Start with `{ "recipe": "...", "inputs": { "request": "..." }, "receipts": [] }`.
   Use the original request and the inputs listed in the skill. Keep the inputs
   and review snapshot fixed. For build then verify, keep other writers out
   of the shared checkout until verification finishes.
2. For `status: "dispatch"`, launch one fresh OpenCode child per job. Inspect
   the session's exposed tools; do not infer the name from the model:
   - **`task`** (confirmed in OpenCode 1.19.3): pass the job's `description`
     and exact `prompt`, using its `agent` as `subagent_type`. Omit `task_id`
     and `background` so the job starts fresh and returns its result in the
     foreground. Use the returned task ID and the final result body, not the
     enclosing tool wrapper. Do not pass a command or ask the tool to resume.
   - **`subagent`** (newer OpenCode): pass the same description, prompt, and
     agent ID using the exposed schema. Omit the resume/session ID on launch.
     Record the returned child session ID and wait for its terminal result
     notification. A launch acknowledgement is not a receipt. If the host
     requires ending the turn to receive the notification, preserve the
     mapping of recipe keys to active sessions and resume when notified.
   - If neither tool is available or permitted, report the blocker. Do not
     substitute CLI sessions or another host's tools.
3. Record each job key and child session ID as soon as available. The adapter
   selects `general` for workers and `explore` for reviewers and researchers.
   Review jobs also say not to write. Do not assume that an agent label alone
   enforces read-only permissions; if enforcement was requested, confirm the
   effective permissions or stop. Keep child context fresh and do not share
   another child's output except where the recipe includes it in the prompt.
4. Append `{ "key": "...", "agentId": "...", "ok": true, "output": "..." }`
   using the native child session ID and the exact final child answer. For a
   failure use `ok: false` and `error`, including the ID if the child started.
   Do not poll, send extra prompts to retrieve results, or relaunch uncertain
   jobs. On interruption, recover active child IDs before dispatching again.
5. Advance with the same command and updated state. Repeat until `finished`
   or `blocked` and report the verdict and any missing evidence.

Supports Builder–Verifier, read-only parallel lanes, specialist reviewers,
and verbatim handoff. On hosts where foreground tool calls cannot run
concurrently, execute independent jobs in separate sessions sequentially.
Writing lanes, Best of N, Council, and Super Team stop before dispatch because
this adapter does not provide isolated writer worktrees, host scoring, or
explicit model pins.
