# herdr-mods

Mods and layouts for the [Herdr](https://herdr.dev) desktop app.

| Folder | What it adds |
|---|---|
| [`agent-tasks`](agent-tasks) | A layout with a Tasks panel that shows what your coding agents are working on |

![The Tasks panel beside an agent](agent-tasks/preview.png)

## Install

Give this prompt to a coding agent, with the folder you want:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/PickleBoxer/herdr-mods/tree/main/agent-tasks
```

Each folder's README has the manual steps and the setup.

## Develop

Each folder is laid out like `~/.config/herdr-app`:

```text
agent-tasks/
├── README.md      how to install and use it
├── RECIPE.md      the brief an agent can rebuild it from
├── preview.png
├── layouts/       only if it has a layout
└── mods/<name>/
```

Link a mod from your clone to work on it. Herdr doesn't notice changes inside a linked folder, so run the command again after each edit:

```sh
ln -sfn "$PWD/agent-tasks/mods/agent-tasks" ~/.config/herdr-app/mods/agent-tasks
```

Check a change:

```sh
node --test agent-tasks/mods/agent-tasks/*.test.mjs
agent-tasks/hooks/herdr-task.test.sh
herdr-app check agent-tasks/mods/agent-tasks
```

## License

[MIT](LICENSE). The Tasks panel started from `cc-tasks` in [herdr-plugins](https://github.com/digitaltracer/herdr-plugins), also [MIT](LICENSES/herdr-plugins.txt).
