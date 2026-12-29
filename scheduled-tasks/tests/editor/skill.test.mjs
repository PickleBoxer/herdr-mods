import assert from "node:assert/strict";
import { test } from "node:test";
import { matching, withSkill } from "../../mods/scheduled-tasks/editor/skill.js";

test("puts the skill first, where Claude looks for it", () => {
  assert.equal(withSkill("", "brief"), "/brief");
  assert.equal(withSkill("  for today\nin short ", "brief"), "/brief for today\nin short");
});

test("replaces the skill that is there, but not a path", () => {
  assert.equal(withSkill("/old", "brief"), "/brief");
  assert.equal(withSkill("/tools:old for today", "a:b"), "/a:b for today");
  assert.equal(withSkill("/tmp/x is a file", "brief"), "/brief /tmp/x is a file");
});

test("finds skills by a part of their name", () => {
  const skills = [{ name: "brief" }, { name: "tools:Audit" }];
  assert.deepEqual(matching(skills, " AUD "), [skills[1]]);
  assert.deepEqual(matching(skills, ""), skills);
});
