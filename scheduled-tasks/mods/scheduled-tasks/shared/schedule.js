// Works with the schedule of a task, as parseTask in task-file.js returns it. All times are in this computer's time zone.
//
//   minutesLate    how many minutes ago the schedule's last time was. 0 for a manual one, which has no times
//   nextTime       the schedule's first time after now, or null for a manual one and for a single time that has passed
//   onceTime       the time of a schedule that runs once, or null for the others
//   isOtherYear    whether launchd started a schedule that runs once in a wrong year, because its jobs have no year
//
// No Herdr imports, so node can load it.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const onceTime = ({ type, year, month, day, hour, minute }) =>
  type === "once" ? new Date(year, month - 1, day, hour, minute) : null;

// Late in the same year is fine, because the Mac could have slept.
export function isOtherYear(schedule, now) {
  const time = onceTime(schedule);
  return time !== null && (now < time - DAY || now - time > 364 * DAY);
}

export function minutesLate(schedule, now) {
  // launchd could start a job slightly early. Without the extra minute, that would count from the time before.
  const last = lastTime(schedule, new Date(now.getTime() + MINUTE));
  return last ? Math.max(0, Math.floor((now - last) / MINUTE)) : 0;
}

export function nextTime(schedule, now) {
  const { type, days, hour, minute } = schedule;
  if (type === "manual") return null;
  if (type === "once") return onceTime(schedule) > now ? onceTime(schedule) : null;
  if (type === "hourly") {
    const time = new Date(now);
    time.setMinutes(minute, 0, 0);
    return time > now ? time : new Date(time.getTime() + HOUR);
  }
  // By date, as in lastTime.
  for (let ahead = 0; ahead <= 7; ahead++) {
    const time = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, hour, minute);
    if (time > now && days.includes(time.getDay())) return time;
  }
  return null;
}

function lastTime(schedule, now) {
  const { type, days, hour, minute } = schedule;
  if (type === "manual") return null;
  if (type === "once") return onceTime(schedule) <= now ? onceTime(schedule) : null;
  if (type === "hourly") {
    const time = new Date(now);
    time.setMinutes(minute, 0, 0);
    return time > now ? new Date(time - HOUR) : time;
  }
  // Goes back by date and not by 24 hours, because a day with a clock change is shorter or longer. The same weekday last
  // week is 7 days ago.
  for (let ago = 0; ago <= 7; ago++) {
    const time = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago, hour, minute);
    if (time <= now && days.includes(time.getDay())) return time;
  }
  return null;
}
