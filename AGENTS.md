# Work on herdr-mods

[CONTRIBUTING.md](CONTRIBUTING.md) explains the folders and how to link a mod to Herdr.

This repo is public. Do not put private names, company names, keys or real issue data in code, tests, docs or screenshots.

## Before you change a mod

- Read these sections of the Herdr guide, `~/.config/herdr-app/AGENTS.md`: "Changing things safely", "Check before you finish" and "A mod".
- Search the rest of the guide, and `herdr.d.ts` and `gpui-kit.d.ts` next to it, for the API. These files are too long to read whole.
- Read the "Watch out" section of `agent-tasks/RECIPE.md`. The recipe describes the behavior, so update it when you change the behavior.
- Look in `agent-tasks/mods/agent-tasks/shared/` before you write a helper or a UI part.

## Files to leave alone

- Do not edit the mods and layouts that come with Herdr. Clone them with `mod.clone` or `layout.clone` under a new name.
- Do not refactor `agent-tasks/mods/agent-tabs`. It is a clone of `sheet-tabs`, which comes with Herdr, and the two must stay easy to compare.
- Do not edit or search the `gpui-kit.d.ts` copies in the mod folders here. Herdr writes them, and Git ignores them.

## Rules for `agent-tasks/mods/agent-tasks`

Tests in `agent-tasks/tests/shared/` enforce the import and timer rules.

Imports (`imports.test.mjs`):

- A view folder imports only from itself and `shared/`. `settings/` may also import from `pulls/`.
- `shared/` imports only from itself. Move code that several views need to `shared/`.
- `main.js` may import from every view.
- A file with "No Herdr imports" in its header loads no Herdr module, directly or through another file.

Timers (`timers.test.mjs`):

- Start timers with `everyWhileVisible()` from `shared/herdr.js`, never with `cx.timer`. It starts no timers during `herdr-app check`, and it skips hidden panels.

Order in a file (ESLint checks the first two):

- Put imports first.
- Define constants, arrow functions and classes above the code that uses them. A `function` can come after its use.
- Put constants that several functions use at the top, and a constant with one user right above it.
- Put a view's class last.

## Check your work

Work from the repo root and do not `cd` into subfolders. The shell can stay there, and then later paths break.

1. Run `scripts/check.sh` before you call work done.
2. To load an edit in Herdr, run `scripts/check.sh --link`. It runs the same checks, then reloads the mods that are linked to this clone.
3. After you link, run `herdr-app status` and check that `errors` is empty.
4. For a visible change, run `herdr-app shot <file>` and look at the image. Save it outside the repo, because it shows the whole window and can contain private data.
5. Say what you did not try in the real window. `herdr-app check` only loads a mod and checks its first view. It does not cover clicks, deferred rows or data that loads later.
