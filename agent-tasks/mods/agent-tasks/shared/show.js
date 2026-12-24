// How to get to another panel of this mod.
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
