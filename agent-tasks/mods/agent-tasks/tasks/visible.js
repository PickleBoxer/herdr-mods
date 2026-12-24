// Where the Tasks panel and its rows are.
// No Herdr imports, so `node --test agent-tasks/tests/tasks/visible.test.mjs` can run it.

// Whether a layout tree shows a panel of this mod: true, false (hidden, or behind another child of a stack),
// or null when the layout doesn't have it (it's a pane or an overlay then). Without the prop it is the Tasks panel.
export function shownIn(node, panel) {
  if (!node) return null;
  const active = node.type === "stack" ? node.active ?? node.children?.[0]?.id : null;
  const found = [
    node.content?.mod === "agent-tasks" && (node.content.props?.panel ?? "tasks") === panel ? true : null,
    ...(node.children ?? []).map((child) => shownIn(child, panel) && (active === null || child.id === active)),
    ...(node.floating ?? []).map((child) => shownIn(child, panel)),
  ].filter((x) => x !== null);
  return found.length ? !node.hidden && found.includes(true) : null;
}

// The child of the task list to scroll to, to show the unfolded task in a folder, or null without that task. An unfolded
// task is two children, its row and its body, a folded one only a row. It is the body, because scrolling stops as soon as
// the child shows, except for the first task: there a long body would scroll the row away.
export function childToReveal(tasks, dir, isOpen) {
  const at = tasks.findIndex((x) => x.dir === dir);
  return at < 1 ? (at === 0 ? 0 : null) : tasks.slice(0, at).reduce((n, x) => n + (isOpen(x) ? 2 : 1), 1);
}
