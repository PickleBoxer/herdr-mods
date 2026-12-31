// Where a layout shows this mod.
//
//   PAGE        the ids of the page in the tasks layout
//   isShown     whether the view with the tasks shows: not when it is hidden or behind another child of a stack. The row in
//               the sidebar doesn't count
//   pageOpen    whether the page is in place of the terminals
//   findNode    the node with this id, or null
//
// No Herdr imports, so node can load it.

export const PAGE = { stack: "main-stack", child: "scheduled", block: "scheduled-view" };

export function isShown(node) {
  if (!node || node.hidden) return false;
  if (node.content?.mod === "scheduled-tasks") return node.content.props?.part !== "row";
  const children = node.children ?? [];
  const active = node.type === "stack" ? children.filter((child) => child.id === (node.active ?? children[0].id)) : children;
  return [...active, ...(node.floating ?? [])].some(isShown);
}

export function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

export const pageOpen = (root) => findNode(root, PAGE.stack)?.active === PAGE.child;
