// Reads values by key, each at most once per interval, and keeps the last ones.
// No Herdr imports, so node can test it.

export class TimedReads {
  // Every is in milliseconds. First is the value until the first answer.
  constructor(every, first = null) {
    this.every = every;
    this.first = first;
    this.reads = new Map(); // { at, running, value } by key, with at when the last read started.
  }

  value(key) { return this.reads.get(key)?.value ?? this.first; }
  values() { return [...this.reads].map(([key, x]) => [key, x.value]); }
  isRunning() { return [...this.reads.values()].some((x) => x.running); }

  // Read gets the last value and returns the next one. Done runs after it. Now reads before it is due. Returns whether
  // a read started.
  read(cx, key, read, done, now = false) {
    const last = this.reads.get(key);
    if (last && (last.running || (!now && Date.now() - last.at < this.every))) return false;
    const next = { at: Date.now(), running: true, value: this.value(key) };
    this.reads.set(key, next);
    cx.spawn(async (cx) => {
      try { next.value = await read(next.value); } finally { next.running = false; }
      done(cx);
    });
    return true;
  }
}
