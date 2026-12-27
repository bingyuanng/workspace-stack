import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const agentDir = process.env.PI_CODING_AGENT_DIR ?? resolve(homedir(), ".pi/agent");
const packageDir = process.env.PI_SUBAGENTS_DIR ?? resolve(agentDir, "npm/node_modules/pi-subagents");
const { runWorkflowScript, validateWorkflowScript } = await import(pathToFileURL(resolve(packageDir, "src/workflows/scripted-workflow.js")).href);

type WorkflowScriptChildResult = {
	key: string;
	ok: boolean;
	output: string;
	runId: string;
	artifactPaths: string[];
	structuredOutput?: unknown;
	error?: string;
};

function runExample(name: string, args: Record<string, unknown>, launch: (key: string, params: Record<string, unknown>) => Partial<WorkflowScriptChildResult>) {
	const script = readFileSync(new URL(`./${name}.js`, import.meta.url), "utf8");
	assert.deepEqual(validateWorkflowScript(script).errors, []);
	const result = (key: string) => ({ key, ok: true, output: "", runId: `run-${key}`, artifactPaths: [] });
	return runWorkflowScript({
		script,
		args,
		launch: async (key, params) => ({ ...result(key), ...launch(key, params) }),
		status: async (key) => result(key),
	});
}

const request = "  Preserve \"this\" exactly.\r\n{previous}\n最後 🙂\n  ";
const models = ["provider-a/model-a", "provider-b/model-b", "provider-c/model-c"];

test("the shared Builder–Verifier recipe runs separate fresh Pi agents in order", async () => {
	const order: string[] = [];
	const { value } = await runExample("builder-verifier", { request, scope: "Pagination only" }, (key, params) => {
		order.push(key);
		assert.equal(params.context, "fresh");
		assert.ok(String(params.task).includes(request));
		assert.equal(params.agent, key === "build" ? "worker" : "reviewer");
		assert.ok(!String(params.task).includes("builder-only evidence"));
		return { structuredOutput: key === "build"
			? { status: "implemented", evidence: "builder-only evidence" }
			: { status: "clear", evidence: "Checked pagination boundaries" } };
	});
	assert.deepEqual(order, ["build", "verify"]);
	assert.deepEqual(value, { status: "clear", phase: "verify", evidence: "Checked pagination boundaries" });
});

test("Pi Builder–Verifier fails closed and can verify an existing snapshot without a writer", async () => {
	const built: string[] = [];
	const { value } = await runExample("builder-verifier", { request, scope: "Pagination only" }, (key) => {
		built.push(key);
		return { structuredOutput: { status: "implemented", evidence: " " } };
	});
	assert.deepEqual(built, ["build"]);
	assert.partialDeepStrictEqual(value, { status: "blocked", phase: "build" });

	const existing = await runExample("builder-verifier", { request, snapshot: "commit abc" }, (key, params) => {
		assert.equal(key, "verify");
		assert.match(String(params.task), /commit abc/);
		return { structuredOutput: { status: "fixes-needed", evidence: "Duplicate row at page boundary" } };
	});
	assert.partialDeepStrictEqual(existing.value, { status: "fixes-needed", phase: "verify" });
});

test("parallel lanes isolate writers and require evidence from every lane", async () => {
	const lanes = [
		{ name: "client", scope: "ui/", task: "Build", check: "UI tests" },
		{ name: "docs", readOnly: true, task: "Check docs", check: "Compare schema" },
	];
	const { value } = await runExample("parallel-lanes", { request, lanes }, (key, params) => {
		assert.equal(params.context, "fresh");
		assert.equal(params.worktree, key === "lane-1");
		assert.equal(params.agent, key === "lane-1" ? "worker" : "reviewer");
		return { structuredOutput: { status: "ready", evidence: key === "lane-1" ? "UI tests passed" : "" } };
	});
	assert.partialDeepStrictEqual(value, { status: "blocked" });
});

test("specialist reviewers inspect the same snapshot and preserve actionable findings", async () => {
	const { value, children } = await runExample("specialist-reviewers", { request, snapshot: "commit abc" }, (key, params) => {
		assert.equal(params.context, "fresh");
		assert.equal(params.agent, "reviewer");
		assert.match(String(params.task), /commit abc/);
		return { structuredOutput: key === "review-2" ? { status: "fixes-needed", findings: "missing test" } : { status: "clear", findings: "" } };
	});
	assert.equal(children.length, 3);
	assert.partialDeepStrictEqual(value, { status: "fixes-needed" });
});

test("best of N scores isolated copies against one host evaluator and excludes failed or ineligible attempts", async () => {
	const { value } = await runExample("best-of-n", { request, command: "score", attempts: 5 }, (key, params) => {
		assert.equal(params.worktree, true);
		assert.equal(params.context, "fresh");
		assert.match(String(params.task), /Original request begins:/);
		assert.ok(String(params.task).includes(request));
		assert.equal((params.gate as { command: string }).command, "score");
		const i = Number(key.at(-1));
		return { ok: i !== 2, structuredOutput: { eligible: i !== 3, score: i === 2 || i === 3 ? 100 : i === 1 ? 0 : 10 }, artifactPaths: [`${key}.json`] };
	});
	assert.partialDeepStrictEqual(value, { status: "selected", winner: { key: "candidate-4", score: 10, artifactPaths: ["candidate-4.json"] } });
});

test("best of N does not name a winner without valid passing evidence", async () => {
	const { value } = await runExample("best-of-n", { request, command: "score" }, () => ({ structuredOutput: { eligible: true, score: "99" } }));
	assert.partialDeepStrictEqual(value, { status: "no-eligible-candidate", winner: null });
});

function ballot(key: string, params: Record<string, unknown>, scores = { A: 4, B: 9, C: 6 }): Partial<WorkflowScriptChildResult> {
	const id = key.at(-1)!;
	const index = "ABC".indexOf(id);
	assert.equal(params.context, "fresh");
	assert.equal(params.model, models[index]);
	if (key.startsWith("proposal-")) return { output: `Design ${id}` };
	assert.match(key, /^judge-/);
	const prompt = String(params.task);
	for (const model of models) assert.ok(!prompt.includes(model));
	assert.ok(prompt.includes(request));
	assert.match(prompt, new RegExp(`Anonymized proposals: \\[\\{"id":"${id}"`));
	assert.ok(prompt.includes("Design A") && prompt.includes("Design B") && prompt.includes("Design C"));
	return { structuredOutput: scores };
}

test("blind council uses independent proposals and fresh judges without passing attribution", async () => {
	const { value } = await runExample("council", { request, models }, ballot);
	assert.partialDeepStrictEqual(value, { status: "selected", council: { winner: { id: "B", total: 27 }, design: "Design B" } });
});

test("a tie or invalid ballot stops before the implementation stage", async () => {
	for (const [scores, status] of [[{ A: 9, B: 9, C: 1 }, "decision-required"], [{ A: 9, B: 9, C: 11 }, "blocked"]] as const) {
		const { value, children } = await runExample("council", { request, models, verifyCommand: "test" }, (key, params) => ballot(key, params, scores));
		assert.partialDeepStrictEqual(value, { status });
		assert.equal(children.length, 6);
	}
});

test("super-team loop runs one writer at a time, reverifies fixes, and stops at the round cap", async () => {
	for (const [maxRounds, status] of [[1, "review-limit-reached"], [2, "reviewed"]] as const) {
		const order: string[] = [];
		const { value } = await runExample("council", { request, models, verifyCommand: "test", maxRounds }, (key, params) => {
			if (/^(proposal|judge)-/.test(key)) return ballot(key, params);
			order.push(key);
			if (key.startsWith("worker-")) {
				assert.equal(params.gate, "test");
				assert.ok(String(params.task).includes("Design B"));
				if (key === "worker-2") assert.ok(String(params.task).includes("Missing boundary test"));
				return { structuredOutput: { status: "implemented", evidence: "Changed src and tests" } };
			}
			assert.equal(params.context, "fresh");
			assert.equal(params.agent, "reviewer");
			return { structuredOutput: key === "tests-1" ? { status: "fixes-needed", findings: "Missing boundary test" } : { status: "clear", findings: "" } };
		});
		assert.partialDeepStrictEqual(value, { status });
		assert.deepEqual(order.slice(0, 2), ["worker-1", "verify-1"]);
		assert.deepEqual(order.slice(2, 5).sort(), ["correctness-1", "simplicity-1", "tests-1"]);
		if (maxRounds === 2) assert.deepEqual(order.slice(5, 7), ["worker-2", "verify-2"]);
		else assert.equal(order.length, 5);
	}
});

test("super-team loop does not review after a failed implementation gate", async () => {
	const launchKeys: string[] = [];
	await assert.rejects(runExample("council", { request, models, verifyCommand: "test" }, (key, params) => {
		launchKeys.push(key);
		return key === "worker-1" ? { ok: false, error: "Verification gate failed" } : ballot(key, params);
	}), /Verification gate failed/);
	assert.equal(launchKeys.length, 7);
	assert.equal(launchKeys.at(-1), "worker-1");
});

test("verbatim handoff preserves whitespace, placeholders, and Unicode, and names attachments separately", async () => {
	await runExample("verbatim", { request, agent: "reviewer", attachmentPaths: ["notes with spaces.md"] }, (key, params) => {
		assert.equal(key, "handoff");
		assert.equal(params.agent, "reviewer");
		assert.equal(String(params.task).split("Original request begins:\n")[1].split("\nOriginal request ends.")[0], request);
		assert.ok(String(params.task).includes('["notes with spaces.md"]'));
		return {};
	});
});
