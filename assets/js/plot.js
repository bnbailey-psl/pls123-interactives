// Minimal dependency-free SVG charting helpers for PLS 123 activities.

const NS = 'http://www.w3.org/2000/svg';

export function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

export function niceTicks(min, max, count = 6) {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => span / s <= count) ?? 10 * mag;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) {
    ticks.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
  }
  return ticks;
}

/**
 * A 2-D chart with linear axes. Call setDomain() then draw into the layers:
 *   chart.layers.guides, chart.layers.lines, chart.layers.points, chart.layers.overlay
 */
export class Chart {
  constructor(container, { width = 720, height = 440, margin, xLabel = '', yLabel = '', ariaLabel = '' } = {}) {
    this.width = width;
    this.height = height;
    this.m = Object.assign({ top: 16, right: 20, bottom: 56, left: 72 }, margin);
    this.svg = el('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': ariaLabel, class: 'chart' }, container);
    this.gGrid = el('g', { class: 'grid' }, this.svg);
    this.gAxes = el('g', { class: 'axes' }, this.svg);
    const clipId = 'clip-' + Math.random().toString(36).slice(2);
    const defs = el('defs', {}, this.svg);
    this.clipRect = el('rect', {}, el('clipPath', { id: clipId }, defs));
    const plot = el('g', { 'clip-path': `url(#${clipId})` }, this.svg);
    this.layers = {
      guides: el('g', { class: 'guides' }, plot),
      lines: el('g', { class: 'lines' }, plot),
      points: el('g', { class: 'points' }, this.svg),   // unclipped so markers at edges aren't cut
      overlay: el('g', { class: 'overlay' }, this.svg),
    };
    this.xLabel = xLabel;
    this.yLabel = yLabel;
  }

  get plotW() { return this.width - this.m.left - this.m.right; }
  get plotH() { return this.height - this.m.top - this.m.bottom; }

  x(v) { return this.m.left + ((v - this.x0) / (this.x1 - this.x0)) * this.plotW; }
  y(v) { return this.m.top + (1 - (v - this.y0) / (this.y1 - this.y0)) * this.plotH; }
  xInv(px) { return this.x0 + ((px - this.m.left) / this.plotW) * (this.x1 - this.x0); }

  setDomain([x0, x1], [y0, y1], { xTicks = 6, yTicks = 5 } = {}) {
    this.xt = niceTicks(x0, x1, xTicks);
    this.yt = niceTicks(y0, y1, yTicks);
    this.x0 = x0; this.x1 = x1; this.y0 = y0; this.y1 = y1;
    this.clipRect.setAttribute('x', this.m.left);
    this.clipRect.setAttribute('y', this.m.top);
    this.clipRect.setAttribute('width', this.plotW);
    this.clipRect.setAttribute('height', this.plotH);
    this.drawAxes();
  }

  drawAxes() {
    this.gGrid.replaceChildren();
    this.gAxes.replaceChildren();
    const { m, plotW, plotH } = this;
    for (const t of this.yt) {
      el('line', { x1: m.left, x2: m.left + plotW, y1: this.y(t), y2: this.y(t), class: t === 0 && this.y0 < 0 ? 'zero' : '' }, this.gGrid);
      const lab = el('text', { x: m.left - 8, y: this.y(t), 'text-anchor': 'end', 'dominant-baseline': 'middle', class: 'tick' }, this.gAxes);
      lab.textContent = fmtTick(t);
    }
    for (const t of this.xt) {
      const lab = el('text', { x: this.x(t), y: m.top + plotH + 20, 'text-anchor': 'middle', class: 'tick' }, this.gAxes);
      lab.textContent = fmtTick(t);
    }
    el('line', { x1: m.left, x2: m.left + plotW, y1: m.top + plotH, y2: m.top + plotH, class: 'baseline' }, this.gAxes);
    if (this.xLabel) {
      const t = el('text', { x: m.left + plotW / 2, y: this.height - 10, 'text-anchor': 'middle', class: 'axis-label' }, this.gAxes);
      t.innerHTML = this.xLabel;
    }
    if (this.yLabel) {
      const t = el('text', { x: 0, y: 0, transform: `translate(18 ${m.top + plotH / 2}) rotate(-90)`, 'text-anchor': 'middle', class: 'axis-label' }, this.gAxes);
      t.innerHTML = this.yLabel;
    }
  }

  linePath(fn, steps = 200) {
    let d = '';
    for (let i = 0; i <= steps; i++) {
      const xv = this.x0 + (i / steps) * (this.x1 - this.x0);
      let yv = fn(xv);
      if (!Number.isFinite(yv)) continue;
      // keep far-off-scale values from producing giant coordinates
      yv = Math.max(this.y0 - 10 * (this.y1 - this.y0), Math.min(this.y1 + 10 * (this.y1 - this.y0), yv));
      d += (d ? 'L' : 'M') + this.x(xv).toFixed(2) + ',' + this.y(yv).toFixed(2);
    }
    return d;
  }
}

function fmtTick(v) {
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1000) return v.toLocaleString('en-US');
  return String(+v.toPrecision(6));
}
