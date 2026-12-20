/** Eigenvalues and vectors of a symmetric n x n matrix by cyclic Jacobi rotations. Column m of `vectors` belongs to values[m]. */
export function jacobiEigen(src: Float64Array, n: number): { values: Float64Array; vectors: Float64Array } {
  const A = src.slice(), V = new Float64Array(n * n); for (let i = 0; i < n; i++) { V[i * n + i] = 1; for (let j = 0; j < i; j++) A[i * n + j] = A[j * n + i] = (A[i * n + j] + A[j * n + i]) / 2; }
  for (let sweep = 0; sweep < 40; sweep++) {
    let off = 0, dia = 0; for (let i = 0; i < n; i++) { dia += A[i * n + i] ** 2; for (let j = 0; j < i; j++) off += A[i * n + j] ** 2; } if (off <= 1e-22 * dia) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      const a = A[p * n + q]; if (Math.abs(a) < 1e-300) continue; const th = (A[q * n + q] - A[p * n + p]) / (2 * a), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const x = A[k * n + p], y = A[k * n + q]; A[k * n + p] = c * x - s * y; A[k * n + q] = s * x + c * y; } for (let k = 0; k < n; k++) { const x = A[p * n + k], y = A[q * n + k]; A[p * n + k] = c * x - s * y; A[q * n + k] = s * x + c * y; } for (let k = 0; k < n; k++) { const x = V[k * n + p], y = V[k * n + q]; V[k * n + p] = c * x - s * y; V[k * n + q] = s * x + c * y; }
    }
  }
  const values = new Float64Array(n); for (let i = 0; i < n; i++) values[i] = A[i * n + i]; return { values, vectors: V };
}
