// The skills that a prompt can call in a folder, as Claude Code finds them: https://code.claude.com/docs/en/skills
// It leaves out old command files and plugins that keep their skills outside skills/. Those can still be typed.

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { readText, unlessMissing } from "./files.js";

const readJson = (file) => JSON.parse(readText(file) ?? "null");

// A list of { name, description }, by name. Without a usable folder, only the skills that work everywhere.
export function skillsIn(folder) {
  const claude = join(homedir(), ".claude"), projects = isAbsolute(folder) && existsSync(folder) ? foldersInRepo(folder) : [];
  const found = new Map();
  // The person's own come first, because they win over a project's with the same name.
  for (const dir of [claude, ...projects.map((project) => join(project, ".claude"))]) {
    for (const skill of readSkills(join(dir, "skills"))) if (!found.has(skill.name)) found.set(skill.name, skill);
  }
  for (const { name, path } of pluginsFor(claude, projects)) {
    for (const skill of readSkills(join(path, "skills"), `${name}:`)) found.set(skill.name, skill);
  }
  return [...found.values()].sort((a, b) => a.name < b.name ? -1 : 1);
}

// The folder and its parents up to the root of its repo, or only the folder outside a repo.
function foldersInRepo(folder) {
  const folders = [];
  for (let dir = folder; ; dir = dirname(dir)) {
    folders.push(dir);
    if (existsSync(join(dir, ".git"))) return folders;
    if (dir === dirname(dir)) return [folder];
  }
}

// The folder's name always works as the command, also when the skill gives itself another name.
function readSkills(dir, prefix = "") {
  return (unlessMissing(() => readdirSync(dir)) ?? []).flatMap((name) => {
    const fields = readText(join(dir, name, "SKILL.md"))?.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
    if (fields === undefined || /^user-invocable:\s*false\s*$/m.test(fields)) return [];
    // A description over more lines starts with > or |, and is left out.
    const description = fields.match(/^description:[ \t]*([^>|\s].*)$/m)?.[1].trim().replace(/^(["'])(.*)\1$/, "$2") ?? "";
    return [{ name: prefix + name, description }];
  });
}

function pluginsFor(claude, projects) {
  const nearestLast = projects.toReversed().map((dir) => join(dir, ".claude"));
  const settings = [join(claude, "settings.json"),
    ...nearestLast.flatMap((dir) => [join(dir, "settings.json"), join(dir, "settings.local.json")])];
  const on = Object.assign({}, ...settings.map((file) => readJson(file)?.enabledPlugins));
  const installed = readJson(join(claude, "plugins/installed_plugins.json"))?.plugins ?? {};
  return Object.entries(installed).filter(([id]) => on[id] === true).flatMap(([id, copies]) => {
    const copy = copies.find(({ projectPath }) => projects.includes(projectPath)) ?? copies.find(({ scope }) => scope === "user");
    return copy ? [{ name: id.split("@")[0], path: copy.installPath }] : [];
  });
}
