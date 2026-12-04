// Nonlinear least-squares fitting (Levenberg–Marquardt) for small models.
// Shared across PLS 123 interactive activities.
//
//   model(x, p) -> predicted y for a single x, given parameter array p
//   returns { params, sse, rmse, r2, stderr, iterations, converged }

export function stats(model, xs, ys, p) {
  const n = xs.length;
  const mean = ys.reduce((a, b) => a + b, 0) / n;
  let sse = 0, sst = 0;
  for (let i = 0; i < n; i++) {
    const r = ys[i] - model(xs[i], p);
    sse += r * r;
    sst += (ys[i] - mean) ** 2;
  }
  return { sse, rmse: Math.sqrt(sse / n), r2: 1 - sse / sst };
}

function sseOf(model, xs, ys, p) {
  let s = 0;
  for (let i = 0; i < xs.length; i++) {
    const r = ys[i] - model(xs[i], p);
    s += r * r;
  }
  return Number.isFinite(s) ? s : Infinity;
}

function clamp(p, lower, upper) {
  return p.map((v, j) => Math.min(upper[j], Math.max(lower[j], v)));
}

function jacobian(model, xs, p, lower, upper) {
  // Forward differences, stepping inward if at the upper bound.
  const m = p.length;
  const J = xs.map(() => new Array(m).fill(0));
  for (let j = 0; j < m; j++) {
    let h = 1e-6 * Math.max(Math.abs(p[j]), 1e-4);
    if (p[j] + h > upper[j]) h = -h;
    const q = p.slice();
    q[j] += h;
    for (let i = 0; i < xs.length; i++) {
      J[i][j] = (model(xs[i], q) - model(xs[i], p)) / h;
    }
  }
  return J;
}

// Solve A x = b (small dense system) by Gaussian elimination with pivoting.
function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-300) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

function invert(A) {
  const n = A.length;
  const cols = [];
  for (let j = 0; j < n; j++) {
    const e = new Array(n).fill(0);
    e[j] = 1;
    const c = solve(A, e);
    if (!c) return null;
    cols.push(c);
  }
  return A.map((_, i) => cols.map(c => c[i]));
}

export function levenbergMarquardt(model, xs, ys, p0, opts = {}) {
  const m = p0.length;
  const lower = opts.lower ?? new Array(m).fill(-Infinity);
  const upper = opts.upper ?? new Array(m).fill(Infinity);
  const maxIter = opts.maxIter ?? 500;

  let p = clamp(p0, lower, upper);
  let sse = sseOf(model, xs, ys, p);
  let lambda = 1e-3;
  let converged = false;
  let it = 0;

  for (; it < maxIter; it++) {
    const J = jacobian(model, xs, p, lower, upper);
    const r = xs.map((x, i) => ys[i] - model(x, p));
    const JtJ = Array.from({ length: m }, (_, a) =>
      Array.from({ length: m }, (_, b) => J.reduce((s, row) => s + row[a] * row[b], 0)));
    const Jtr = Array.from({ length: m }, (_, a) => J.reduce((s, row, i) => s + row[a] * r[i], 0));

    let improved = false;
    for (let tries = 0; tries < 30; tries++) {
      const A = JtJ.map((row, a) => row.map((v, b) => (a === b ? v + lambda * Math.max(v, 1e-12) : v)));
      const delta = solve(A, Jtr);
      if (!delta) { lambda *= 10; continue; }
      const pNew = clamp(p.map((v, j) => v + delta[j]), lower, upper);
      const sseNew = sseOf(model, xs, ys, pNew);
      if (sseNew < sse) {
        const relDrop = (sse - sseNew) / Math.max(sse, 1e-300);
        const relStep = Math.max(...pNew.map((v, j) => Math.abs(v - p[j]) / Math.max(Math.abs(p[j]), 1e-12)));
        p = pNew;
        sse = sseNew;
        lambda = Math.max(lambda / 10, 1e-12);
        improved = true;
        if (relDrop < 1e-12 || relStep < 1e-10) converged = true;
        break;
      }
      lambda *= 10;
    }
    if (!improved || converged) { converged = true; break; }
  }

  // Standard errors from the covariance estimate s^2 (J^T J)^-1.
  let stderr = new Array(m).fill(NaN);
  const dof = xs.length - m;
  if (dof > 0) {
    const J = jacobian(model, xs, p, lower, upper);
    const JtJ = Array.from({ length: m }, (_, a) =>
      Array.from({ length: m }, (_, b) => J.reduce((s, row) => s + row[a] * row[b], 0)));
    const inv = invert(JtJ);
    if (inv) stderr = inv.map((row, j) => Math.sqrt(Math.max(0, row[j] * sse / dof)));
  }

  return { params: p, ...stats(model, xs, ys, p), stderr, iterations: it, converged };
}

// Run LM from several starting points and keep the best result.
export function multiStartFit(model, xs, ys, starts, opts) {
  let best = null;
  for (const p0 of starts) {
    const res = levenbergMarquardt(model, xs, ys, p0, opts);
    if (!best || res.sse < best.sse) best = res;
  }
  return best;
}
