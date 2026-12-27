// Shared recipe: run one builder if needed, then verify in a fresh session.
const { request, scope, snapshot } = args;
const hasText = (value) => typeof value === "string" && value.trim().length > 0;
if (!hasText(request)) throw new Error("Provide the original request.");
if (snapshot !== undefined && !hasText(snapshot)) throw new Error("Provide a readable snapshot or omit it.");
if (snapshot === undefined && !hasText(scope)) throw new Error("Provide the authorized write scope and checks.");

const original = `Original request begins:\n${request}\nOriginal request ends.`;
const buildStatuses = ["implemented", "blocked"];
const verifyStatuses = ["clear", "fixes-needed", "blocked"];
function ask(key, label, agent, statuses, brief) {
  const outputSchema = {
    type: "object",
    properties: { status: { enum: statuses }, evidence: { type: "string" } },
    required: ["status", "evidence"],
    additionalProperties: false,
  };
  const task = `${brief.join("\n")}\n\n${original}\n\nEnd with a JSON object containing only status (${statuses.join(" | ")}) and evidence (specific observations or blockers).`;
  return runs.run(key, { label, agent, context: "fresh", task, outputSchema });
}

function readVerdict(child, key, statuses) {
  const verdict = child.structuredOutput;
  if (!child.ok || !statuses.includes(verdict?.status) || !hasText(verdict?.evidence) || Object.keys(verdict).length !== 2) {
    return { status: "blocked", phase: key, evidence: "Child failed or did not return a valid verdict with evidence." };
  }
  return { status: verdict.status, phase: key, evidence: verdict.evidence };
}

if (snapshot === undefined) {
  const child = await ask("build", "Builder", "worker", buildStatuses, [
    `Authorized write scope and checks: ${scope}`,
    "Implement within scope in the shared checkout. Do not commit, publish, or launch agents. Report changed paths and checks run.",
  ]);
  const builder = readVerdict(child, "build", buildStatuses);
  if (builder.status !== "implemented") return builder;
}

const child = await ask("verify", "Independent verifier", "reviewer", verifyStatuses, [
  "Do not edit files, commit, publish, or launch agents. Inspect the actual change and test it against each original requirement.",
  snapshot === undefined ? "Inspect the current shared working tree, including staged and untracked files. Do not rely on the builder's report." : `Inspect this change: ${snapshot}`,
  "Report clear only when the required checks pass; report fixes-needed with concrete counterexamples, or blocked for missing evidence.",
]);
return readVerdict(child, "verify", verifyStatuses);
