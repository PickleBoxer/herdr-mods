// Sorts the agents into the board's columns.
// No Herdr imports, so node can test it.

const COLUMNS = [
  { name: "Needs you", color: "blocked", statuses: ["blocked", "done"] },
  { name: "In progress", color: "working", statuses: ["working"] },
];

// Drops the status glyph that agents put before their title.
const clean = (title) => (title ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").trim();

// An unnamed tab is called by its number, or after its program.
export function cardTitle({ name, tab, title, program }) {
  const named = tab && !/^\d+$/.test(tab) && tab !== program?.name;
  return name || (named ? tab : clean(title)) || program?.name || "Agent";
}

// Agents are those of allAgents(). Idle ones have no card. The one that changed last comes first within a status.
export const columns = (agents) => COLUMNS.map(({ name, color, statuses }) => ({
  name, color,
  agents: agents.filter((a) => statuses.includes(a.status))
    .toSorted((a, b) => statuses.indexOf(a.status) - statuses.indexOf(b.status) || (b.since ?? 0) - (a.since ?? 0)),
}));
