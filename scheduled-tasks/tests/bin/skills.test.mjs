import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fakeHome } from "./fake-home.mjs";

function setUp(t) {
  const { home, agentSchedule } = fakeHome(t);
  const write = (file, text) => {
    mkdirSync(dirname(join(home, file)), { recursive: true });
    writeFileSync(join(home, file), text);
  };
  return {
    home, write,
    skill: (dir, fields = "") => write(join(dir, "SKILL.md"), `---\nname: x\n${fields}\n---\nText\n`),
    skills: (folder) => JSON.parse(agentSchedule("skills", folder).out),
  };
}
const names = (skills) => skills.map(({ name }) => name);

test("lists the person's skills and those of the folder's repo", (t) => {
  const { write, skill, skills } = setUp(t);
  skill(".claude/skills/brief", 'description: "Writes: a brief"');
  skill(".claude/skills/hidden", "user-invocable: false");
  write(".claude/skills/notes/README.md", "no skill");
  skill("code/.claude/skills/outside");
  skill("code/shop/.claude/skills/deploy");
  skill("code/shop/.claude/skills/brief", "description: Not this one");
  skill("code/shop/web/.claude/skills/audit");
  write("code/shop/.git/HEAD", "");
  assert.deepEqual(skills("~/code/shop/web"),
    [{ name: "audit", description: "" }, { name: "brief", description: "Writes: a brief" }, { name: "deploy", description: "" }]);
  assert.deepEqual(names(skills("~/code/shop")), ["brief", "deploy"]);
  for (const folder of ["", "~/missing", "code"]) assert.deepEqual(names(skills(folder)), ["brief"], folder);
});

test("lists the skills of plugins that are on for the folder", (t) => {
  const { home, write, skill, skills } = setUp(t);
  const plugin = (name, more) => {
    skill(`plugins/${name}/skills/go`);
    return [`${name}@shop`, [{ scope: "user", installPath: join(home, "plugins", name), ...more }]];
  };
  const project = { scope: "project", projectPath: join(home, "code/shop") };
  write(".claude/plugins/installed_plugins.json", JSON.stringify({ plugins: Object.fromEntries([
    plugin("on"), plugin("off"), plugin("unset"), plugin("local", project), plugin("elsewhere", { ...project, projectPath: "/other" })]) }));
  write(".claude/settings.json", JSON.stringify({ enabledPlugins: { "on@shop": true, "off@shop": false, "elsewhere@shop": true } }));
  write("code/shop/.claude/settings.json", JSON.stringify({ enabledPlugins: { "local@shop": true } }));
  assert.deepEqual(names(skills("~/code")), ["on:go"]);
  assert.deepEqual(names(skills("~/code/shop")), ["local:go", "on:go"]);
});
