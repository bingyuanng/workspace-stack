// Trusted Codemode source. Execute with (tools, args); do not run with Node.
return (async () => {
  const { stage, request, runId, target } = args;
  const requireText = (value, name) => {
    if (typeof value !== "string" || !value.trim()) throw new Error(`Missing ${name}`);
    return value;
  };
  requireText(request, "original request");
  requireText(runId, "unique runId");

  const original = `Original request begins:\n${request}\nOriginal request ends.`;
  const readOnly = "Do not edit files, commit, publish, or launch delegates.";
  const writer = "Do not commit, publish, or launch delegates. Return changed paths, check results, and blockers.";
  const job = (title, role, isolation, brief) => ({
    title, role, isolation, task: `${brief}\n\n${original}`,
  });
  const snapshot = () => requireText(args.snapshot, "snapshot (checkout, commit, or patch and access instructions)");

  let jobs;
  switch (stage) {
    case "build":
      jobs = [job("Builder", "implementation", "shared", `${writer}\nWrite scope and checks: ${requireText(args.scope, "scope")}`)];
      break;
    case "verify":
      jobs = [job("Independent verifier", "review", "shared", [readOnly,
        `Inspect the actual change: ${snapshot()}`,
        "Check it against each original requirement. Return clear, fixes-needed with concrete evidence, or blocked with a reason.",
      ].join("\n"))];
      break;
    case "candidates": {
      const { attempts = 3 } = args;
      if (!Number.isInteger(attempts) || attempts < 2 || attempts > 8) throw new Error("attempts must be 2–8");
      const scope = requireText(args.scope, "scope and protected evaluator location");
      jobs = Array.from({ length: attempts }, (_, i) => job(`Candidate ${i + 1}`, "implementation", "worktree", [writer,
        `Write scope: ${scope}`,
        "Do not edit the evaluator or fixtures. Return the worktree path. The parent will score your change.",
      ].join("\n")));
      break;
    }
    case "reviews": {
      const change = snapshot();
      const angles = args.angles ?? ["Correctness and regressions", "Tests and edge cases", "Simplicity and maintenance"];
      if (!Array.isArray(angles) || angles.length < 2 || new Set(angles).size !== angles.length) throw new Error("Provide distinct review angles");
      jobs = angles.map((angle) => job(requireText(angle, "review angle"), "review", "shared", [readOnly,
        `Inspect the actual change: ${change}`,
        `Review only ${angle}. Return clear, fixes-needed with location and evidence, or blocked with a reason.`,
      ].join("\n")));
      break;
    }
    case "handoff": {
      const { role = "review", scope, attachmentPaths = [] } = args;
      if (!["review", "research", "implementation"].includes(role)) throw new Error("Invalid handoff role");
      if (!Array.isArray(attachmentPaths)) throw new Error("attachmentPaths must be an array");
      attachmentPaths.forEach((path) => requireText(path, "attachment path"));
      jobs = [job("Verbatim handoff", role, "shared", [role === "implementation" ? writer : readOnly,
        `Scope: ${requireText(scope, "scope")}`,
        `Attachment paths: ${JSON.stringify(attachmentPaths)}. Stop if a required file is unavailable.`,
      ].join("\n"))];
      break;
    }
    default:
      throw new Error("Unknown stage: use build, verify, candidates, reviews, or handoff");
  }

  const results = await Promise.allSettled(jobs.map((entry, i) => Promise.resolve().then(() =>
    tools.mcp__t3_code__delegate_task({ ...entry, ...(target ? { target } : {}),
      mode: "async", clientRequestId: `${runId}:${stage}:${i + 1}`,
    }))));
  return results.map((result, i) => {
    const title = jobs[i].title;
    if (result.status === "rejected") return { title, error: String(result.reason) };
    const child = result.value.structuredContent;
    if (result.value.isError || !child?.taskId) return { title, error: result.value.content ?? "Missing task ID" };
    const { taskId, link, status, next } = child;
    return { title, taskId, link, status, next };
  });
})();
