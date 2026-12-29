// How much of the tab row the board switch takes.
// No Herdr imports, so node can test it.

// With the count and the 17 px line after it.
export const LABELS = 195, ICONS = 102;
// What the active tab keeps, as in main.js, and all panel buttons as icons: the switch loses its labels before they hide.
const TAB = 110, PANELS = 220;

// Room is what the tabs, the panel buttons and the switch have together. 0 hides the switch.
export const switchWidth = (room) => room >= TAB + PANELS + LABELS ? LABELS : room >= TAB + ICONS ? ICONS : 0;
