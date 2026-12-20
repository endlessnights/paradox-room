/** Promise wrapper around a module worker. One worker per client, requests answered in order of completion. */
export class WorkerClient<Req, Res> {
  private w: Worker | null = null; private id = 0; private wait = new Map<number, { ok: (r: Res) => void; no: (e: Error) => void }>();
  constructor(private make: () => Worker) {}
  run(req: Req, transfer: Transferable[] = []): Promise<Res> {
    if (!this.w) { this.w = this.make(); this.w.onmessage = (e) => { const p = this.wait.get(e.data.id); if (!p) return; this.wait.delete(e.data.id); if (e.data.error) p.no(new Error(e.data.error)); else p.ok(e.data.result as Res); }; this.w.onerror = (e) => { for (const p of this.wait.values()) p.no(new Error(e.message)); this.wait.clear(); }; }
    const id = ++this.id; return new Promise<Res>((ok, no) => { this.wait.set(id, { ok, no }); this.w!.postMessage({ id, req }, transfer); });
  }
  get busy(): boolean { return this.wait.size > 0; }
  dispose(): void { this.w?.terminate(); this.w = null; this.wait.clear(); }
}
/** Call inside the worker file. The handler returns the result, or [result, transferables]. */
export function serve<Req, Res>(handler: (req: Req) => Res | [Res, Transferable[]] | Promise<Res | [Res, Transferable[]]>): void {
  (self as unknown as Worker).onmessage = async (e: MessageEvent) => {
    try { const r = await handler(e.data.req as Req); if (Array.isArray(r) && r.length === 2 && Array.isArray(r[1])) (self as unknown as Worker).postMessage({ id: e.data.id, result: r[0] }, r[1] as Transferable[]); else (self as unknown as Worker).postMessage({ id: e.data.id, result: r }); }
    catch (err) { (self as unknown as Worker).postMessage({ id: e.data.id, error: String((err as Error)?.stack ?? err) }); }
  };
}
