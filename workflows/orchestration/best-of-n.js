// Run as a file-backed pi-subagents workflow; see README.md for the scorer contract.
const { request, command, attempts = 3, model } = args;
if (typeof request !== "string" || !request.trim()) throw new Error("Provide the original request in args.request.");
if (typeof command !== "string" || !command.trim()) throw new Error("Provide a trusted evaluator command in args.command.");
if (!Number.isInteger(attempts) || attempts < 2 || attempts > 8) throw new Error("args.attempts must be an integer from 2 to 8.");

const gate = {
  command,
  output: "json",
  schema: {
    type: "object",
    properties: { eligible: { type: "boolean" }, score: { type: "number" } },
    required: ["eligible", "score"],
    additionalProperties: false,
  },
};
const children = await runs.all(Array.from({ length: attempts }, (_, i) => ({
  key: `candidate-${i + 1}`,
  label: `Build and score candidate ${i + 1}`,
  agent: "worker",
  ...(model === undefined ? {} : { model }),
  context: "fresh",
  worktree: true,
  gate,
  task: [
    "Implement the exact request in this isolated worktree. Do not commit, publish, or modify the evaluator.",
    "Original request begins:", request, "Original request ends.",
  ].join("\n"),
})));

const candidates = children.map((result) => {
  const grade = result.structuredOutput;
  const scored = result.ok && typeof grade?.eligible === "boolean" && Number.isFinite(grade.score);
  return {
    key: result.key,
    runId: result.runId ?? null,
    artifactPaths: result.artifactPaths,
    score: scored ? grade.score : null,
    eligible: Boolean(scored && grade.eligible),
    error: result.error ?? null,
  };
});
const winner = candidates.filter((candidate) => candidate.eligible).sort((a, b) => b.score - a.score)[0];
return { status: winner ? "selected" : "no-eligible-candidate", winner: winner ?? null, candidates };
