// Picks a skill for a prompt.
//
//   matching    the skills with this text in their name
//   withSkill   the prompt with this skill first, because Claude reads a skill only there. Replaces the one that is there
//
// No Herdr imports, so node can load it.

export function matching(skills, text) {
  const wanted = text.trim().toLowerCase();
  return skills.filter(({ name }) => name.toLowerCase().includes(wanted));
}

export const withSkill = (prompt, name) => `/${name} ${prompt.trim().replace(/^\/[\w:.-]+(?=\s|$)/, "").trim()}`.trim();
