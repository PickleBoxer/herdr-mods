// How long a run took, as text. Empty for a run without an end.
// No Herdr imports, so node can load it.

export function duration({ started, ended }) {
  if (!ended) return "";
  const seconds = Math.round((new Date(ended) - new Date(started)) / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}
