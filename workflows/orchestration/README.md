# Orchestration recipes

Shared workflow logic lives in [`recipes/`](recipes/). Host-specific entry points and instructions live in [`runners/`](runners/): [Pi](runners/pi/README.md) uses `pi-subagents` or the Pi CLI fallback, [T3 Code](#t3-code) uses `delegate_task`, and [Codex](#codex) and [OpenCode](#opencode) use native subagents for the supported subset. The examples use the `subagent` API from v0.90.0, pinned by `sync-pi.py`. Replace `/path/to/workspace-stack` with this checkout and set `cwd` to the target repository. To validate without launching children, call `subagent({ action: "validate", workflow: "/path/to/recipe.js" })`.

If you upgrade to a version that exposes a separate workflow tool, use `subagent_workflow({ file: "/path/to/recipe.js", args, cwd })` instead.

## Builder–Verifier

Use `builder-verifier.js` in Pi with `args: { request, scope }`. `scope` is
what the builder may edit and which checks it should run. To independently
verify existing work, pass `args: { request, snapshot }` instead, where
`snapshot` identifies the checkout, commit, or patch and how to access it.
Run in the target repository. Keep the shared checkout free of other writers
while agents are running. The recipe stops after one verification verdict; no
fixes or commits are automatic. All runners use the single
[`recipes/builder-verifier.js`](recipes/builder-verifier.js) recipe.

## Parallel lanes

Use `parallel-lanes.js` with these inputs:

```js
{
  request: "Implement the agreed pagination contract.",
  lanes: [
    { name: "server", task: "Implement the API", scope: "api/", check: "API tests" },
    { name: "client", task: "Consume the API", scope: "ui/", check: "UI tests" },
    { name: "audit", task: "Identify API consumers", readOnly: true, check: "List call sites" },
  ],
}
```

Agree on interfaces and disjoint write scopes before dispatch. Each writer
gets an isolated worktree. Readers share the parent checkout. A `ready` result
means all lanes supplied evidence; the parent still reconciles their changes
and tests the combined result. Never integrate a blocked lane automatically.

## Specialist reviewers

Use `specialist-reviewers.js` with `{ request, snapshot }`. Give reviewers the
same frozen diff, accessible commit, or checkout. Optionally set `angles`
to two or more distinct questions. The recipe reports each verdict; a blocked
review takes priority over fixes, and all reviewers must clear the snapshot
for a pass. The parent reconciles duplicates and disputed findings.

## Best of N with automated evaluation

```js
subagent({
  workflow: "/path/to/workspace-stack/workflows/orchestration/recipes/best-of-n.js",
  cwd: "/src/my-project",
  async: true,
  args: {
    request: "Reduce parse time without changing the public API.",
    attempts: 4,
    command: "node /src/trusted-evals/score-parser.mjs",
  },
});
```

Start from a clean Git checkout. All candidates start in separate worktrees from the same base. The host runs the same evaluator in each candidate's worktree. On exit 0, the evaluator must print one JSON object, for example `{"eligible":true,"score":92.5}`. Return `eligible: false` for a valid evaluation that failed a mandatory criterion. A failed run, invalid evaluator output, or ineligible score cannot win. Higher scores are better; ties go to the earlier candidate. `attempts` can be 2–8 and defaults to 3; `model` optionally pins all attempts to one model.

Use an evaluator you trust and keep its scoring code and fixtures outside candidate edit scope. The recipe reports the winning key, scores, and available artifact paths. Inspect the selected candidate's worktree handoff and patch before applying it; the recipe doesn't apply a patch or discard alternatives.

## Blind council

```js
subagent({
  workflow: "/path/to/workspace-stack/workflows/orchestration/recipes/council.js",
  cwd: "/src/my-project",
  async: true,
  args: {
    request: "Propose a cache design for the parser and explain invalidation tradeoffs.",
    models: ["provider-a/model-a", "provider-b/model-b", "provider-c/model-c"],
  },
});
```

Supply 2–4 distinct model IDs from your Pi registry. Prefer models from different families. Fresh read-only agents independently draft designs. A separate panel of fresh sessions scores the designs under neutral IDs; it doesn't receive proposer metadata, run IDs, or the proposal transcripts. The designs are shown in rotated order. Proposers are asked not to identify themselves; the recipe cannot prevent attribution from being inferred from the proposal text. All judges must submit valid ballots. The highest total wins; ties are returned to the parent for a decision.

## Super-team loop

Use `council.js` with an **implementation request** and add `verifyCommand: "npm test"` to `args`. This opts into edits in `cwd`; without `verifyCommand` the recipe is read-only. Run it in a dedicated clean checkout, with no other writers. The loop selects a design, runs one builder with a host-side verification gate, then runs a fresh verifier against the original request and three focused read-only reviewers. Fix rounds run only for actionable findings and go through the same checks. `maxRounds` counts review rounds including the initial one; it defaults to 2 and accepts 1–3. A tie, failed gate, blocked review, or exhausted round cap stops the loop. No changes are committed or published. Inspect the diff and evidence before accepting the result.

## Verbatim handoff

```js
subagent({
  workflow: "/path/to/workspace-stack/workflows/orchestration/recipes/verbatim.js",
  cwd: "/src/my-project",
  args: {
    agent: "reviewer",
    request: originalUserText,
    attachmentPaths: ["/path/to/request-notes.md"],
  },
});
```

Set `originalUserText` to the exact request, not a coordinator's summary. The script adds a separate envelope without rewriting the supplied string, including line breaks, whitespace, and literal placeholders. Attachments are explicit file paths and must already be readable by the child; chat attachments and audio are not fetched or forwarded automatically. Pass the paths to files or transcripts the child can read. Workflow arguments are retained in run evidence, so don't put secrets in them.

## Pi without `pi-subagents`

The [Pi CLI fallback](runners/pi/README.md#without-pi-subagents) runs each
assignment in a separate non-interactive Pi process. It uses the same shared
recipes for Builder–Verifier, read-only parallel lanes, specialist reviews,
and verbatim handoff. It does not provide worktree isolation, host scoring,
or exact model pins.

## T3 Code

Use [the T3 runner's Codemode invocation](runners/t3/README.md).
The adapter provides the two operations the recipes use, `runs.run` and
`runs.all`. Every key maps to a fresh T3 delegate. The adapter saves each
receipt, stops at an unfinished batch, and replays the recipe against saved
results on resume. Keep the trusted scripts unchanged throughout a run.

For example, pass one of these argument objects to the adapter at a time:

```js
// Start once, after the thread's capability check.
{ directory, runId: "cache-1", recipe: "council", inputs: { request, models }, targets }
// Resume after one or more completion notifications, not on a timer.
{ directory, runId: "cache-1", action: "resume", completed: ["task-id-from-notification"] }
```

- Run in the target project. Resolve every explicit model via the T3 catalog:
  `targets` maps each exact model ID to `{providerInstanceId, model}`.
  Optional `target` applies to unpinned children. Only local targets are supported.
  Handoff roles map from `worker`, `reviewer`, or `researcher`.
- A waiting response contains pending receipts and any launch failures.
  Follow each child's `next`. Supply only IDs for which T3 has notified completion.
  A finished response contains `result` and child links. Never resubmit the
  original request as a new run to advance it.
- Best of N waits for the parent to confirm each candidate's isolated checkout.
  Check the path against the actual worktree handoff, not just the child's
  text. Resume with `worktrees: { "task-id": "/verified/path" }` or use
  `null` for an unavailable checkout. The adapter runs the trusted scorer there;
  it never accepts a child-reported score. Super Team runs `verifyCommand` in
  the parent checkout after each successful writer. Only supply commands
  authorized for the project. A nonzero exit, invalid grade, or truncated
  result cannot pass.
- Use a unique ID in the same session. Codemode persists inputs and summaries,
  so omit secrets and keep evidence short. Large artifacts belong in files.
  If a run is interrupted before a checkpoint, inspect child threads and host
  checks before retrying. Do not assume interrupted actions were rolled back.

For recipes, use [`runners/t3/run.js`](runners/t3/run.js). The older standalone
batch helper lives at [`runners/t3/launch.js`](runners/t3/launch.js).

## Codex

Symlink the skill into Codex's skill directory, keeping the checkout in place:

```sh
mkdir -p ~/.agents/skills
ln -s /absolute/workspace-stack/skills/orchestration ~/.agents/skills/orchestration
```

In a Codex session, invoke `$orchestration` and ask for a supported pattern,
such as an independent check of a specific commit. The
[Codex runner](runners/codex/README.md) uses Node.js to
evaluate the recipe and return its next batch. The parent launches fresh native
subagents and passes their receipts back to the recipe. No Pi plugin is needed.

Builder–Verifier, read-only parallel lanes, specialist reviewers, and verbatim
handoff are supported. Writing lanes, Best of N, Council, and Super Team are
blocked before dispatch. Codex subagents inherit the parent sandbox, so a
review-only role is a task instruction, not a permission boundary.

## OpenCode

OpenCode discovers `$HOME/.agents/skills/orchestration`, so the symlink in the
[Codex setup](#codex) also installs the skill for OpenCode. Ask OpenCode to load
the orchestration skill and use its OpenCode runner. The
[OpenCode runner](runners/opencode/README.md) dispatches through `task` in
OpenCode 1.19.3 or `subagent` when a newer session exposes that tool.

OpenCode and Codex share the receipt runner and support the same recipe subset.
Writing lanes, Best of N, Council, and Super Team are blocked before dispatch.

## Tests

From the `workspace-stack` root:

```sh
node --experimental-strip-types --test workflows/orchestration/recipes/recipes.test.ts workflows/orchestration/runners/*/*.test.mjs
```

The tests run the recipes in the installed Pi workflow sandbox with simulated child results. The T3 tests exercise the resumable adapter against stubs. The Codex and OpenCode tests exercise dispatch and receipt replay, including the CLIs, without launching native subagents. The Pi fallback tests use a fake `pi` executable. These tests do not call models or run evaluator commands. Set `PI_SUBAGENTS_DIR` if the compiled package isn't under the Pi agent directory's `npm/node_modules`.
