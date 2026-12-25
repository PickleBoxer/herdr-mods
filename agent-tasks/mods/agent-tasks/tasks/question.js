// What the Tasks panel shows of a waiting agent's screen.
// No Herdr imports, so `node --test agent-tasks/tests/tasks/question.test.mjs` can run it.

// What a waiting agent asks, from its screen: the text above its last list of numbered options with a cursor, as
// Claude Code draws them. "Do you want to proceed?" says nothing on its own, so then what it wants to run. Else null.
export function question(screen) {
  const lines = screen.split(/\r?\n/).map((l) => l.trim());
  const cursor = lines.findLastIndex((l) => /^[❯›]\s*\d+\.\s/.test(l));
  const first = lines.findLastIndex((l, i) => i <= cursor && /^([❯›]\s*)?1\.\s/.test(l));
  if (first < 0) return null;
  // The paragraph that ends at or above a line.
  const above = (at) => {
    const rule = (l) => /^[─╌━]{3,}/.test(l), text = [];
    while (at >= 0 && !lines[at]) at--;
    for (; at >= 0 && lines[at] && !rule(lines[at]); at--) text.unshift(lines[at]);
    return { text: text.join(" "), next: at };
  };
  const asked = above(first - 1);
  let text = asked.text;
  if (/^Do you want to proceed\?$/i.test(text)) {
    let at = asked.next;
    while (at >= 0 && (!lines[at] || /^╌{3,}/.test(lines[at]))) at--;
    const wants = above(at).text;
    if (wants) text = `Allow this? ${wants}`;
  }
  return text ? text.slice(0, 300) : null;
}
