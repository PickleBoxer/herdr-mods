// Which path of node to write into a launchd job.
//
// process.execPath has no symlinks, so it has the version for Homebrew and fnm, and is gone when that version is removed.
// Both keep a link without the version. It is used only while it leads to this node. Any other path stays as it is, and
// jobError in jobs.js tells when it is gone.

import { realpathSync } from "node:fs";
import { unlessMissing } from "./files.js";

export function stableNode(file) {
  const link = file
    .replace(/\/Cellar\/([^/]+)\/[^/]+\/bin\/node$/, "/opt/$1/bin/node")
    .replace(/\/node-versions\/[^/]+\/installation\/bin\/node$/, "/aliases/default/bin/node");
  return unlessMissing(() => realpathSync(link)) === file ? link : file;
}
