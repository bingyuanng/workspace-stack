# 5. Team of specialist reviewers

Use when one change has several distinct risks. For a single acceptance
question, use [one independent verifier](01-builder-verifier.md).

Use [specialist-reviewers.js](../../../workflows/orchestration/recipes/specialist-reviewers.js) with your host runner. Supply the original request, a frozen snapshot, and optional review angles.

## Required agents

Use **one fresh read-only agent per specialty**, with at least two specialties.
The author must not fill a review slot. A single agent answering three review
prompts is one review, not three. The coordinator reconciles findings only
after the independent reports arrive.

## Example review briefs

Give each agent the same change and requirements, then add one question:

- **Correctness:** Which input or state transition breaks an existing guarantee?
  Provide the smallest reproducer and expected versus observed behavior.
- **Tests:** Which required behavior could regress while the suite stays green?
  Describe the missing assertion and the failure it would catch.
- **Maintainability:** Where do two paths implement the same rule differently?
  Show the concrete maintenance risk, not a style preference.

## Execution

1. Freeze the change for review. Give each reviewer the original request,
   the same diff and base, and the evidence needed to reproduce issues.
   Include new files. Keep all reviewers read-only.
2. Choose only relevant angles. For example, assign one reviewer to behavior
   and regressions, another to test coverage and boundaries, and a third to
   complexity and maintenance. Give each a distinct question, not just a title.
3. Launch fresh reviews in parallel without sharing other reviewers' opinions.
   Require `clear`, `blocked` with a reason, or `fixes-needed` with a file
   location, triggering case, impact, and supporting evidence.
4. Group duplicate findings by root cause. Reproduce disputed claims against
   the change rather than counting votes. Report blocked reviews and unresolved
   disagreements explicitly. A missing review is not a pass.
5. Return one prioritized list of actionable issues. If edits are authorized,
   assign a single writer and rerun affected checks on the updated diff.

**Example:** For a cache change, ask whether stale values can escape, whether
expiry boundaries are tested, and whether two invalidation paths can diverge.
