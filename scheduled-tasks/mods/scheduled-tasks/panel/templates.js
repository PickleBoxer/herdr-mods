// Tasks to start from.
//
//   TEMPLATES      { name, icon, title, about, schedule, prompt }. The name is the one that the dialog suggests,
//                  and the prompt is a list of lines
//   newTask        what the dialog needs to open with a template, in this folder
//   templateTime   when it runs, for a person
//
// They only read, and work as they are in a repo on GitHub. No Herdr imports, so node can load it.

import { NEW_TASK, parseSchedule, writeFields } from "../shared/task-file.js";
import { repeats } from "./text.js";

const READ_ONLY = "Only read: do not change files, and do not write to GitHub.";

export const TEMPLATES = [
  {
    name: "daily-briefing", icon: "sunrise", title: "Daily briefing", schedule: "weekdays 08:00",
    about: "What needs your attention today across pull requests, checks and issues.",
    prompt: [
      "Summarize what needs my attention in this repo today: my open pull requests, their failing checks and new reviews, " +
      "and the issues assigned to me that changed since the last workday.",
      "Use gh.",
      "Put the most urgent first, with links.",
    ],
  },
  {
    name: "review-queue", icon: "pull", title: "Review queue", schedule: "weekdays 09:00",
    about: "Reads the pull requests that wait for your review and says what to look at first.",
    prompt: [
      "List the pull requests in this repo that wait for my review, oldest first.",
      "Use gh.",
      "Read the diff of each one, and say in a few lines what it does, what is risky and where to look first.",
    ],
  },
  {
    name: "dependency-check", icon: "package", title: "Dependency check", schedule: "mon 09:00",
    about: "Finds outdated packages and security notices, and suggests the updates.",
    prompt: [
      "Find the outdated dependencies of this project and the ones with a security notice.",
      "List security notices first, then major updates, and say for each what the update could break.",
      "Do not install or update anything.",
    ],
  },
  {
    name: "weekly-review", icon: "checks", title: "Weekly review", schedule: "fri 16:00",
    about: "A Friday summary of what was merged and what is still open.",
    prompt: [
      "Summarize this week in this repo: what was merged since Monday, grouped by topic, " +
      "and which pull requests are still open and what they wait for.",
      "Use gh.",
    ],
  },
  {
    name: "failing-checks", icon: "alert", title: "Failing checks", schedule: "hourly :00",
    about: "Looks at failed CI runs on the main branch and explains the cause.",
    prompt: [
      "Look for CI runs on the default branch of this repo that failed in the last hour.",
      "Use gh.",
      "For each, read the log, explain the likely cause and name the commit that brought it.",
      "If none failed, say only that.",
    ],
  },
  {
    name: "watch-topic", icon: "eye", title: "Watch a topic", schedule: "daily 09:00",
    about: "Looks for news about the project's framework. Change the text to watch something else.",
    prompt: [
      "Search the web for news from the last day about the main framework of this project: releases, " +
      "security notices and important discussions.",
      "Give a short summary with links.",
      "If there is nothing new, say only that.",
    ],
  },
];

export function newTask({ name, schedule, prompt }, folder) {
  const fields = { schedule, permissions: "auto", deny: "Edit, Write", prompt: [...prompt, READ_ONLY].join("\n") };
  return { suggested: name, folder, text: writeFields(NEW_TASK, fields) };
}

export const templateTime = ({ schedule }) => repeats({ details: { schedule: parseSchedule(schedule) } });
