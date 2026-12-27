# 2. Split work into parallel lanes

Use when each assignment produces a different part of the result. If everyone
will solve the same problem, use [Best of N](03-best-of-n.md) instead.

Use [parallel-lanes.js](../../../workflows/orchestration/recipes/parallel-lanes.js) with a host runner that supports the lane's isolation. Give each lane a name, task, check, and either a write scope or `readOnly: true`.

## Required agents

Assign **one separate agent per lane**, with at least two independent lanes.
The coordinator owns integration unless another integrator is explicitly
assigned. No lane may change another lane's files or resolve a shared design
question unilaterally. Two agents editing the same file in different worktrees
still have an ownership conflict.

## Lane brief

Give each agent its own copy of the shared contract plus its assignment:

> Deliver: [one observable result]. Own: [paths or research question].
> Do not change: [shared files and other lanes]. Assume: [interface and base].
> Verify with: [check]. Return: [patch or evidence], check results, and any
> contract mismatch. If you need another lane to change, report why and stop.

## Execution

1. List dependencies, shared files, and interfaces. Resolve shared decisions
   first. If every lane depends on another's output, use a single writer.
2. Give each lane a self-contained brief: original goal, owned files or
   question, exclusions, interface contract, and acceptance check. Name one
   integrator for shared files such as lockfiles and generated indexes.
3. Launch independent lanes together. Read-only research can share a checkout.
   Before dispatch, decide whether each T3 reader needs to return files
   or just a short reply. For files, set `scratchArtifacts: true` on that lane
   and name the expected deliverables. The [T3 runner](../../../workflows/orchestration/runners/t3/README.md)
   gives that lane its own scratch directory; the checkout and other lanes'
   files remain off-limits. This choice is independent of the worker model.
   Isolate project writers in separate worktrees from the same base. Request a patch
   or reachable change, checks run, and unresolved dependencies from each.
4. Compare outputs against the agreed interface. Stop affected lanes on
   conflicting assumptions or overlapping ownership. Resolve the contract
   before resuming. Do not silently discard one writer's changes.
5. When integration is authorized, combine the changes in dependency order.
   Run cross-lane tests on the combined result. Report incomplete lanes and
   integration failures separately from individual test results.

**Example:** Agree on a response schema first. One lane implements the endpoint
and another implements the client against a fixture. The integrator tests the
real client against the real endpoint.
