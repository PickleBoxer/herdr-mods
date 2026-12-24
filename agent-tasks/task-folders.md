## Task folders

Keep work that changes code in several steps in `.agents/tasks/<slug>/` at the root of the checkout you work in. Skip it for quick fixes and questions.

- **Before you end a turn that changed code, update `todo.md`:** tick finished steps, add new decisions and assumptions under `## Notes`, and set `Status:`.
- Before starting, list `.agents/tasks/` (search tools skip it) and continue the folder for this work if there is one. Never overwrite another folder.
- Slug: the issue key plus a short title (`eng-123-order-export`), or only the title.
- Keep the folders out of git: create `.agents/tasks/.gitignore` with one line, `*`, if it isn't there.
- Write `todo.md` before the first edit, and tick each step as soon as it is done and tested. Set `Status:` to `open`, `in-progress` or `done`, and leave out `Source:` without an issue:

```markdown
# Export orders as CSV

Status: in-progress
Source: ENG-123 (https://linear.app/acme/issue/ENG-123)
Branch: ana/eng-123-order-export

- [x] Add the export endpoint
- [ ] Add the download button

## Notes

- Decision: stream the file, because large exports ran out of memory
- Assumption: admins only
- Not done: XLSX
```

- `Branch:` is the branch this work goes on, also before it exists. The Tasks panel finds the pull request by it.
- `## Notes` holds what a reviewer needs to know, one line each.
- Add `plan.md` only for a design worth recording: `## Overview`, `## Architecture Decisions`, `## Open Questions`, `## Risks`.
- When you start or switch to a task and `$HC_TERMINAL_ID` is set, run `hc label $HC_TERMINAL_ID "task=<checkout>/.agents/tasks/<slug>"` with the full path, so the Tasks panel shows you on it.
