// Creates the task of a Linear issue for the Linear panel, and finds the one it has.
// No Herdr imports, so `node --test agent-tasks/tests/linear/create-task.test.mjs` can run it.

import { isIssue } from "../shared/issues.js";
import { sourceKey } from "../shared/task-files.js";

// Shell script that makes the folder $1 with a todo.md that holds $2.
// Exits with 3 outside a git repo, and with 4 when the folder exists, because that can be other work.
export const CREATE = `
top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 3
dir="$top/.agents/tasks"
mkdir -p "$dir" || exit 1
git -C "$top" check-ignore -q ".agents/tasks/$1/todo.md" || printf '*\\n' > "$dir/.gitignore" || exit 1
[ -e "$dir/$1" ] && exit 4
mkdir "$dir/$1" && printf '%s' "$2" > "$dir/$1/todo.md"`;

// A Linear issue's task as { slug, text }. Linear's branch name is copied, because it changes with the issue's title.
export function newTask({ id, title, url, branch }) {
  const slug = branch.split("/").at(-1).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    slug: slug || id.toLowerCase(),
    text: `# ${title.replace(/\s+/g, " ").trim()}\n\nSource: ${id} (${url})\nBranch: ${branch}\n`,
  };
}

// The task of an issue, or null.
export const issueTask = (issue, tasks) => tasks.find((task) => isIssue(issue, sourceKey(task.source))) ?? null;
