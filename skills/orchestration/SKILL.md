---
name: orchestration
description: Route requested multi-agent work to independent verification, parallel lanes, Best of N, a model council, specialist reviews, verbatim handoff, or a super-team loop. Use with T3 Code, standalone Pi, Codex, or OpenCode.
---

# Orchestration

Use the saved runner below when it fits; open only the playbook you need for
missing decisions or checks. Explaining a pattern or editing this skill does
not authorize launching agents.

Choose the smallest pattern that addresses the problem. Keep routine or
tightly coupled work with one agent. Avoid extra coordinators that only
summarize instructions. Keep the original request available at each handoff.

The seven patterns follow [CS Dojo’s video](https://www.youtube.com/watch?v=IA6tr2Vq-3s).
The timestamps link to its chapters. Runner settings and limits are local defaults.

| Need | Playbook | Chapter |
| --- | --- | --- |
| Check a change independently | [1. Separate builder and verifier](playbooks/01-builder-verifier.md) | [1:44](https://www.youtube.com/watch?v=IA6tr2Vq-3s&t=104s) |
| Divide independent work | [2. Split work into parallel lanes](playbooks/02-parallel-lanes.md) | [2:32](https://www.youtube.com/watch?v=IA6tr2Vq-3s&t=152s) |
| Compare implementations by score | [3. Best of N with automated evals](playbooks/03-best-of-n.md) | [3:45](https://www.youtube.com/watch?v=IA6tr2Vq-3s&t=225s) |
| Choose a design before editing | [4. Council of models](playbooks/04-blind-council.md) | [5:06](https://www.youtube.com/watch?v=IA6tr2Vq-3s&t=306s) |
| Review one change for distinct risks | [5. Team of specialist reviewers](playbooks/05-specialist-reviewers.md) | [6:57](https://www.youtube.com/watch?v=IA6tr2Vq-3s&t=417s) |
| Preserve exact wording | [6. Pass instructions verbatim](playbooks/06-verbatim-handoff.md) | [10:15](https://www.youtube.com/watch?v=IA6tr2Vq-3s&t=615s) |
| Choose, implement, and review a design | [7. Super team agent loop](playbooks/07-super-team.md) | [11:03](https://www.youtube.com/watch?v=IA6tr2Vq-3s&t=663s) |

## What counts as a separate agent

The parent coordinates. Each independent assignment needs a distinct child
session with its own brief. A different role label, a second turn, or a copy
of the previous agent's conversation does not provide independence. The same
model can serve multiple roles in separate sessions unless the pattern calls
for distinct models. A shared checkout shares files, not conversation history.

Before launch, define who may edit, which change each agent will inspect,
and what evidence is required. Track each assignment by role, session, and
revision. If the change moves during review, repeat the affected checks on
the new revision. If a required agent cannot run, report the gap rather than
counting self-review as independent verification.

## Run saved scripts first

Use the same recipe and inputs on every supported host. Always include the
original `request`. Run only trusted files under this skill's
`../../workflows/orchestration/recipes/`. If the skill is symlinked, resolve its
real path before locating the recipes. Do not load the script contents into the
conversation.

| # | Recipe | Other inputs |
| --- | --- | --- |
| 1 | `builder-verifier` | `scope` and checks, or `snapshot` for review only |
| 2 | `parallel-lanes` | `lanes: [{name, task, scope, check}]`; read-only lanes use `readOnly: true` instead of scope |
| 3 | `best-of-n` | trusted scorer `command`, optional `attempts`, `model` |
| 4 | `council` | `models` (2–4 distinct provider/model IDs) |
| 5 | `specialist-reviewers` | `snapshot`, optional `angles` |
| 6 | `verbatim` | `agent` (default worker), optional `attachmentPaths` |
| 7 | `council` | `models`, trusted `verifyCommand`, optional `maxRounds` |

## Select the host runner

Use the adapter for the current harness, not the model name. For example, a
Codex model inside T3 Code still uses the T3 Code runner.

| Host | Runner |
| --- | --- |
| T3 Code | [T3 delegates](../../workflows/orchestration/runners/t3/README.md) |
| Standalone Pi | [pi-subagents or Pi CLI fallback](../../workflows/orchestration/runners/pi/README.md) |
| Codex | [Native Codex subagents](../../workflows/orchestration/runners/codex/README.md) |
| OpenCode | [Native OpenCode child sessions](../../workflows/orchestration/runners/opencode/README.md) |

Treat an explicitly requested worker model or thinking level as a launch
requirement, not as text for the child brief. Keep it separate from the model
requested for final synthesis.

On T3 Code, resolve the model and options with `orchestrator_capabilities`.
When all workers share a model, including `parallel-lanes`, pass the resolved
`{providerInstanceId, model, options}` as `target` alongside `inputs`:

```js
{ directory, runId, recipe: "parallel-lanes", inputs: { request, lanes }, target: workerTarget }
```

Before launching T3 parallel lanes, decide which deliverables need files.
Set `scratchArtifacts: true` on a read-only lane when it needs to hand off
reports, screenshots, or other artifacts; leave it off when a short reply is
enough. Give the lane the expected filenames or deliverables in its brief.
It may write only to its assigned scratch directory, never the project or
another lane's files. Decide this separately from the worker model and thinking
level; scratch access doesn't require a different model or role.

For recipes that name models in their jobs, such as `council`, pass the resolved
targets in a top-level `targets` map keyed by those model IDs. Do not put `target`
or `targets` inside `inputs`, or attach `model` to individual parallel lanes.
Check the actual worker models in the launch receipts before reporting which
models started. If an explicit model or option cannot be resolved, report the
blocker instead of inheriting the parent's model or substituting another one.

Follow the host's delegation rules and its documented fallback, if any. If
a required capability is unavailable, explain the blocker instead of switching
hosts or treating self-review as independent verification. Give each child the inputs it needs;
do not assume shared conversation history. Keep secrets out of briefs and run
state. Keep the checkout clean before isolated writes and Super Team. Only run
trusted commands. Review, integration, and publication remain separate decisions.
Report failed checks and unresolved decisions.
