// No Herdr imports, so `node --test agent-tasks/tests/agent-tasks/visible.test.mjs` can run it.

// Whether a layout tree shows a mod: true, false (hidden, or behind another child of a stack),
// or null when the layout doesn't have it (it's a pane or an overlay then).
export function shownIn(node, mod) {
  if (!node) return null;
  const active = node.type === "stack" ? node.active ?? node.children?.[0]?.id : null;
  const found = [
    node.content?.mod === mod ? true : null,
    ...(node.children ?? []).map((child) => shownIn(child, mod) && (active === null || child.id === active)),
    ...(node.floating ?? []).map((child) => shownIn(child, mod)),
  ].filter((x) => x !== null);
  return found.length ? !node.hidden && found.includes(true) : null;
}
