// Splits and joins the message of an agent that is about to start.
// No Herdr imports, so node can test it.

// Text is the end of task that can be edited.
export const openingOf = (task, text) => task.slice(0, task.length - text.length);

export const withText = (task, text, typed) => `${openingOf(task, text)}${typed.trim()}`.trim();
