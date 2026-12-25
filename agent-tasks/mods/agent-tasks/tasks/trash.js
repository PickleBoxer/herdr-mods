// Moves a task's folder to the Trash for the Tasks panel.
// No Herdr imports, so node can test it.

// Shell script that moves the folder $1 to the Trash (macOS, or gio on Linux).
export const TRASH = `
if command -v trash >/dev/null; then trash "$1"
elif command -v gio >/dev/null; then gio trash "$1"
else echo "Needs the trash or gio command" >&2; exit 1; fi`;
