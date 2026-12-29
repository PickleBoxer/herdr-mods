# Contribute to herdr-mods

## Find your way around

Each layout has its own folder, with the same structure as `~/.config/herdr-app`:

```text
agent-tasks/
├── README.md        how to install and use it
├── RECIPE.md        the brief that an agent can rebuild it from
├── preview.png
├── hooks/           an optional Claude Code hook
├── layouts/
├── mods/<name>/     its images are in icons/, and agent-tasks has a folder per view
└── tests/           one folder per view, plus hooks/
```

`scheduled-tasks/` has the same structure for a mod without a layout. Its mod folder also has the `agent-schedule` script in `bin/` and the skill in `skill/`.

The images in the main README are in `assets/`.

## Try a change in Herdr

1. Link the mod from your clone. This command replaces an existing link, but not a folder, so first move away a copied `~/.config/herdr-app/mods/agent-tasks`.

   ```sh
   ln -sfn "$PWD/agent-tasks/mods/agent-tasks" ~/.config/herdr-app/mods/agent-tasks
   ```

2. Run `scripts/check.sh --link` after each edit. Herdr doesn't notice changes in a linked folder, so this runs the checks and then reloads the mods you linked in step 1.

## Test a change

```sh
npm ci   # once, installs ESLint
scripts/check.sh
```

It runs the node tests, ESLint, the hook tests and `herdr-app check` for every mod. Without Herdr, it skips the last one.
