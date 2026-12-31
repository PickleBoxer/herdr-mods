// Whether a panel of this mod shows and must read, and how to get to another one.
// No Herdr imports, so node can test it.

// Returns the commands to run as [name, args], or null when the layout doesn't have the panel.
export const stepsTo = (node, panel) =>
  stepsToBlock(node, ({ mod, props }) => mod === "agent-tasks" && (props?.panel ?? "tasks") === panel);

// The same for the page of scheduled-tasks. That mod also has a row in the sidebar.
export const stepsToScheduled = (node) => stepsToBlock(node, ({ mod, props }) => mod === "scheduled-tasks" && props?.part !== "row");

function stepsToBlock(node, wanted) {
  if (!node) return null;
  const own = node.hidden ? [["layout.show", { id: node.id }]] : [];
  if (node.content && wanted(node.content)) return own;
  for (const child of node.children ?? []) {
    const steps = stepsToBlock(child, wanted);
    if (!steps) continue;
    const active = node.type !== "stack" || child.id === (node.active ?? node.children[0].id);
    return [...own, ...(active ? [] : [["layout.select", { stack: node.id, child: child.id }]]), ...steps];
  }
  return null;
}

// False when the panel is hidden or behind another child of a stack. Null when the layout doesn't have it: it's a pane
// or an overlay then.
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

// The shown child of this stack, or null when the layout doesn't have the stack.
export function activeIn(node, stack) {
  if (node?.id === stack) return node.active ?? node.children[0].id;
  for (const child of node?.children ?? []) {
    const active = activeIn(child, stack);
    if (active) return active;
  }
  return null;
}

// At is when the last read started, so a read that fails isn't due again at once.
export const isDue = (want, read, at, poll, now = Date.now()) => want !== read || now - at > poll;
