// Pass supplied user text through exactly; do not reconstruct it from a summary.
const { request, agent = "worker", attachmentPaths = [] } = args;
if (typeof request !== "string" || !request.trim()) throw new Error("Provide the original request in args.request.");
if (typeof agent !== "string" || !agent.trim()) throw new Error("args.agent must name the intended child.");
if (!Array.isArray(attachmentPaths) || attachmentPaths.some((path) => typeof path !== "string" || !path.trim())) {
  throw new Error("args.attachmentPaths must contain readable file paths.");
}

return runs.run("handoff", {
  agent,
  label: "Forward original request",
  context: "fresh",
  task: [
    "Follow the original request exactly. If a required attachment is unavailable, stop and report it.",
    `Attachment paths (relative to your cwd or absolute): ${JSON.stringify(attachmentPaths)}`,
    "Original request begins:", request, "Original request ends.",
  ].join("\n"),
});
