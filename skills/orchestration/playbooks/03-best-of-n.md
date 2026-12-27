# 3. Best of N

Use when several implementations can be compared by the same measurable test.
For subjective design tradeoffs, use [blind council](04-blind-council.md) instead.

## Required agents

Launch **N separate builder agents** in fresh sessions. Each gets one attempt,
one isolated worktree, and the same task. Do not ask one agent for N variants
or show candidates each other's plans, patches, or scores. A later candidate
must not start from an earlier candidate's changes.

The coordinator owns the evaluator. It is a command, not another agent voting
on the quality of the work. Keep the evaluator, fixtures, and scoring rules
outside the writers' control. If a test must pass, encode that in eligibility
rather than letting a high score compensate for failure.

## Execution

1. Establish a clean, committed base and a trusted evaluator outside candidate
   edit scope. Fix the inputs, eligibility criteria, and scoring direction before
   launching anyone. Without a reliable evaluator, stop.
2. Number 2–8 attempts (default 3) before launch. Give each writer the original
   request in a separate worktree at the same commit. On T3 use
   `isolation: "worktree"`. Keep any requested model pin the same across attempts.
   Tell writers not to edit the evaluator, commit, or publish. Request the
   worktree path and change summary.
3. Run the same evaluator in each finished worktree. Require exit 0 and one
   JSON object such as `{"eligible":true,"score":92.5}`. Reject failed runs,
   inaccessible changes, malformed output, nonfinite scores, and candidates
   without explicit eligibility. Never substitute a writer's own score.
4. Rank eligible candidates by descending score. Break ties by the original
   attempt number, not completion time. If none qualify, report
   `no-eligible-candidate`. Return scores, exclusions, and the winning diff
   location. Selection alone does not authorize applying or deleting patches.

**Example:** Candidates 1 and 3 both score 90 and qualify. Candidate 2 scores
98 but fails a required correctness check. Select candidate 1 by the predefined
tie rule, even if candidate 3 finished first.

**Shared recipe:** [best-of-n.js](../../../workflows/orchestration/recipes/best-of-n.js) takes
`request`, `command`, optional `attempts`, and optional `model`. Its gate runs the evaluator.
