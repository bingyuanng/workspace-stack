const { request, snapshot, angles = ["Correctness and regressions", "Tests and edge cases", "Simplicity and maintenance"] } = args;
const nonempty = (s) => typeof s === "string" && s.trim().length > 0;
if (!nonempty(request) || !nonempty(snapshot)) throw new Error("Provide the original request and a frozen snapshot.");
if (!Array.isArray(angles) || angles.length < 2 || !angles.every(nonempty)
    || new Set(angles.map((angle) => angle.trim().toLowerCase())).size !== angles.length) {
  throw new Error("Provide at least two distinct review angles.");
}

const results = await runs.all(angles.map((angle, i) => ({
  key: `review-${i + 1}`, label: angle, agent: "reviewer", context: "fresh",
  task: [
    "Do not edit files or launch agents. Inspect the actual change, including new files.",
    `Snapshot: ${snapshot}`,
    `Review only: ${angle}. For each issue give the location, triggering case, impact and evidence.`,
    "Return blocked with a reason if you cannot inspect the change. Return clear only if no actionable issues remain.",
    "Original request begins:", request, "Original request ends.",
  ].join("\n"),
  outputSchema: {
    type: "object", required: ["status", "findings"], additionalProperties: false,
    properties: { status: { enum: ["clear", "fixes-needed", "blocked"] }, findings: { type: "string" } },
  },
})));
const reviews = results.map((result, i) => {
  const review = result.structuredOutput;
  const valid = result.ok && (review?.status === "clear"
    || (review?.status === "fixes-needed" && nonempty(review.findings)));
  return { angle: angles[i], status: valid ? review.status : "blocked",
    findings: review?.findings ?? result.error ?? "", runId: result.runId };
});
const status = reviews.some((r) => r.status === "blocked") ? "blocked"
  : reviews.some((r) => r.status === "fixes-needed") ? "fixes-needed" : "clear";
return { status, reviews };
