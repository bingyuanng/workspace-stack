# Codex runner

Use only from a Codex session with native subagent tools and Node.js. Resolve
this skill's real path first if installed as a symlink. Run
`node /absolute/workspace-stack/workflows/orchestration/runners/codex/run.mjs < /path/to/state.json`
from the target repository. Keep the state file private and outside the target
checkout in a location the sandbox can write. Use the file editing tools to
write JSON as data; never interpolate requests or child results into a shell
command. Remove the file when done.

1. Start with `{ "recipe": "...", "inputs": { "request": "..." }, "receipts": [] }`.
   Use the inputs listed in the main skill. Keep the inputs and change snapshot
   fixed. For a build followed by review, keep other writers out of the shared
   checkout from launch until verification finishes.
2. For `status: "dispatch"`, launch one native Codex subagent per returned job.
   Pass the job's exact `message` and use its `agentType` as the role. Spawn
   independent jobs before waiting, within the host's concurrency limit. Use
   fresh context with `fork_turns: "none"` or legacy `fork_context: false`,
   according to the tool schema. Do not send the parent transcript or another
   child's report. If fresh launches are unavailable, stop. Explorer roles
   are instructed not to edit; Codex does not give them a separate read-only
   sandbox. If enforcement is required, use a read-only parent for review-only
   work or report that the requested isolation is unavailable.
3. Track the native agent ID for each key as soon as it starts. Wait using the
   native tools. Append `{ "key": "...", "agentId": "...", "ok": true, "output": "..." }`
   with the exact final answer, not a summary or partial update. For a real
   failure use `ok: false` and `error`, including the ID if the agent started.
   Close finished agents when appropriate. If interrupted, recover existing
   IDs and results before dispatching again. Do not relaunch uncertain jobs.
4. Run the same command with the updated file. Repeat until `finished` or
   `blocked`. Report the recipe's verdict and any missing evidence.

Supports builder–verifier, read-only parallel lanes, specialist reviewers,
and verbatim handoff with the built-in roles. Writing lanes, Best of N, Council,
and Super Team stop before dispatch because this adapter cannot ensure the
required worktree isolation, host scoring, or exact model pins. Do not swap
runners or relax a requirement to get a result.
