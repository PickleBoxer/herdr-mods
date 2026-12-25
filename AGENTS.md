# Work on herdr-mods

This repo is public. Do not put private names, company names, keys or real issue data in code, tests, docs or screenshots.

## Before you change a mod

- Read "Changing things safely", "Check before you finish" and "A mod" in `~/.config/herdr-app/AGENTS.md`. For the API, search the rest of it and the `.d.ts` files next to it. They are too long to read whole.
- Read "Watch out" in `agent-tasks/RECIPE.md`. Update the recipe when you change the behavior.
- Look in `agent-tasks/mods/agent-tasks/shared/` before you write a helper or a UI part.

## Files to leave alone

- Mods and layouts that come with Herdr: clone them with `mod.clone` or `layout.clone` instead.
- `agent-tasks/mods/agent-tabs`: do not refactor this clone of Herdr's `sheet-tabs`. The two must stay easy to compare.
- `gpui-kit.d.ts` in the mod folders: Herdr writes these copies. Do not edit or search them.

## Rules for `agent-tasks/mods/agent-tasks`

Tests in `agent-tasks/tests/shared/` enforce these rules.

- A view folder imports only from itself and `shared/`, and `shared/` only from itself. `settings/` may also import from `pulls/`, and `main.js` from every view.
- A file with "No Herdr imports" in its header loads no Herdr module, directly or through another file.
- Start timers with `everyWhileVisible()` from `shared/herdr.js`, never with `cx.timer`.

## Check your work

Work from the repo root and do not `cd` into subfolders, because the shell can stay there.

1. Run `scripts/check.sh`. To also reload the mods linked to this clone, add `--link`. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to link a mod.
2. After you link, check that `errors` is empty in `herdr-app status`.
3. For a visible change, run `herdr-app shot <file>` and look at the image. Save it outside the repo, because it can show private data.
4. Say what you did not try in the real window. `herdr-app check` does not cover clicks, deferred rows or data that loads later.
