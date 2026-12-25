# Work on herdr-mods

[CONTRIBUTING.md](CONTRIBUTING.md) explains the folders and how to link a mod to Herdr.

- Run `scripts/check.sh` before you call work done. To load an edit in Herdr, run `scripts/check.sh --link`. It skips mods that are not linked to this clone.
- Work from the repo root and do not `cd` into subfolders. The shell can stay there, and then later paths break.
- The Herdr mod API is in `~/.config/herdr-app/AGENTS.md`, with types in `herdr.d.ts` and `gpui-kit.d.ts` next to it. Search these files, because they are too long to read whole.
- Herdr also writes a `gpui-kit.d.ts` into the mod folders here. Git ignores these copies, so leave them out of your searches and do not edit them.
- `agent-tasks/RECIPE.md` describes the behavior. Read its "Watch out" section before you change a mod. When you change the behavior, update the recipe too.
- Look in `agent-tasks/mods/agent-tasks/shared/` before you write a helper or a UI part.
- In `agent-tasks/mods/agent-tasks`, a view folder imports only from itself and `shared/`, and `shared/` imports only from itself. `settings/` may also import from `pulls/`, and `main.js` from every view. Move code that several views need to `shared/`. Enforced by `agent-tasks/tests/shared/imports.test.mjs`.
- A file there with "No Herdr imports" in its header loads no Herdr module, directly or through another file. Enforced by `agent-tasks/tests/shared/imports.test.mjs`.
- In `agent-tasks/mods/agent-tasks`, start timers with `everyWhileVisible()` from `shared/herdr.js`, never with `cx.timer`. It starts none during `herdr-app check` and skips hidden panels. Enforced by `agent-tasks/tests/shared/timers.test.mjs`.
- `agent-tasks/mods/agent-tabs` is a clone of `sheet-tabs`, which comes with Herdr. Do not refactor it, so that the two stay easy to compare.
- This repo is public. Do not put private names, company names, keys or real issue data in code, tests, docs or screenshots.
- `herdr-app check` only loads a mod and checks its first view. It does not cover clicks, deferred rows or data that loads later. Say what you did not try in the real window.
