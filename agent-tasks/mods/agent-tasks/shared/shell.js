// Runs programs through direnv, and tells what went wrong with one.
// No Herdr imports, so node can test it.

// Runs a command with the folder's direnv variables when its .envrc is allowed, else plain.
export const withDirenv = (command) => `direnv exec . true 2>/dev/null && exec direnv exec . ${command}
exec ${command}`;

// For exec's catch: a result like that of a program that failed.
export const failedRun = (e) => ({ code: 1, stdout: "", stderr: String(e) });

export const errorOf = ({ code, stderr }) => stderr.trim() || `exit code ${code}`;

// Only the last line, because direnv and others write theirs before it.
export const lastErrorOf = (result) => errorOf(result).split("\n").at(-1);
