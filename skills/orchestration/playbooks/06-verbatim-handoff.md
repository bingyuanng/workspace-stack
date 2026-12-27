# 6. Verbatim handoff

Use when the user wants one agent to receive the original wording unchanged.

## Required agents

Use **one coordinator and one fresh receiving agent**. The coordinator forwards
the original payload directly. Do not pass it through a planner, summarizer,
or chain of managers. Choose a read-only recipient for review and a writer
only when edits are authorized. Exact wording does not expand permissions.

## Handoff format

Keep routing details outside the payload. Supply the original string directly
in the position marked below, without interpreting placeholders inside it.

```text
Role and allowed actions: [scope]
Attachment paths: [paths visible to the recipient]
Original request begins:
[original string]
Original request ends.
```

If the text itself contains the delimiters, use a separate readable file to
avoid ambiguity. Where possible, compare the outgoing payload with the source
before dispatch. If they differ, do not send the rewritten version.

## Execution

1. Identify the exact source text, intended role, and required files. If only
   a summary is available, ask for the original. Do not reconstruct it.
2. Confirm the child can read each attachment at the given path. Chat uploads
   and audio do not automatically follow the task. If required material is
   unavailable or contains secrets that cannot be forwarded, stop.
3. Send one fresh child the text as an unchanged string. Preserve surrounding
   whitespace, line endings, placeholders, quotes, and Unicode. Put attachment
   paths and any instructions outside the original text. If exact transfer
   cannot be guaranteed, use a readable source file or ask for one.
4. Return the child result and identify missing inputs or failed checks.
   Do not present a summary as a verbatim response.

**Shared recipe:** [verbatim.js](../../../workflows/orchestration/recipes/verbatim.js) takes
`request`, optional `agent` (default `worker`), and optional `attachmentPaths`.
