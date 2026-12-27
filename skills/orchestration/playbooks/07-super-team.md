# 7. Super-team loop

Use when the user wants both a design decision and implementation. Require
a trusted verification command and a dedicated clean checkout. Set a round
limit of 1–3 (default 2), counting the first implementation as round 1.

## Required agents and order

The coordinator runs the [council](04-blind-council.md) once, then launches
**five distinct agents per completed implementation round**. Never reuse a
proposer or judge as a writer or reviewer in the same session.

1. **One builder** writes the change and stops. The coordinator runs the trusted
   command. The command is not a substitute for a verifier.
2. **One separate verifier** checks the original request against the actual
   change using [builder/verifier separation](01-builder-verifier.md).
3. **Three additional specialist reviewers** check correctness, tests, and
   simplicity in parallel. Follow the [specialist review rules](05-specialist-reviewers.md).
   The verifier cannot double as one of the three.

Keep the change fixed while the verifier and specialists inspect it. Give them
the original request and change, not the builder's reasoning or each other's
verdicts. For a fix round, start a fresh writer on the existing change with
the confirmed findings, then use new verification and review sessions.
With three council models, one full round uses six council agents plus five
implementation and review agents. A second round adds five, not another council.

## Execution

1. Run [blind council](04-blind-council.md) once. Stop on a tie or blocked decision.
2. Give one writer the original request and selected design as advice. Require
   concrete evidence of the changes. Do not commit or publish. Keep the same
   checkout through all rounds. On T3 use shared isolation so reviewers see
   the uncommitted diff. Stop if scope expands or a material decision is needed.
3. Run the verification command against the changed checkout. Stop on a failed
   command, blocked writer, or missing evidence. Do not start reviews yet if
   the command has not passed.
4. Ask a fresh read-only verifier to compare the actual changes with the
   original request, including staged and untracked files. If verification
   is not blocked, launch three independent read-only reviews in parallel:
   correctness and regressions, tests and edge cases, simplicity and maintenance.
5. Require each reviewer to return `clear`, `fixes-needed` with concrete findings,
   or `blocked`. Stop on blocked, missing, or invalid reviews. If all are clear,
   report the checks and changes. Otherwise consolidate supported findings and
   send them to one writer for the next round. Repeat from step 2, including
   all checks. At the cap, report unresolved findings rather than claiming success.

**Shared recipe:** Run [council.js](../../../workflows/orchestration/recipes/council.js) once
with `request`, `models`, `verifyCommand`, and optional `maxRounds`. It includes
the council stage; do not run a separate vote first.
