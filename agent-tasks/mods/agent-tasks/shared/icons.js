// Where an icon's file is: in this mod or in Herdr's workspace-chrome.
// No Herdr imports, so node can test it.

const OWN = ["comment", "linear", "play", "pulls", "refresh", "tasks", "trash"];

export const iconPath = (name) => `mods/${OWN.includes(name) ? "agent-tasks/icons" : "workspace-chrome"}/${name}.svg`;
