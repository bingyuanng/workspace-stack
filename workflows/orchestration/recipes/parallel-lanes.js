// The parent owns integration. Each writer starts at the same committed base.
const { request, lanes } = args;
const nonempty = (s) => typeof s === "string" && s.trim().length > 0;
if (!nonempty(request)) throw new Error("Provide the original request.");
if (!Array.isArray(lanes) || lanes.length < 2 || lanes.some((lane) =>
  !nonempty(lane?.name) || !nonempty(lane.task) || !nonempty(lane.check)
  || (lane.readOnly !== undefined && typeof lane.readOnly !== "boolean")
  || (!lane.readOnly && !nonempty(lane.scope)))) {
  throw new Error("Provide at least two lanes with name, task, check, and a write scope unless readOnly.");
}
if (lanes.some(lane => lane.scratchArtifacts !== undefined
  && (!lane.readOnly || typeof lane.scratchArtifacts !== "boolean"))) {
  throw new Error("scratchArtifacts must be a boolean on a read-only lane.");
}
if (args.t3ScratchArtifacts === undefined && lanes.some(lane => lane.scratchArtifacts === true)) {
  throw new Error("Scratch artifacts require the T3 runner.");
}
if (new Set(lanes.map((lane) => lane.name.trim())).size !== lanes.length) {
  throw new Error("Lane names must be distinct.");
}

const results = await runs.all(lanes.map((lane, i) => {
  const scratchArtifacts = lane.readOnly && (lane.scratchArtifacts ?? args.t3ScratchArtifacts) === true;
  const writeRule = !lane.readOnly
    ? `Edit only: ${lane.scope}. Return the worktree path and changed files.`
    : scratchArtifacts
      ? "Do not edit the project or other lanes' files. Write artifacts only in the scratch directory explicitly assigned by the runner. If none is assigned, do not write any files."
      : "Do not edit files.";
  return {
    key: `lane-${i + 1}`, label: lane.name, context: "fresh",
    agent: lane.readOnly ? "reviewer" : "worker", worktree: !lane.readOnly,
    ...(scratchArtifacts ? { scratchArtifacts: true } : {}),
    task: [
      writeRule,
      "Do not commit, publish, or launch agents. Stop on a conflicting dependency or ownership issue.",
      `Assignment: ${lane.task}`,
      `Acceptance check: ${lane.check}. Return concrete evidence or explain the blocker.`,
      "Original request begins:", request, "Original request ends.",
    ].join("\n"),
    outputSchema: {
      type: "object", required: ["status", "evidence"], additionalProperties: false,
      properties: { status: { enum: ["ready", "blocked"] }, evidence: { type: "string" } },
    },
  };
}));
const reports = results.map((result, i) => {
  const report = result.structuredOutput;
  const ready = result.ok && report?.status === "ready" && nonempty(report.evidence);
  return {
    name: lanes[i].name, status: ready ? "ready" : "blocked",
    evidence: report?.evidence ?? result.error ?? "", runId: result.runId, artifactPaths: result.artifactPaths,
  };
});
return { status: reports.every((r) => r.status === "ready") ? "ready" : "blocked", lanes: reports };
