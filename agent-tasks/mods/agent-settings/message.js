// Splits and joins the message of an agent that is about to start.
// No Herdr imports, so `node --test agent-tasks/tests/agent-settings/message.test.mjs` can run it.

// The part before the text, which stays, because the Tasks panel finds the task in it.
export const openingOf = (task, text) => task.slice(0, task.length - text.length);

export const withText = (task, text, typed) => `${openingOf(task, text)}${typed.trim()}`.trim();
