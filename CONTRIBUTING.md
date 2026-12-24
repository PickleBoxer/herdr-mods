# Contribute to herdr-mods

## Find your way around

Each layout has its own folder, with the same structure as `~/.config/herdr-app`:

```text
agent-tasks/
├── README.md        how to install and use it
├── RECIPE.md        the brief that an agent can rebuild it from
├── preview.png
├── task-folders.md  the instructions for agents that write task files
├── hooks/           an optional Claude Code hook
├── layouts/
├── mods/<name>/     its images are in icons/, and agent-tasks has a folder per view
└── tests/           one folder per view, plus hooks/
```

The images in the main README are in `assets/`.

## Try a change in Herdr

1. Link the mod from your clone. This command replaces an existing link, but not a folder, so first move away a copied `~/.config/herdr-app/mods/agent-tasks`.

   ```sh
   ln -sfn "$PWD/agent-tasks/mods/agent-tasks" ~/.config/herdr-app/mods/agent-tasks
   ```

2. Run the command again after each edit. Herdr doesn't notice changes in a linked folder.

## Test a change

Run these commands from the root of the repo. The last one needs Herdr.

```sh
node --test */tests/*/*.test.mjs
for t in */tests/hooks/*.test.sh; do "$t"; done
for m in */mods/*; do herdr-app check "$m"; done
```
