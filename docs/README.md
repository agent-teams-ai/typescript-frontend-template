---
id: docs.index
type: index
status: active
owner: "architecture"
summary: Use tutorials to learn, how-to guides to complete tasks, reference for exact facts, explanations for understanding, and decision records for architectural choices.
---

# Documentation

Use tutorials to learn, how-to guides to complete tasks, reference for exact facts, explanations for understanding, and decision records for architectural choices.

For this starter, begin with [capability ownership and profile selection](owners/starter.md).
The [implementation plan](../IMPLEMENTATION_PLAN.md) describes the broader
frontend work. The [modular frontend plan](plans/modular-frontend.md) is the
canonical owner of the FE0–FE7 synthetic Document cards and their acceptance
cases; use it where older duplicate cards differ. [BOOTSTRAP.md](../BOOTSTRAP.md)
owns adaptation, applicability and source-bound qualification. Read the accepted
decisions linked by those owners before changing a contract. Current source and
actual checks establish what runs.

This index describes the category. The deterministic documentation catalog is the source for document discovery, so this file does not duplicate a hand-maintained document list.

Use `pnpm docs:find -- --text document` for discovery and open the returned
Markdown before editing. The repository's [documentation skill](../.agents/skills/docs-authoring/SKILL.md)
owns the supported metadata, authoring and validation workflow.

For every document creation, bind Apply to the reviewed preview's exact
`planDigest`. In the `pnpm docs:new --` command, replace `--dry-run` with
`--apply --expect sha256:ACTUAL_PLAN_DIGEST_FROM_PREVIEW`, keeping the other
authoring arguments unchanged.
If the plan changes, obtain and review a new preview before applying. This
repository requirement also applies when the managed skill abbreviates the
command to `--apply`; its published full-byte asset remains owned by the selected
Cohort. Use the installed Docs CLI's native digest check, without a second writer
or edits to generated transaction records.
