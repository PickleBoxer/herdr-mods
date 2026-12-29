// Whether a layout shows this mod: not when it is hidden or behind another child of a stack.
// No Herdr imports, so node can load it.

export function isShown(node) {
  if (!node || node.hidden) return false;
  if (node.content?.mod === "scheduled-tasks") return true;
  const children = node.children ?? [];
  const active = node.type === "stack" ? children.filter((child) => child.id === (node.active ?? children[0].id)) : children;
  return [...active, ...(node.floating ?? [])].some(isShown);
}
