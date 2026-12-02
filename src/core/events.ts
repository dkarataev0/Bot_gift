type Handler = (...args: any[]) => void;

/** Tiny event emitter (no Phaser dependency so logic stays testable in Node). */
export class Emitter {
  private map = new Map<string, Set<Handler>>();
  on(ev: string, fn: Handler): () => void {
    let set = this.map.get(ev);
    if (!set) this.map.set(ev, (set = new Set()));
    set.add(fn);
    return () => this.off(ev, fn);
  }
  off(ev: string, fn: Handler): void {
    this.map.get(ev)?.delete(fn);
  }
  emit(ev: string, ...args: any[]): void {
    const set = this.map.get(ev);
    if (!set) return;
    for (const fn of [...set]) fn(...args);
  }
  clear(): void {
    this.map.clear();
  }
}
