import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const directory = fileURLToPath(new URL("../..", import.meta.url));
const run = new Function("tools", "args", "state", readFileSync(new URL("./run.js", import.meta.url), "utf8"));
const request = "  Keep {previous}\r\n最後 🙂\n  ";
const models = ["a/one", "b/two"];
const targets = Object.fromEntries(models.map((name) => {
  const [providerInstanceId, model] = name.split("/");
  return [name, { providerInstanceId, model }];
}));
const clear = { status: "clear", findings: "" };

function fixture({ check = () => ({ exit_code: 0, output: "" }), reject } = {}) {
  const calls = [], reads = [], commands = [], results = new Map(), store = new Map();
  const tools = {
    read: async ({ path }) => readFileSync(path, "utf8"),
    mcp__t3_code__delegate_task: async (call) => {
      const taskId = `task-${calls.push(call)}`;
      if (taskId === reject) throw new Error("launch failed");
      return { structuredContent: { taskId, link: `link-${taskId}`, next: "Wait" } };
    },
    mcp__t3_code__task_status: async ({ taskId }) => {
      reads.push(taskId);
      assert.ok(results.has(taskId), `unexpected status read: ${taskId}`);
      return { structuredContent: { workState: "result_available", status: "completed", summary: results.get(taskId) } };
    },
    bash: async ({ command }) => { commands.push(command); return check(command); },
  };
  const state = { store: (k, v) => store.set(k, JSON.stringify(v)), load: (k) => store.has(k) ? JSON.parse(store.get(k)) : undefined };
  const invoke = (args) => run(tools, { directory, runId: "test", ...args }, state);
  const start = (recipe, inputs = {}, options = {}) => invoke({ recipe, inputs: { request, ...inputs }, targets, ...options });
  const resume = (answers = {}, worktrees) => {
    for (const [key, output] of Object.entries(answers)) results.set(key, typeof output === "string" ? output : JSON.stringify(output));
    return invoke({ action: "resume", completed: Object.keys(answers), worktrees });
  };
  return { calls, reads, commands, start, resume };
}

test("the T3 runner uses the shared Builder–Verifier recipe", async () => {
  const { start, resume, calls, reads } = fixture();
  const inputs = { scope: "Pagination and tests" };
  const first = await start("builder-verifier", inputs);
  assert.equal(first.status, "waiting");
  assert.deepEqual(await start("builder-verifier", inputs), first);
  assert.deepEqual(reads, []);
  await resume({ "task-1": { status: "implemented", evidence: "builder-only evidence" } });
  assert.deepEqual(calls.map((c) => c.role), ["implementation", "review"]);
  assert.ok(!calls[1].task.includes("builder-only evidence"));
  const done = await resume({ "task-2": { status: "clear", evidence: "checked both pages" } });
  assert.equal(done.result.status, "clear");
});

test("a bad build verdict blocks verification and snapshot-only review skips the writer", async () => {
  const build = fixture();
  await build.start("builder-verifier", { scope: "Pagination only" });
  const blocked = await build.resume({ "task-1": { status: "clear", evidence: "Wrong role's verdict" } });
  assert.equal(blocked.result.status, "blocked");
  assert.equal(blocked.result.phase, "build");
  assert.equal(build.calls.length, 1);

  const review = fixture();
  await review.start("builder-verifier", { snapshot: "commit abc" });
  assert.deepEqual(review.calls.map(call => call.role), ["review"]);
  assert.match(review.calls[0].task, /Inspect this change: commit abc/);
});

test("lanes isolate writers, keep partial results, and never poll or relaunch siblings", async () => {
  const { start, resume, calls, reads } = fixture();
  const lanes = [
    { name: "client", scope: "ui/", task: "Build", check: "UI tests" },
    { name: "docs", readOnly: true, task: "Check docs", check: "Compare schema" },
  ];
  const batch = await start("parallel-lanes", { lanes });
  assert.deepEqual(calls.map((c) => c.isolation), ["worktree", "shared"]);
  assert.match(calls[1].task, /Read only. Do not edit files\./);
  assert.deepEqual(reads, []);
  assert.deepEqual(await start("parallel-lanes", { lanes }), batch);
  const partial = await resume({ "task-2": { status: "ready", evidence: "schema matches" } });
  assert.deepEqual(partial.pending.map((p) => p.taskId), ["task-1"]);
  const done = await resume({ "task-1": { status: "ready", evidence: "tests passed" } });
  assert.equal(done.result.status, "ready");
  assert.equal(calls.length, 2);
  assert.deepEqual(await resume(), done);
  assert.deepEqual(reads, ["task-2", "task-1"]);
});

test("scratch is assigned per lane without changing its role, model, or checkout", async () => {
  for (const useDefault of [false, true]) {
    let next = 0;
    const dirs = ["/tmp/orchestration-lane.aaaaaaaaaa", "/tmp/orchestration-lane.bbbbbbbbbb"];
    const { start, resume, calls, commands } = fixture({ check: () => ({ exit_code: 0, output: dirs[next++] }) });
    const target = { ...targets["b/two"], options: { thinking: "medium" } };
    const lanes = [
      { name: "report", scratchArtifacts: true, task: "Save report.md" },
      { name: "screenshots", ...(useDefault ? {} : { scratchArtifacts: true }), task: "Save UI screenshot" },
      { name: "check", ...(useDefault ? { scratchArtifacts: false } : {}), task: "Return a price" },
    ].map(lane => ({ ...lane, readOnly: true, check: "Verify sources" }));
    const batch = await start("parallel-lanes", { lanes }, { target, scratchArtifacts: useDefault });
    for (const [i, lane] of lanes.entries()) {
      const call = calls.find(candidate => candidate.title === lane.name);
      assert.equal(call.role, "review");
      assert.equal(call.isolation, "shared");
      assert.deepEqual(call.target, target);
      assert.deepEqual(dirs.filter(dir => call.task.includes(dir)), i < 2 ? [dirs[i]] : []);
      if (i < 2) assert.match(call.task, /Treat the project and other lanes as read-only/);
      else assert.match(call.task, /Read only. Do not edit files\./);
    }
    const answer = { status: "ready", evidence: "verified" };
    const done = await resume(Object.fromEntries(batch.pending.map(({ taskId }) => [taskId, answer])));
    assert.deepEqual(done.result.lanes.map(lane => lane.artifactPaths), [[dirs[0]], [dirs[1]], []]);
    assert.equal(commands.length, 2);
  }
});

test("scratch options on project-writing lanes or with non-boolean values fail before dispatch", async () => {
  const { start, calls, commands } = fixture();
  const reader = { name: "reader", readOnly: true, task: "Research", check: "Verify sources" };
  const writer = { name: "writer", task: "Implement", check: "Test", scope: "src/" };
  await assert.rejects(start("parallel-lanes", { lanes: [reader, { ...writer, scratchArtifacts: true }] }), /boolean on a read-only lane/);
  await assert.rejects(start("parallel-lanes", { lanes: [writer, { ...reader, scratchArtifacts: "yes" }] }), /boolean on a read-only lane/);
  assert.equal(calls.length, 0);
  assert.equal(commands.length, 0);
});

test("failed scratch allocation does not start a delegate with an invalid directory", async () => {
  const { start, calls } = fixture({ check: () => ({ exit_code: 0, output: "/tmp/not-an-assignment" }) });
  const lanes = ["one", "two"].map(name => ({ name, readOnly: true, task: "Research", check: "Verify sources" }));
  const outcome = await start("parallel-lanes", { lanes }, { scratchArtifacts: true });
  assert.equal(outcome.result.status, "blocked");
  assert.equal(calls.length, 0);
  assert.ok(outcome.result.lanes.every(lane => /Could not allocate/.test(lane.evidence)));
});

test("parallel lanes forward a runtime target and its options to every child", async () => {
  const lanes = [
    { name: "one", readOnly: true, task: "Research one", check: "Verify sources" },
    { name: "two", readOnly: true, task: "Research two", check: "Verify sources" },
  ];
  const { start, calls } = fixture();
  const target = { ...targets["b/two"], options: { thinking: "medium" } };
  await start("parallel-lanes", { lanes }, { target });
  assert.deepEqual(calls.map((call) => call.target), [target, target]);
});

test("misplaced or invalid T3 model settings fail before launching children", async () => {
  const lanes = [
    { name: "one", readOnly: true, task: "Research one", check: "Verify sources" },
    { name: "two", readOnly: true, task: "Research two", check: "Verify sources" },
  ];
  const { start, calls } = fixture();
  for (const [key, value] of [["targets", targets], ["target", targets["b/two"]]]) {
    await assert.rejects(start("parallel-lanes", { lanes, [key]: value }), /alongside inputs/);
  }
  await assert.rejects(start("parallel-lanes", { lanes: [{ ...lanes[0], model: "b/two" }, lanes[1]] }), /one top-level target/);
  await assert.rejects(start("parallel-lanes", { lanes }, { target: { model: "two" } }), /requires a providerInstanceId and model/);
  assert.equal(calls.length, 0);
});

test("specialists preserve a failed launch and reject invalid reports", async () => {
  const { start, resume } = fixture({ reject: "task-2" });
  const first = await start("specialist-reviewers", { snapshot: "patch 1" });
  assert.equal(first.failures.length, 1);
  const done = await resume({ "task-1": clear, "task-3": { status: "fixes-needed", findings: "" } });
  assert.equal(done.result.status, "blocked");
  assert.deepEqual(done.result.reviews.map((r) => r.status), ["clear", "blocked", "blocked"]);
});

test("verbatim keeps the exact text, paths, and single read-only delegate", async () => {
  const { start, resume, calls } = fixture();
  await start("verbatim", { agent: "reviewer", attachmentPaths: ["a b.md"] });
  assert.equal(calls[0].role, "review");
  assert.ok(calls[0].task.includes(`Original request begins:\n${request}\nOriginal request ends.`));
  assert.ok(calls[0].task.includes('["a b.md"]'));
  assert.equal((await resume({ "task-1": "report" })).result.output, "report");
});

test("Best of N scores only parent-approved paths, not claims, and uses stable tie-breaking", async () => {
  const { start, resume, calls, commands } = fixture({ check: () => ({ exit_code: 0, output: '{"eligible":true,"score":3}' }) });
  await start("best-of-n", { command: "trusted-eval", attempts: 3 });
  assert.ok(calls.every((c) => c.isolation === "worktree"));
  const waiting = await resume({ "task-1": "score 1", "task-2": "score 100", "task-3": "cd /untrusted" });
  assert.equal(commands.length, 0);
  assert.ok(waiting.pending.every((p) => p.needsWorktreeApproval));
  const result = await resume({}, { "task-1": "/tmp/a b", "task-2": "/tmp/c", "task-3": null });
  assert.equal(result.result.winner.key, "candidate-1");
  assert.equal(result.result.candidates[2].eligible, false);
  assert.equal(commands.length, 2);
  assert.match(commands[0], /cd -- '\/tmp\/a b'/);
  await resume();
  assert.equal(commands.length, 2);
});

test("invalid and failed host grades cannot select a winner", async () => {
  const { start, resume } = fixture({ check: (command) => command.includes("/tmp/a")
    ? { exit_code: 1, output: '{"eligible":true,"score":10}' }
    : { exit_code: 0, output: '{"eligible":true,"score":"10"}' } });
  await start("best-of-n", { command: "trusted-eval", attempts: 2 });
  const done = await resume({ "task-1": "done", "task-2": "done" }, { "task-1": "/tmp/a", "task-2": "/tmp/b" });
  assert.equal(done.result.status, "no-eligible-candidate");
});

test("council validates targets first and stops at a tie without writing", async () => {
  const { start, resume, calls } = fixture();
  await assert.rejects(start("council", { models }, { targets: { "a/one": targets["a/one"] } }), /Missing T3 target/);
  assert.equal(calls.length, 0);
  await start("council", { models });
  await resume({ "task-1": "Design A", "task-2": "Design B" });
  assert.deepEqual(calls.map((c) => c.target.model), ["one", "two", "one", "two"]);
  assert.ok(calls[2].task.includes("Design B") && !calls[2].task.includes("b/two"));
  const done = await resume({ "task-3": { A: 5, B: 8 }, "task-4": { A: 8, B: 5 } });
  assert.equal(done.result.status, "decision-required");
  assert.equal(calls.length, 4);
});

test("Super Team gates the writer, verifies separately, then fans out and honors the cap", async () => {
  for (const exit_code of [0, 1]) {
    const { start, resume, calls, commands } = fixture({ check: () => ({ exit_code, output: "" }) });
    await start("council", { models, verifyCommand: "npm test", maxRounds: 1 });
    await resume({ "task-1": "Design A", "task-2": "Design B" });
    await resume({ "task-3": { A: 8, B: 4 }, "task-4": { A: 8, B: 5 } });
    const verified = await resume({ "task-5": { status: "implemented", evidence: "changed file" } });
    assert.deepEqual(commands, ["npm test"]);
    if (exit_code) {
      assert.equal(verified.result.status, "blocked");
      assert.equal(calls.length, 5);
      continue;
    }
    assert.equal(verified.pending[0].key, "verify-1");
    await resume({ "task-6": clear });
    assert.equal(calls.length, 9);
    const done = await resume({ "task-7": clear, "task-8": clear, "task-9": { status: "fixes-needed", findings: "test gap" } });
    assert.equal(done.result.status, "review-limit-reached");
    assert.deepEqual(commands, ["npm test"]);
  }
});
