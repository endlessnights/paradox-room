export type Listener<T> = (value: T) => void;

/** Tiny typed event emitter. */
export class Emitter<M extends object> {
  private map = new Map<keyof M, Set<Listener<any>>>();
  on<K extends keyof M>(key: K, fn: Listener<M[K]>): () => void {
    let set = this.map.get(key);
    if (!set) this.map.set(key, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }
  emit<K extends keyof M>(key: K, value: M[K]): void {
    const set = this.map.get(key);
    if (set) for (const fn of [...set]) fn(value);
  }
  clear(): void { this.map.clear(); }
}
