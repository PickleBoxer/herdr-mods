// node --test agent-tasks/tests/tasks/question.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { question } from "../../mods/agent-tasks/tasks/question.js";

test("what a waiting agent asks", () => {
  const line = "─".repeat(60), dashes = "╌".repeat(60), foot = "\n\n tab to amend · esc to cancel\n";
  const history = "❯ Do these:\n  1. one\n  2. two\n\n⏺ Working on it\n";
  assert.equal(question(`${history}${line}\n  Ask · Database\n\n  Which database should\n  the export use?\n    1. Postgres\n       Good for shared access.\n  ❯ 2. SQLite\n       One file.\n    3. Type something else${foot}`),
    "Which database should the export use?");
  assert.equal(question(`${line}\n Create file\n ../a.txt\n\n${dashes}\n  1 hello\n${dashes}\n\n Do you want to create a.txt?\n ❯ 1. Yes\n   2. No${foot}`),
    "Do you want to create a.txt?");
  assert.equal(question(`${line}\n Bash command\n Set the mode\n\n${dashes}\n touch /tmp/a &&\n chmod 700 /tmp/a\n${dashes}\n\n Do you want to proceed?\n ❯ 1. Yes\n   2. No${foot}`),
    "Allow this? touch /tmp/a && chmod 700 /tmp/a");
  assert.equal(question(`${history}${line}\n❯ \n${line}`), null);
  assert.equal(question(""), null);
});
