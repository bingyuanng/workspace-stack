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

Use the recipe name without `.js`. For pinned models pass `targets` mapping each
ID to its exact `{providerInstanceId, model}`. Otherwise inherit the parent
model. Never substitute models. Use one delegate per independent assignment.

After completion notifications, repeat the call with
`{directory, runId, action:"resume", completed:[notifiedTaskId]}` instead.
Only include finished task IDs. Follow each child's `next`, never poll, and
use returned links when referring to children. Keep the same session and
revision. The parent runs verification commands and checks result formats.
For Best of N, supply validated worktree paths by task ID in `worktrees`;
use null to exclude a candidate. See the
[gate and resume details](../../README.md#t3-code).
