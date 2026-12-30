// Turns a schedule, as it is written in a task file, into the choices of the edit dialog and back.
//
//   TRIGGERS, REPEATS, DAYS    options for the menus, and the days in the order of the week
//   readTrigger                { trigger, repeat, days, time, minute }. For a schedule that is wrong, trigger is its text,
//                              so that saving something else doesn't change it. An empty one becomes daily 09:00
//   writeTrigger               the schedule for these choices
//   triggerError               what is wrong with them, or null
//   toggleDay                  the days with this one added or removed
//
// No Herdr imports, so node can load it.

import { parseSchedule } from "../shared/task-file.js";

export const TRIGGERS = [["schedule", "Schedule", "Runs at set times"], ["manual", "On demand", "Runs only when you start it"]];
export const REPEATS = [["daily", "Daily"], ["weekdays", "Weekdays"], ["days", "Chosen days"], ["hourly", "Hourly"]];
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const START = { trigger: "schedule", repeat: "daily", days: ["mon"], time: "09:00", minute: "00" };

export function readTrigger(schedule) {
  if (!schedule) return START;
  let type;
  try {
    ({ type } = parseSchedule(schedule));
  } catch {
    return { ...START, trigger: schedule };
  }
  if (type === "manual") return { ...START, trigger: "manual" };
  // Kept as its text, because the menus can't set it yet.
  if (type === "once") return { ...START, trigger: schedule };
  const [when, time] = schedule.split(" ");
  if (type === "hourly") return { ...START, repeat: "hourly", minute: time.slice(1) };
  if (when === "daily" || when === "weekdays") return { ...START, repeat: when, time };
  return { ...START, repeat: "days", days: when.split(","), time };
}

// So that 8:00 is fine too.
const twoDigits = (text) => text.trim().replace(/^\d(?=:|$)/, "0$&");

export function writeTrigger({ trigger, repeat, days, time, minute }) {
  if (trigger !== "schedule") return trigger;
  if (repeat === "hourly") return `hourly :${twoDigits(minute)}`;
  return `${repeat === "days" ? days.join(",") : repeat} ${twoDigits(time)}`;
}

export function triggerError({ trigger, repeat, days, time, minute }) {
  if (trigger !== "schedule") return null;
  if (repeat === "hourly") return /^[0-5]\d$/.test(twoDigits(minute)) ? null : "The minute must be 00 to 59";
  if (repeat === "days" && !days.length) return "Choose at least one day";
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(twoDigits(time)) ? null : "The time must be like 08:00";
}

export const toggleDay = (days, day) => DAYS.filter((x) => days.includes(x) !== (x === day));
