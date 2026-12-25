// Where the rows of the Tasks panel are.
// No Herdr imports, so `node --test agent-tasks/tests/tasks/reveal.test.mjs` can run it.

// The child of the task list to scroll to, to show the unfolded task in a folder, or null without that task. An unfolded
// task is two children, its row and its body, a folded one only a row. It is the body, because scrolling stops as soon as
// the child shows, except for the first task: there a long body would scroll the row away.
export function childToReveal(tasks, dir, isOpen) {
  const at = tasks.findIndex((x) => x.dir === dir);
  return at < 1 ? (at === 0 ? 0 : null) : tasks.slice(0, at).reduce((n, x) => n + (isOpen(x) ? 2 : 1), 1);
}
