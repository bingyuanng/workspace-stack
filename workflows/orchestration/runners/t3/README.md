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
