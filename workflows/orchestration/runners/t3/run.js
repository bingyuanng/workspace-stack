// Codemode adapter for the same deterministic runs.run / runs.all recipes Pi executes.
// Replay completed keys on resume; suspend at the first unfinished batch.
return (async () => {
  const { directory, runId, action = "start", completed = [], worktrees = {} } = args;
  const recipes = ["builder-verifier", "parallel-lanes", "best-of-n", "council", "specialist-reviewers", "verbatim"];
  if (!directory?.startsWith("/") || !runId?.trim()) throw new Error("Provide a trusted absolute directory and unique runId.");
  if (!["start", "resume"].includes(action)) throw new Error("Expected start or resume.");
  const id = `orchestration:t3:${runId}`;
  let record = state.load(id);
  if (!record) {
    if (action !== "start") throw new Error("Unknown runId.");
    if (!recipes.includes(args.recipe)) throw new Error("Unknown recipe.");
    if (args.scratchArtifacts !== undefined && (args.recipe !== "parallel-lanes" || typeof args.scratchArtifacts !== "boolean")) {
      throw new Error("scratchArtifacts is a top-level boolean for parallel-lanes.");
    }
    if (args.inputs && ["scratchArtifacts", "t3ScratchArtifacts"].some(key => Object.hasOwn(args.inputs, key))) {
      throw new Error("Set scratchArtifacts on individual lanes or alongside inputs as a default.");
    }
    if (args.inputs && (Object.hasOwn(args.inputs, "target") || Object.hasOwn(args.inputs, "targets"))) {
      throw new Error("Pass T3 target or targets alongside inputs, not inside inputs.");
    }
    if (args.recipe === "parallel-lanes" && Array.isArray(args.inputs?.lanes)
      && args.inputs.lanes.some((lane) => lane && ["model", "target", "targets"].some((key) => Object.hasOwn(lane, key)))) {
      throw new Error("Parallel lanes do not accept per-lane model settings. Pass one top-level target for all lanes.");
    }
    if (args.target !== undefined && (!args.target?.providerInstanceId?.trim?.() || !args.target?.model?.trim?.())) {
      throw new Error("T3 target requires a providerInstanceId and model.");
    }
    record = { recipe: args.recipe, inputs: args.inputs, scratchArtifacts: args.scratchArtifacts === true,
      target: args.target, targets: args.targets ?? {}, steps: {} };
  } else if (action === "start") {
    if (args.recipe !== record.recipe || JSON.stringify(args.inputs) !== JSON.stringify(record.inputs)
      || (args.scratchArtifacts === true) !== (record.scratchArtifacts === true)) {
      throw new Error("runId already in use; resume it or choose a new ID.");
    }
    return record.output;
  }
  if (record.finished) return record.output;
  const { steps, inputs, recipe } = record;
  if (recipe === "council" && Array.isArray(inputs?.models)) {
    const panel = inputs.models.map((model) => record.targets[model]);
    if (new Set(panel.map((target) => JSON.stringify([target?.providerInstanceId, target?.model]))).size !== panel.length) {
      throw new Error("Provide distinct T3 targets for the council.");
    }
  }
  if (!Array.isArray(completed) || completed.some((taskId) => !taskId || !Object.values(steps).some((s) => s.taskId === taskId))) {
    throw new Error("Only supply notified task IDs belonging to this run.");
  }
  const source = await tools.read({ path: `${directory}/recipes/${recipe}.js`, offset: null, limit: null });
  const execute = new Function("args", "runs", `return (async () => {\n${source}\n})();`);
  const pause = {};
  const receipts = () => Object.values(steps).map(({ result, done, ...receipt }) => receipt);
  const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

  // This is the small JSON schema subset used by these recipes. Reject unknown fields.
  function matches(schema, value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    if (Object.keys(value).length !== schema.required.length) return false;
    return schema.required.every((key) => {
      const rule = schema.properties[key], v = value[key];
      if (rule.enum) return rule.enum.includes(v);
      if (rule.type === "integer") return Number.isInteger(v) && v >= rule.minimum && v <= rule.maximum;
      if (rule.type === "number") return Number.isFinite(v);
      return typeof v === rule.type;
    });
  }

  function launchArgs(job, artifactDir) {
    const role = { worker: "implementation", reviewer: "review", researcher: "research" }[job.agent];
    if (typeof role !== "string") throw new Error(`Unsupported T3 agent: ${job.agent}`);
    const target = job.model ? record.targets[job.model] : record.target;
    if (job.model && (!target?.providerInstanceId || !target.model)) throw new Error(`Missing T3 target for ${job.model}`);
    if (target?.environmentId || target?.projectId) throw new Error("Use local targets in the parent project for this adapter.");
    const rules = ["Do not launch delegates, commit, or publish."];
    if (job.scratchArtifacts) {
      rules.push(`Treat the project and other lanes as read-only. Create or edit files only inside your assigned scratch directory: ${artifactDir}. Do not use symlinks or write through them. In your evidence, list the files you produced.`);
    } else if (role !== "implementation") {
      rules.push("Read only. Do not edit files.");
    }
    if (job.worktree) rules.push("Include your absolute worktree path in the result.");
    if (job.outputSchema) rules.push(`Return only one JSON object matching ${JSON.stringify(job.outputSchema)}.`);
    return {
      role, title: job.label, isolation: job.worktree ? "worktree" : "shared", mode: "async",
      task: `${rules.join("\n")}\n\n${job.task}`, clientRequestId: `${id}:${job.key}`,
      ...(target ? { target } : {}),
    };
  }

  async function collect(job, step) {
    if (step.result || step.done || !completed.includes(step.taskId)) return;
    const response = await tools.mcp__t3_code__task_status({ taskId: step.taskId });
    const child = response.structuredContent;
    if (response.isError || !child) throw new Error(`Cannot read ${job.key}`);
    if (child.workState !== "result_available") return;
    const output = child.summary ?? child.latestTerminalSummary ?? "";
    const structuredOutput = job.outputSchema ? parse(output) : undefined;
    const ok = (child.latestTerminalStatus ?? child.status) === "completed"
      && (!job.outputSchema || matches(job.outputSchema, structuredOutput));
    step.done = { key: job.key, runId: step.taskId, ok, artifactPaths: ok && step.artifactDir ? [step.artifactDir] : [],
      output: job.outputSchema ? "" : output, structuredOutput: ok ? structuredOutput : undefined,
      ...(!ok ? { error: "Delegate failed or returned invalid output" } : {}) };
  }

  // Only the parent supplies commands and approved paths. Child output is never shell input.
  async function finish(job, step) {
    const result = step.done;
    if (!result || step.result) return;
    if (job.gate && result.ok && (!job.outputSchema || result.structuredOutput.status === "implemented")) {
      let command = job.gate;
      if (job.worktree) {
        const path = worktrees[step.taskId];
        if (path === undefined) return;
        if (path === null) {
          step.result = { ...result, ok: false, error: "No approved worktree" };
          delete step.done;
          return;
        }
        if (typeof path !== "string" || !path.startsWith("/")) throw new Error("Expected an approved absolute worktree path.");
        if (Object.values(steps).some((item) => item.result?.artifactPaths?.includes(path))) {
          throw new Error("Each candidate needs its own worktree.");
        }
        command = `cd -- '${path.replaceAll("'", "'\\''")}' && (\n${job.gate.command}\n)`;
        result.artifactPaths = [path];
      }
      const check = await tools.bash({ command, timeout: null });
      if (job.gate.schema) result.structuredOutput = parse(check.output);
      result.ok = check.exit_code === 0 && !check.truncated && (!job.gate.schema || matches(job.gate.schema, result.structuredOutput));
      if (!result.ok) result.error = `Host check failed or returned invalid output (exit ${check.exit_code})`;
    }
    step.result = result;
    delete step.done;
  }

  async function batch(jobs) {
    const fresh = jobs.filter(({ key }) => !steps[key]);
    const launches = fresh.map(job => launchArgs(job)); // Validate the entire batch before launching anything.
    const pending = await Promise.allSettled(fresh.map(async (job, i) => {
      const { key } = job;
      let artifactDir;
      if (job.scratchArtifacts) {
        const made = await tools.bash({ command: "mktemp -d /tmp/orchestration-lane.XXXXXXXXXX", timeout: null });
        artifactDir = made.output.trim();
        if (made.exit_code !== 0 || made.truncated || !/^\/tmp\/orchestration-lane\.[A-Za-z0-9]{10}$/.test(artifactDir)) {
          throw new Error("Could not allocate a scratch directory for this lane.");
        }
      }
      const response = await tools.mcp__t3_code__delegate_task(artifactDir ? launchArgs(job, artifactDir) : launches[i]);
      const child = response.structuredContent;
      if (response.isError || !child?.taskId) throw new Error(JSON.stringify(response.content ?? "Missing task ID"));
      return { key, taskId: child.taskId, link: child.link, next: child.next, ...(artifactDir ? { artifactDir } : {}) };
    }));
    pending.forEach((entry, i) => {
      const { key } = fresh[i];
      const error = entry.status === "rejected" ? String(entry.reason) : null;
      steps[key] = error ? { key, error, result: { key, ok: false, error, output: "", artifactPaths: [] } } : entry.value;
    });
    for (const job of jobs) {
      const step = steps[job.key];
      try {
        await collect(job, step);
        await finish(job, step);
      } catch (error) {
        // Keep other children's receipts and never repeat an uncertain host command.
        step.error = String(error);
        step.result = { key: job.key, ok: false, error: step.error, output: "", artifactPaths: [] };
        delete step.done;
      }
    }
    if (jobs.some(({ key }) => !steps[key].result)) {
      const active = jobs.map(({ key }) => steps[key]).filter((s) => !s.result);
      record.output = { status: "waiting", pending: active.map(({ key, taskId, link, next, done }) => ({
        key, taskId, link, next, ...(done ? { needsWorktreeApproval: true, report: done.output } : {}),
      })), failures: receipts().filter((s) => s.error) };
      throw pause;
    }
    return jobs.map(({ key }) => steps[key].result);
  }

  try {
    const recipeInputs = recipe === "parallel-lanes"
      ? { ...inputs, t3ScratchArtifacts: record.scratchArtifacts === true }
      : inputs;
    const result = await execute(recipeInputs, {
      run: async (key, job) => (await batch([{ ...job, key }]))[0], all: batch,
    });
    record.output = { result, children: receipts() };
    record.finished = true;
    delete record.steps;
  } catch (error) {
    if (error !== pause) throw error;
  }
  // Codemode stores JSON; return the same representation before and after resume.
  const saved = JSON.parse(JSON.stringify(record));
  state.store(id, saved);
  return saved.output;
})();
