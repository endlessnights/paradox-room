/** Pictures of the anamorphosis table, drawn on canvases. */
const TAU = Math.PI * 2;

export function painting(art: HTMLCanvasElement, what: string): void {
  const c = art.getContext('2d')!, W = art.width, H = art.height;
  c.save(); c.clearRect(0, 0, W, H); c.lineJoin = c.lineCap = 'round';
  const path = (p: number[], close = true) => { c.beginPath(); c.moveTo(p[0] * W, p[1] * H); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i] * W, p[i + 1] * H); if (close) c.closePath(); };
  const oval = (x: number, y: number, a: number, b: number, r = 0) => { c.beginPath(); c.ellipse(x * W, y * H, a * W, b * W, r, 0, TAU); };
  if (what === 'cat') {
    const g = c.createRadialGradient(W / 2, H * 0.45, 60, W / 2, H / 2, W * 0.75); g.addColorStop(0, '#e9b23c'); g.addColorStop(1, '#c4571f'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#f5d98a55'; c.lineWidth = 14; for (let i = 1; i < 8; i++) { c.beginPath(); c.arc(W / 2, H * 0.5, i * 95, 0, TAU); c.stroke(); }
    c.fillStyle = '#1d222c'; for (const s of [-1, 1]) { path([0.5 + s * 0.31, 0.5, 0.5 + s * 0.33, 0.07, 0.5 + s * 0.06, 0.3]); c.fill(); } oval(0.5, 0.56, 0.33, 0.3); c.fill();
    c.fillStyle = '#c98a86'; for (const s of [-1, 1]) { path([0.5 + s * 0.26, 0.36, 0.5 + s * 0.285, 0.165, 0.5 + s * 0.15, 0.285]); c.fill(); }
    c.fillStyle = '#f3ede0'; for (const s of [-1, 1]) { oval(0.5 + s * 0.075, 0.71, 0.095, 0.078); c.fill(); } path([0.5, 0.33, 0.545, 0.6, 0.455, 0.6]); c.fill();
    for (const s of [-1, 1]) {
      c.fillStyle = '#a6d13c'; oval(0.5 + s * 0.155, 0.5, 0.083, 0.07, s * -0.22); c.fill(); c.fillStyle = '#0c0e12'; oval(0.5 + s * 0.155, 0.5, 0.026, 0.066); c.fill(); c.fillStyle = '#fff'; oval(0.52 + s * 0.155, 0.47, 0.014, 0.014); c.fill();
    }
    c.fillStyle = '#d2656a'; path([0.46, 0.63, 0.54, 0.63, 0.5, 0.685]); c.fill(); c.strokeStyle = '#1d222c'; c.lineWidth = 10; path([0.5, 0.685, 0.5, 0.73], false); c.stroke();
    for (const s of [-1, 1]) {
      c.strokeStyle = '#1d222c'; c.lineWidth = 10; c.beginPath(); c.arc((0.5 + s * 0.045) * W, 0.73 * H, 0.045 * W, 0.15, Math.PI - 0.15); c.stroke(); c.strokeStyle = '#f3ede0'; c.lineWidth = 6;
      for (const a of [-0.13, 0.03, 0.19]) { c.beginPath(); c.moveTo((0.5 + s * 0.12) * W, (0.7 + a * 0.2) * H); c.quadraticCurveTo((0.5 + s * 0.3) * W, (0.68 + a * 0.6) * H, (0.5 + s * 0.46) * W, (0.7 + a) * H); c.stroke(); }
    }
  } else if (what === 'ship') {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#12233f'); g.addColorStop(0.62, '#d98345'); g.addColorStop(0.66, '#f0c069'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = '#f7e9b8'; oval(0.76, 0.22, 0.075, 0.075); c.fill(); for (let i = 0; i < 40; i++) { oval((i * 0.618) % 1, ((i * 0.377) % 1) * 0.45, 0.003, 0.003); c.fill(); }
    c.fillStyle = '#4a2413'; path([0.16, 0.66, 0.86, 0.66, 0.76, 0.82, 0.26, 0.82]); c.fill(); c.strokeStyle = '#d8a24a'; c.lineWidth = 10; path([0.18, 0.69, 0.84, 0.69], false); c.stroke();
    c.strokeStyle = '#2b150b'; c.lineWidth = 14; for (const x of [0.34, 0.54, 0.7]) { path([x, 0.66, x, 0.14 + Math.abs(x - 0.54) * 0.4], false); c.stroke(); }
    for (const [x, w, y0, y1] of [[0.34, 0.1, 0.25, 0.6], [0.54, 0.125, 0.18, 0.6], [0.7, 0.085, 0.27, 0.6]]) for (let i = 0; i < 2; i++) {
      const a = y0 + ((y1 - y0) * i) / 2, b = y0 + ((y1 - y0) * (i + 0.9)) / 2, v = w * (0.8 + i * 0.25), m = ((a + b) / 2) * H; c.fillStyle = i ? '#f4ead2' : '#e2d2b0';
      c.beginPath(); c.moveTo((x - v) * W, a * H); c.lineTo((x + v) * W, a * H); c.quadraticCurveTo((x + v * 1.3) * W, m, (x + v) * W, b * H); c.quadraticCurveTo(x * W, (b - 0.035) * H, (x - v) * W, b * H); c.quadraticCurveTo((x - v * 0.7) * W, m, (x - v) * W, a * H); c.fill();
    }
    c.fillStyle = '#b3261c'; path([0.54, 0.14, 0.66, 0.165, 0.54, 0.19]); c.fill();
    for (let j = 0; j < 4; j++) { c.fillStyle = ['#1f5c74', '#17495f', '#103748', '#0a2735'][j]; c.beginPath(); c.moveTo(0, H); for (let i = 0; i <= 60; i++) c.lineTo((i / 60) * W, (0.79 + j * 0.055 - Math.abs(Math.sin(i * 0.2 + j)) * 0.035) * H); c.lineTo(W, H); c.fill(); }
  } else if (what === 'grid') {
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { c.fillStyle = (i + j) % 2 ? '#1c2b3a' : '#f0e6cc'; c.fillRect((i * W) / 8, (j * H) / 8, W / 8 + 1, H / 8 + 1); }
    c.strokeStyle = '#c0392b'; c.lineWidth = 22; c.beginPath(); c.arc(W / 2, H / 2, H * 0.36, 0, TAU); c.stroke(); c.strokeStyle = '#d8a24a'; path([0.5, 0, 0.5, 1], false); c.stroke(); path([0, 0.5, 1, 0.5], false); c.stroke();
  } else {
    c.fillStyle = '#f2e7cd'; c.fillRect(0, 0, W, H); c.strokeStyle = '#b79a63'; c.lineWidth = 8; c.setLineDash([26, 22]); c.strokeRect(24, 24, W - 48, H - 48);
  }
  c.restore();
}

/** Enamel emblem for the hanging shards, filling the whole square behind its circle. */
export function emblem(): HTMLCanvasElement {
  const S = 1600, v = document.createElement('canvas'); v.width = v.height = S;
  const c = v.getContext('2d')!, O = S / 2, ring = (r: number, f: string) => { c.fillStyle = f; c.beginPath(); c.arc(O, O, r * O, 0, TAU); c.fill(); };
  c.fillStyle = '#c8963c'; c.fillRect(0, 0, S, S); ring(0.975, '#14264a'); ring(0.8, '#c8963c'); ring(0.785, '#f1e6cb');
  for (let i = 0; i < 72; i += 2) { const a = (i / 72) * TAU, b = ((i + 1) / 72) * TAU; c.fillStyle = '#14264a'; c.beginPath(); c.arc(O, O, 0.785 * O, a, b); c.arc(O, O, 0.735 * O, b, a, true); c.fill(); }
  ring(0.725, '#c8963c'); ring(0.712, '#1c5a63'); c.strokeStyle = '#2f7c84'; c.lineWidth = 3;
  for (let i = 0; i < 48; i++) { const a = (i / 48) * TAU; c.beginPath(); c.moveTo(O, O); c.lineTo(O + Math.cos(a) * 0.712 * O, O + Math.sin(a) * 0.712 * O); c.stroke(); }
  const star = (n: number, r: number, q: number, off: number, a: string, b: string) => {
    const p = (ang: number, rr: number): [number, number] => [O + Math.cos(ang) * rr * O, O + Math.sin(ang) * rr * O];
    for (let i = 0; i < n; i++) { const t = ((i + off) / n) * TAU - Math.PI / 2; for (const s of [-1, 1]) { c.fillStyle = s < 0 ? a : b; c.beginPath(); c.moveTo(O, O); c.lineTo(...p(t, r)); c.lineTo(...p(t + (s * Math.PI) / n, q)); c.closePath(); c.fill(); } }
  };
  star(8, 0.52, 0.2, 0.5, '#e0b65c', '#8d5f1e'); star(8, 0.69, 0.24, 0, '#f6ecd4', '#b3261c'); ring(0.15, '#c8963c'); ring(0.135, '#14264a'); ring(0.09, '#f6ecd4'); ring(0.05, '#b3261c');
  const text = 'ОТСЮДА ВСЁ СХОДИТСЯ  ✦  FROM HERE IT ALL ADDS UP  ✦  '; c.fillStyle = '#f1d793'; c.font = `700 ${0.105 * O}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  const w = [...text].map((ch) => c.measureText(ch).width + 6), sum = w.reduce((a, b) => a + b, 0); let a = -Math.PI;
  for (let i = 0; i < text.length; i++) { const h = ((w[i] / sum) * TAU) / 2; a += h; c.save(); c.translate(O + Math.cos(a) * 0.888 * O, O + Math.sin(a) * 0.888 * O); c.rotate(a + Math.PI / 2); c.fillText(text[i], 0, 0); c.restore(); a += h; }
  return v;
}
