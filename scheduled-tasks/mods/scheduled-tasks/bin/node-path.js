// Which path of node to write into a launchd job.
//
// process.execPath has no symlinks, so for Homebrew it is .../Cellar/node/<version>/bin/node, which an upgrade removes.
// Homebrew keeps the link .../opt/node to the current version.

import { realpathSync } from "node:fs";
import { unlessMissing } from "./files.js";

export function stableNode(file) {
  const link = file.replace(/\/Cellar\/([^/]+)\/[^/]+\/bin\/node$/, "/opt/$1/bin/node");
  return unlessMissing(() => realpathSync(link)) === file ? link : file;
}
