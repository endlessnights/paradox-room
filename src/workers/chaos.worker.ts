/** Heavy computations of the hall of chaos. */
import { diagram, type DiagramRequest } from '../science/logistic';
import { failTime, type Table } from '../science/pinball';
import { serve } from './call';

export type ChaosRequest = ({ op: 'diagram' } & DiagramRequest) | { op: 'fail'; table: Table; start: number[]; limit: number; max: number };
serve<ChaosRequest, Float32Array>((q) => {
  if (q.op === 'diagram') { const d = diagram(q); return [d, [d.buffer as ArrayBuffer]]; }
  if (q.op === 'fail') { const out = new Float32Array(16); for (let n = 1; n < 16; n++) out[n] = failTime(q.table, q.start, n, q.limit, q.max); return [out, [out.buffer as ArrayBuffer]]; }
  throw new Error('unknown request');
});
