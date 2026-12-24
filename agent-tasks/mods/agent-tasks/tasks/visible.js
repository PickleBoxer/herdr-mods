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
