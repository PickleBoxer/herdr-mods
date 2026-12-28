// Small helpers for files.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// What read() returns, or null when the file or folder does not exist.
export function unlessMissing(read) {
  try {
    return read();
  } catch (e) {
    if (e.code === "ENOENT" || e.code === "ENOTDIR") return null;
    throw e;
  }
}

export const readText = (file) => unlessMissing(() => readFileSync(file, "utf8"));

// Replaces the file in one step, so that a reader never sees half of it.
export function writeText(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  const next = `${file}.${process.pid}.tmp`;
  writeFileSync(next, text);
  renameSync(next, file);
}
