// How to open a run: go to its terminal, or continue its conversation in a new tab when the terminal is gone.
// And the folder that a new task starts with, so that its runs open in the space where it was made, and the
// folders to choose from.
// No Herdr imports, so node can load it.

// Herdr is { layout, panes, spaces, terminals }, as its functions return them. Returns { tooltip, steps }, with the
// commands to run as [name, args], or null when there is nothing to open.
export function openRun({ session }, { name, folder }, { layout, panes, spaces, terminals }) {
  if (!session) return null;
  const local = spaces.filter((space) => !space.machine);
  const space = local.find((s) => folder && folderOf(s, panes) === folder) ?? local.find((s) => s.active);
  const terminal = terminals.find((x) => isOpenIn(x, session))?.address;
  if (terminal) {
    const steps = panes.some((pane) => pane.terminal === terminal) ? [["agent.focus", { terminal }]]
      : [...(space ? [["space.select", { id: space.id }]] : []), ["terminal.keep", { terminal }]];
    return { tooltip: "Go to its terminal", steps: [...showTerminals(layout), ...steps] };
  }
  if (!folder) return null;
  const tab = { name, folder, argv: ["claude", "--resume", session] };
  // An empty machine is this computer.
  const step = space ? ["tab.new", { ...tab, space: space.id }] : ["space.new", { ...tab, machine: "" }];
  return { tooltip: "Continue the conversation in a new tab", steps: [...showTerminals(layout), step] };
}

// Null without a space, or when it is on another machine, because tasks run on this one.
export function activeFolder({ panes, spaces }) {
  const space = spaces.find((s) => s.active);
  return space && !space.machine ? folderOf(space, panes) || space.folder || null : null;
}

// The folders of all spaces on this computer, each one once.
export function spaceFolders({ panes, spaces }) {
  const local = spaces.filter((space) => !space.machine);
  return [...new Set(local.map((space) => folderOf(space, panes) || space.folder).filter(Boolean))];
}

// Where its first terminal is now, as in Herdr's own name for a space. Its own folder is only where it was made.
function folderOf({ tabs }, panes) {
  return panes.find((pane) => pane.terminal && tabs.some((tab) => tab.id === pane.tab))?.cwd;
}

// Goes by the conversation, because another program can have the address after a restart of herdr-core. It also finds one
// that was continued, but not its shell, which stays open after Claude. Addresses on other machines have a slash.
function isOpenIn({ address, state, argv, program }, session) {
  return state === "live" && !address.includes("/") && Boolean(argv?.includes(session)) && !program?.shell;
}

// Herdr doesn't switch a stack back to its terminals by itself, such as from the board of agent-tasks.
function showTerminals(node) {
  if (!node) return [];
  const children = node.children ?? [];
  const child = children.find(hasTerminals);
  if (!child) return [];
  const hidden = node.type === "stack" && child.id !== (node.active ?? children[0].id);
  return [...(hidden ? [["layout.select", { stack: node.id, child: child.id }]] : []), ...showTerminals(child)];
}

function hasTerminals(node) {
  return node.content?.tab === "active" || (node.children ?? []).some(hasTerminals);
}
