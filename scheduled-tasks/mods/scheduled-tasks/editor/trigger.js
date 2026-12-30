// Turns a schedule, as it is written in a task file, into the choices of the edit dialog and back.
//
//   TRIGGERS, REPEATS, DAYS    options for the menus, and the days in the order of the week
//   readTrigger                { trigger, repeat, days, date, time, minute }. For a schedule that is wrong, trigger is its text,
//                              so that saving something else doesn't change it. An empty one becomes daily 09:00.
//                              The date is tomorrow until the schedule has one
//   writeTrigger               the schedule for these choices
//   triggerError               what is wrong with them, or null. A single time that has passed is fine only when the file
//                              already has it, so that the rest of a task that is done can still be changed
//   toggleDay                  the days with this one added or removed
//
// No Herdr imports, so node can load it.

import { onceTime } from "../shared/schedule.js";
import { parseSchedule } from "../shared/task-file.js";

export const TRIGGERS = [["schedule", "Schedule", "Runs at set times"], ["manual", "On demand", "Runs only when you start it"]];
export const REPEATS = [["daily", "Daily"], ["weekdays", "Weekdays"], ["days", "Chosen days"], ["hourly", "Hourly"], ["once", "Once"]];
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const START = { trigger: "schedule", repeat: "daily", days: ["mon"], time: "09:00", minute: "00" };

export function readTrigger(schedule, now = new Date()) {
  const start = { ...START, date: tomorrow(now) };
  if (!schedule) return start;
  let type;
  try {
    ({ type } = parseSchedule(schedule));
  } catch {
    return { ...start, trigger: schedule };
  }
  if (type === "manual") return { ...start, trigger: "manual" };
  if (type === "once") {
    const [, date, time] = schedule.split(" ");
    return { ...start, repeat: "once", date, time };
  }
  const [when, time] = schedule.split(" ");
  if (type === "hourly") return { ...start, repeat: "hourly", minute: time.slice(1) };
  if (when === "daily" || when === "weekdays") return { ...start, repeat: when, time };
  return { ...start, repeat: "days", days: when.split(","), time };
}

// So that 8:00 is fine too.
const twoDigits = (text) => text.trim().replace(/^\d(?=:|$)/, "0$&");

// Also for 2027-1-5.
const fullDate = (text) => text.trim().split("-").map(twoDigits).join("-");

function tomorrow(now) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return fullDate([day.getFullYear(), day.getMonth() + 1, day.getDate()].join("-"));
}

export function writeTrigger({ trigger, repeat, days, date, time, minute }) {
  if (trigger !== "schedule") return trigger;
  if (repeat === "hourly") return `hourly :${twoDigits(minute)}`;
  if (repeat === "once") return `once ${fullDate(date)} ${twoDigits(time)}`;
  return `${repeat === "days" ? days.join(",") : repeat} ${twoDigits(time)}`;
}

export function triggerError(choices, before = "", now = new Date()) {
  const { trigger, repeat, days, time, minute } = choices;
  if (trigger !== "schedule") return null;
  if (repeat === "hourly") return /^[0-5]\d$/.test(twoDigits(minute)) ? null : "The minute must be 00 to 59";
  if (repeat === "days" && !days.length) return "Choose at least one day";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(twoDigits(time))) return "The time must be like 08:00";
  return repeat === "once" ? onceError(writeTrigger(choices), before, now) : null;
}

function onceError(schedule, before, now) {
  try {
    return onceTime(parseSchedule(schedule)) > now || schedule === before ? null : "This time has passed";
  } catch {
    return "The date must be a real one, like 2027-01-05";
  }
}

export const toggleDay = (days, day) => DAYS.filter((x) => days.includes(x) !== (x === day));
