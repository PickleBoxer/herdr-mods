// Whether a panel of this mod shows and must read, and how to get to another one.
// No Herdr imports, so `node --test agent-tasks/tests/shared/show.test.mjs` can run it.

// The commands, as [name, args], that make a layout tree show a panel. Null when the layout doesn't have it.
export function stepsTo(node, panel) {
  if (!node) return null;
  const own = node.hidden ? [["layout.show", { id: node.id }]] : [];
  if (node.content?.mod === "agent-tasks" && (node.content.props?.panel ?? "tasks") === panel) return own;
  for (const child of node.children ?? []) {
    const steps = stepsTo(child, panel);
    if (!steps) continue;
    const active = node.type !== "stack" || child.id === (node.active ?? node.children[0].id);
    return [...own, ...(active ? [] : [["layout.select", { stack: node.id, child: child.id }]]), ...steps];
  }
  return null;
}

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

// Whether a panel that shows must read what it wants: when the last read was for something else, or started longer than
// the poll ago, as after the panel was hidden. At is when it started, so a read that fails isn't due again at once.
export const isDue = (want, read, at, poll, now = Date.now()) => want !== read || now - at > poll;
