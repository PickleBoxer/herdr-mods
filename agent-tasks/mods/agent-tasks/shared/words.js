// The filter of the Linear and PRs panels.
// No Herdr imports, so node can test it.

// Typed is what the person typed. Every word of it must be somewhere in text.
export const hasWords = (text, typed) => typed.toLowerCase().split(/\s+/).every((word) => text.toLowerCase().includes(word));
