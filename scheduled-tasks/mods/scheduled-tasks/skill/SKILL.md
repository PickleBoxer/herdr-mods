---
name: schedule-task
description: Create or change a scheduled task that starts Claude Code in a Herdr terminal on this Mac, at set times or on demand. Use when the user asks to schedule a prompt or skill, to run an agent every day, on weekdays or every hour, or to change such a task. Not for cloud schedules, a loop in the current session, or work to do now.
---

# Schedule a task

The `scheduled-tasks` mod for Herdr runs these tasks, and its script carries the current manual. Read it before acting; don't work from memory:

```sh
~/.config/herdr-app/mods/scheduled-tasks/bin/agent-schedule --skill
```

If that file does not exist, stop and tell the user that the mod is not installed.

Never enable or start a task before the user has seen the finished task and said yes to it. The first request to schedule something is not that yes.
