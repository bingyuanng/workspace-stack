# Orchestration recipes

These standalone scripts use the stock `pi-subagents` workflow runner; no fork or changes to the Pi setup are needed. The examples use the `subagent` API from v0.90.0, pinned by `sync-pi.py`. Replace `/path/to/workspace-stack` with this checkout and set `cwd` to the target repository. To validate without launching children, call `subagent({ action: "validate", workflow: "/path/to/recipe.js" })`.

If you upgrade to a version that exposes a separate workflow tool, use `subagent_workflow({ file: "/path/to/recipe.js", args, cwd })` instead.

## Best of N with automated evaluation

```js
subagent({
  workflow: "/path/to/workspace-stack/workflows/orchestration/best-of-n.js",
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
  workflow: "/path/to/workspace-stack/workflows/orchestration/council.js",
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
  workflow: "/path/to/workspace-stack/workflows/orchestration/verbatim.js",
  cwd: "/src/my-project",
  args: {
    agent: "reviewer",
    request: originalUserText,
    attachmentPaths: ["/path/to/request-notes.md"],
  },
});
```

Set `originalUserText` to the exact request, not a coordinator's summary. The script adds a separate envelope without rewriting the supplied string, including line breaks, whitespace, and literal placeholders. Attachments are explicit file paths and must already be readable by the child; chat attachments and audio are not fetched or forwarded automatically. Pass the paths to files or transcripts the child can read. Workflow arguments are retained in run evidence, so don't put secrets in them.

## Tests

From the `workspace-stack` root:

```sh
node --experimental-strip-types --test workflows/orchestration/recipes.test.ts
```

The tests run the recipes in the installed workflow sandbox with simulated child results. They don't call models or run evaluator commands. Set `PI_SUBAGENTS_DIR` if the compiled package isn't under the Pi agent directory's `npm/node_modules`.
