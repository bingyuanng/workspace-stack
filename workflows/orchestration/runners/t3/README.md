# T3 Code runner

Coordinate from the parent thread and call `orchestrator_capabilities` before
the first `delegate_task` in the thread. In Codemode use an absolute trusted
recipe directory, a unique run ID, and the recipe inputs as data:

```js
const directory = "/absolute/workspace-stack/workflows/orchestration";
const source = await tools.read({path: directory + "/runners/t3/run.js", offset: null, limit: null});
return await new Function("tools","args","state",source)(tools,
  {directory, runId, recipe, inputs}, {store, load});
```

Use the recipe name without `.js`. Resolve any requested model and options
against `orchestrator_capabilities` at launch time. For one model across all
parallel lanes, pass the resolved `target` alongside `inputs`:

```js
// workerTarget: { providerInstanceId, model, options? } from the current request and catalog.
{ directory, runId, recipe: "parallel-lanes", inputs: { request, lanes }, target: workerTarget }
```

Before dispatch, decide per read-only lane whether its deliverable needs files.
Set `scratchArtifacts: true` on lanes that need to write a report, screenshots,
or other artifacts; omit it for lanes returning a short reply. This does not
change the worker model, thinking level, or role. For example:

```js
const lanes = [
  {name: "vendor-study", readOnly: true, scratchArtifacts: true, task: "Save report.md", check: "Cite official sources"},
  {name: "pricing-check", readOnly: true, task: "Return the price in your reply", check: "Link the pricing page"},
];
```

You can also set `scratchArtifacts: true` alongside `inputs` as the default
for all read-only lanes; a lane can override it with `scratchArtifacts: false`.
Each enabled lane gets a fresh, separate directory and may write only there.
The checkout and other lanes' files stay off-limits. The result includes the
assigned directory in `artifactPaths`; verify its contents before integrating
them and remove the directory when done. This is a task instruction, not a
filesystem sandbox.

For recipes that name models in their jobs (such as council), pass top-level
`targets` mapping each ID to its resolved target. Do not put `target` or
`targets` inside `inputs`, or model settings on individual parallel lanes.
Unpinned jobs inherit the parent model only when no top-level `target` is
supplied. Never substitute models. Use one delegate per independent assignment.

After completion notifications, repeat the call with
`{directory, runId, action:"resume", completed:[notifiedTaskId]}` instead.
Only include finished task IDs. Follow each child's `next`, never poll, and
use returned links when referring to children. Keep the same session and
revision. The parent runs verification commands and checks result formats.
For Best of N, supply validated worktree paths by task ID in `worktrees`;
use null to exclude a candidate. See the
[gate and resume details](../../README.md#t3-code).
