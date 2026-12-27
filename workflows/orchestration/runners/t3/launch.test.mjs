import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const run = new Function("tools", "args", readFileSync(new URL("./launch.js", import.meta.url), "utf8"));
const request = "  Preserve {placeholder}.\r\n最後 🙂\n  ";

function fixture(launch = (_, i) => ({ structuredContent: { taskId: `task-${i}`, link: `link-${i}`, status: "queued", next: "Wait", unused: "large output" } })) {
  const calls = [];
  return {
    calls,
    run: (stage, args = {}) => run({ mcp__t3_code__delegate_task: (call) => launch(call, calls.push(call)) }, { request, runId: "run-1", stage, ...args }),
  };
}

test("uses distinct async worktrees and compact receipts for candidates", async () => {
  const { calls, run } = fixture();
  const result = await run("candidates", { scope: "Do not edit /eval." });
  assert.equal(calls.length, 3);
  for (const [i, call] of calls.entries()) {
    assert.equal(call.clientRequestId, `run-1:candidates:${i + 1}`);
    assert.equal(call.mode, "async");
    assert.equal(call.isolation, "worktree");
    assert.ok(call.task.endsWith(`\n${request}\nOriginal request ends.`));
  }
  assert.deepEqual(result[0], { title: "Candidate 1", taskId: "task-1", link: "link-1", status: "queued", next: "Wait" });
});

test("keeps accepted launches when another review fails", async () => {
  const { calls, run } = fixture((_, i) => {
    if (i === 2) throw new Error("unavailable");
    return { structuredContent: { taskId: `review-${i}` } };
  });
  const result = await run("reviews", { snapshot: "commit abc" });
  assert.equal(calls.length, 3);
  assert.ok(calls.every(({ task, role }) => role === "review" && task.includes("Do not edit")));
  assert.deepEqual(result.map(({ taskId }) => taskId), ["review-1", undefined, "review-3"]);
  assert.match(result[1].error, /unavailable/);
});

test("validates stage inputs before launching", async () => {
  const { calls, run } = fixture();
  await assert.rejects(run("verify"), /snapshot/);
  await assert.rejects(run("candidates", { attempts: 0 }), /2–8/);
  await assert.rejects(run("handoff", { role: "invalid" }), /Invalid handoff role/);
  assert.deepEqual(calls, []);
});
