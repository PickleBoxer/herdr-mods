// Stands in for the herdr module, which node can't load. Set the functions a test needs on herdr, then import the file
// under test with await import().
import { registerHooks } from "node:module";

const NAMES = ["agents", "appHome", "checking", "exec", "focused", "hc", "knownAgents", "layout", "notify", "openOverlay", "panes",
  "props", "run", "shared", "spaces", "terminals", "window"];
export const herdr = { checking: () => false, window: () => ({ visible: true }), props: () => ({ overlay: 1 }) };
globalThis.fakeHerdr = herdr;
const source = NAMES.map((name) => `export const ${name} = (...args) => globalThis.fakeHerdr.${name}(...args);`).join("\n");
registerHooks({ resolve: (name, context, next) => name === "herdr"
  ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true } : next(name, context) });
