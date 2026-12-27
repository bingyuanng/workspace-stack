# 1. Separate builder and verifier

Use when a fresh check against the original requirements matters more than
another implementation. For an existing change, its author fills the builder
role. Launch only the independent verifier.

## Required agents

**The builder and verifier must be two separate agents in different sessions.**
The coordinator launches them in sequence. They may use the same model.
Asking the builder to switch roles, review its own work, or start a new turn
does not count. A fork that carries the builder's conversation is not independent.

- **Builder:** the only agent allowed to edit. It can run tests, but those
  results do not establish an independent pass.
- **Verifier:** a new read-only agent started after the builder finishes. It
  may inspect the change and run checks, but must not fix the code or tests.
- **Coordinator:** defines acceptance criteria before implementation, freezes
  the handoff, and decides whether the evidence supports the verdict.

Use the [saved Builder–Verifier runner](../../../workflows/orchestration/README.md#builderverifier)
for one pass. The T3 adapter makes two separate `delegate_task` calls with
roles `implementation` and `review`. The Pi adapter uses fresh `worker` and
`reviewer` runs. Neither sends verification back to the builder. If a
separate verifier cannot run, report `blocked`, not an independent pass.

## Execution

1. Record the original request, acceptance criteria, and relevant checks.
   Give one builder the task and write scope. Ask for changed paths and test
   results. Wait for the builder to finish before reviewing.
2. Give a fresh read-only verifier the original request and the actual change,
   not the builder's explanation. Include staged and untracked files. Use the
   same checkout or supply a reachable commit or complete patch. A fresh
   worktree alone will not contain uncommitted edits.
3. Ask the verifier to try to disprove each acceptance criterion with a concrete
   counterexample or test. For each failure, report the expected behavior,
   observed behavior, and reproduction steps. Distinguish an untested claim
   from a demonstrated defect.
4. Report `clear` only if the required checks pass. Return `blocked` for missing
   evidence or `fixes-needed` for confirmed defects. If fixes are authorized,
   send them to one writer and verify the revised change with a fresh reviewer.
   Set a retry limit before starting; default to one review with no retries.

## Example: pagination

**Builder brief:** “Fix duplicate records across page boundaries. Edit only
the pagination code and tests. Report changed files and checks run.”

**Verifier brief:** “Without editing, check the original requirement against
the supplied change. Fetch adjacent pages with equal sort keys. Check that
each record appears exactly once, including empty and exact-size pages.
Report a verdict, the inputs, and expected versus actual record IDs.”

If the verifier observes a duplicate, report `fixes-needed`. If a fix round
is authorized and within budget, send the reproducer to the builder. Never
ask the verifier to patch it. A subsequent pass requires a new verifier
inspecting the revised change.
