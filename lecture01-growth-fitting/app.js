import { DATASETS } from './data.js';
import { Chart, el } from '../assets/js/plot.js';
import { stats, multiStartFit } from '../assets/js/fit.js';

// ---------- Models ----------
const P = {
  RUE: { sym: 'RUE', html: 'RUE', units: 'g MJ⁻¹', min: 0, max: 2, step: 0.005, digits: 3 },
  Wf: { sym: 'Wf', html: '<i>W</i><sub>f</sub>', units: 'g m⁻²', min: 0, max: 1500, step: 1, digits: 1 },
  W0: { sym: 'W0', html: '<i>W</i><sub>0</sub>', units: 'g m⁻²', min: 0.5, max: 300, step: 0.5, digits: 2 },
  k: { sym: 'k', html: '<i>k</i>', units: 'm² MJ⁻¹', min: 0, max: 0.02, step: 0.0001, digits: 5 },
  kexp: { sym: 'k', html: '<i>k</i>', units: 'm² MJ⁻¹', min: 0, max: 0.005, step: 0.00001, digits: 6 },
};

const MODELS = {
  linear: {
    label: 'Linear (constant RUE)',
    params: ['RUE'],
    init: [0.5],
    f: (R, [rue]) => rue * R,
    general: '<i>W</i> = RUE · <i>R</i>',
    numeric: ([rue]) => `<i>W</i> = ${rue.toFixed(3)} <i>R</i>`,
    note: 'Biomass grows in proportion to intercepted radiation. RUE is the slope.',
    lower: [0], upper: [10],
    starts: (R, W) => [[R.reduce((s, r, i) => s + r * W[i], 0) / R.reduce((s, r) => s + r * r, 0)]],
  },
  exponential: {
    label: 'Exponential (saturating)',
    params: ['Wf', 'kexp'],
    init: [1000, 0.002],
    f: (R, [Wf, k]) => Wf * (1 - Math.exp(-k * R)),
    general: '<i>W</i> = <i>W</i><sub>f</sub> (1 − e<sup>−<i>kR</i></sup>)',
    numeric: ([Wf, k]) => `<i>W</i> = ${Wf.toFixed(0)} (1 − e<sup>−${k.toFixed(6)} <i>R</i></sup>)`,
    note: 'Growth slows steadily as biomass approaches its final value W<sub>f</sub>.',
    lower: [1, 1e-7], upper: [1e6, 1],
    starts: (R, W) => {
      const maxW = Math.max(...W);
      const slope0 = W[0] / R[0];
      return [1.1, 1.5, 3, 10].map(f => [f * maxW, slope0 / (f * maxW)]);
    },
  },
  logistic: {
    label: 'Logistic (sigmoidal)',
    params: ['Wf', 'W0', 'k'],
    init: [695, 43, 0.0061],   // starting values from the original MATLAB GUI
    f: (R, [Wf, W0, k]) => (Wf * W0) / (W0 + (Wf - W0) * Math.exp(-k * R)),
    general: '<i>W</i> = <span class="frac"><i>W</i><sub>f</sub><i>W</i><sub>0</sub> / [<i>W</i><sub>0</sub> + (<i>W</i><sub>f</sub> − <i>W</i><sub>0</sub>) e<sup>−<i>kR</i></sup>]</span>',
    numeric: ([Wf, W0, k]) =>
      `<i>W</i> = ${(Wf * W0).toFixed(0)} / [${W0.toFixed(1)} + ${(Wf - W0).toFixed(1)} e<sup>−${k.toFixed(4)} <i>R</i></sup>]`,
    note: 'S-shaped: starts at W<sub>0</sub>, accelerates, then levels off at W<sub>f</sub>.',
    lower: [1, 0.01, 1e-7], upper: [1e6, 1e5, 1],
    starts: (R, W) => {
      const maxW = Math.max(...W);
      const out = [];
      for (const f of [1.02, 1.2, 1.6]) for (const w0 of [10, 40, 100]) for (const k of [0.003, 0.006, 0.012]) out.push([f * maxW, w0, k]);
      return out;
    },
  },
};

// ---------- State ----------
const state = {
  model: 'logistic',
  dataset: DATASETS[0].id,
  showOthers: false,
  params: {},      // key `${model}|${dataset}` -> param array
  best: {},        // best by-hand SSE per key
  fitted: {},      // autofit result per key
  hover: null,
};
const key = () => `${state.model}|${state.dataset}`;
const model = () => MODELS[state.model];
const ds = () => DATASETS.find(d => d.id === state.dataset);
const params = () => (state.params[key()] ??= model().init.slice());

// ---------- DOM ----------
const $ = id => document.getElementById(id);
const modelSel = $('model');
for (const [id, m] of Object.entries(MODELS)) {
  const o = document.createElement('option');
  o.value = id; o.textContent = m.label;
  modelSel.appendChild(o);
}
modelSel.value = state.model;
modelSel.addEventListener('change', () => { state.model = modelSel.value; buildSliders(); update(); });

const dsBox = $('datasets');
for (const d of DATASETS) {
  const b = document.createElement('div');
  b.className = 'ds'; b.tabIndex = 0; b.setAttribute('role', 'radio'); b.dataset.id = d.id;
  b.innerHTML = `<span class="sw" style="background:${d.color}"></span><span class="nm">${d.name}</span><span class="dt">${d.detail}</span>`;
  const pick = () => { state.dataset = d.id; buildSliders(); update(); };
  b.addEventListener('click', pick);
  b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  dsBox.appendChild(b);
}
$('show-others').addEventListener('change', e => { state.showOthers = e.target.checked; update(); });

let sliderEls = [];
function buildSliders() {
  const box = $('sliders');
  box.replaceChildren();
  const p = params();
  sliderEls = model().params.map((name, j) => {
    const spec = P[name];
    const wrap = document.createElement('div');
    wrap.className = 'param';
    const max = Math.max(spec.max, p[j]);
    wrap.innerHTML = `
      <div class="row"><label for="s-${name}">${spec.html}<span class="units">(${spec.units})</span></label>
      <input type="number" step="${spec.step}" min="${spec.min}" aria-label="${spec.sym} value"></div>
      <input type="range" id="s-${name}" min="${spec.min}" max="${max}" step="${spec.step}">`;
    const num = wrap.querySelector('input[type=number]');
    const rng = wrap.querySelector('input[type=range]');
    const set = (v, from) => {
      if (!Number.isFinite(v)) return;
      cancelAnim();
      params()[j] = v;
      if (from !== rng) { if (v > +rng.max) rng.max = v; rng.value = v; }
      if (from !== num) num.value = fmtParam(name, v);
      update({ manual: true });
    };
    rng.addEventListener('input', () => set(+rng.value, rng));
    num.addEventListener('change', () => set(+num.value, num));
    box.appendChild(wrap);
    return { name, num, rng };
  });
  syncSliders();
}
function syncSliders() {
  const p = params();
  sliderEls.forEach(({ name, num, rng }, j) => {
    if (p[j] > +rng.max) rng.max = p[j];
    rng.value = p[j];
    num.value = fmtParam(name, p[j]);
  });
}
const fmtParam = (name, v) => (+v).toFixed(P[name].digits);

// ---------- Charts ----------
const X_LABEL = 'Cumulative intercepted radiation, <tspan font-style="italic">R</tspan> (MJ m⁻²)';
const main = new Chart($('main-chart'), {
  width: 760, height: 430,
  xLabel: X_LABEL,
  yLabel: 'Accumulated biomass, <tspan font-style="italic">W</tspan> (g m⁻²)',
  ariaLabel: 'Biomass versus intercepted radiation with model curve',
});
main.setDomain([0, 1000], [0, 1000]);
const resid = new Chart($('resid-chart'), {
  width: 760, height: 190, margin: { top: 10, bottom: 30 },
  yLabel: 'g m⁻²',
  ariaLabel: 'Residuals versus intercepted radiation',
});

function niceSym(maxAbs) {
  const steps = [50, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000, 10000];
  return steps.find(s => s >= maxAbs * 1.1) ?? Math.ceil(maxAbs / 10000) * 10000;
}

function drawMain() {
  const m = model(), p = params(), d = ds();
  const L = main.layers;
  L.guides.replaceChildren(); L.lines.replaceChildren(); L.points.replaceChildren();

  // Wf / W0 guide lines, as in the original GUI
  const guide = (name, v, labelHtml, below) => {
    const y = main.y(v);
    el('line', { x1: main.m.left, x2: main.m.left + main.plotW, y1: y, y2: y, class: 'guide' }, L.guides);
    const t = el('text', { x: main.m.left + 10, y: below ? y + 18 : y - 6, class: 'guide-label' }, L.guides);
    t.innerHTML = labelHtml;
  };
  const idx = n => m.params.indexOf(n);
  if (idx('Wf') >= 0) guide('Wf', p[idx('Wf')], 'W<tspan dy="4" font-size="12">f</tspan>', false);
  if (idx('W0') >= 0) guide('W0', p[idx('W0')], 'W<tspan dy="4" font-size="12">0</tspan>', false);

  el('path', { d: main.linePath(R => m.f(R, p)), class: 'model-line', stroke: d.color }, L.lines);

  const sets = state.showOthers ? [...DATASETS.filter(x => x !== d), d] : [d];
  for (const s of sets) {
    const active = s === d;
    s.R.forEach((R, i) => {
      el('circle', { cx: main.x(R), cy: main.y(s.W[i]), r: active ? 6.5 : 5, fill: s.color, class: 'data-pt' + (active ? '' : ' faded') }, L.points);
    });
  }
  // hit targets (on top), only for points that are drawn
  for (const s of sets) {
    s.R.forEach((R, i) => {
      const hit = el('circle', { cx: main.x(R), cy: main.y(s.W[i]), r: 14, class: 'hit' }, L.points);
      hit.addEventListener('pointerenter', () => showTip(s, i));
      hit.addEventListener('pointerleave', hideTip);
    });
  }
}

function drawResiduals() {
  const m = model(), p = params(), d = ds();
  const res = d.R.map((R, i) => d.W[i] - m.f(R, p));
  const lim = niceSym(Math.max(...res.map(Math.abs)));
  resid.setDomain([0, 1000], [-lim, lim], { yTicks: 4 });
  const L = resid.layers;
  L.lines.replaceChildren(); L.points.replaceChildren();
  d.R.forEach((R, i) => {
    el('line', { x1: resid.x(R), x2: resid.x(R), y1: resid.y(0), y2: resid.y(res[i]), class: 'stem', stroke: d.color }, L.lines);
    el('circle', { cx: resid.x(R), cy: resid.y(res[i]), r: 5, fill: d.color, class: 'data-pt' }, L.points);
    const hit = el('circle', { cx: resid.x(R), cy: resid.y(res[i]), r: 12, class: 'hit' }, L.points);
    hit.addEventListener('pointerenter', () => showTip(d, i, resid));
    hit.addEventListener('pointerleave', hideTip);
  });
}

// ---------- Tooltip ----------
const tip = $('tooltip');
function showTip(s, i, chart = main) {
  const m = model(), p = params();
  const R = s.R[i], W = s.W[i];
  const isActive = s.id === state.dataset;
  const pred = m.f(R, p);
  tip.innerHTML = `
    <div class="t-head"><span class="sw" style="background:${s.color}"></span>${s.name}</div>
    <div class="t-row"><span>R</span><span>${R.toFixed(0)} MJ m⁻²</span></div>
    <div class="t-row"><span>W observed</span><span>${W.toFixed(0)} g m⁻²</span></div>
    ${isActive ? `<div class="t-row"><span>W model</span><span>${pred.toFixed(0)} g m⁻²</span></div>
    <div class="t-row"><span>Residual</span><span>${(W - pred >= 0 ? '+' : '')}${(W - pred).toFixed(0)}</span></div>` : ''}`;
  tip.hidden = false;
  const host = tip.parentElement.getBoundingClientRect();
  const svg = chart.svg.getBoundingClientRect();
  const scale = svg.width / chart.width;
  const yVal = chart === main ? W : W - pred;
  let left = svg.left - host.left + chart.x(R) * scale + 14;
  const top = svg.top - host.top + chart.y(yVal) * scale - 10;
  if (left + 190 > host.width) left -= 190 + 28;
  tip.style.left = left + 'px';
  tip.style.top = top + 'px';
}
function hideTip() { tip.hidden = true; }

// ---------- Scoreboard ----------
const fmtSSE = v => (Number.isFinite(v) ? Math.round(v).toLocaleString('en-US') : '–');
function updateStats(manual) {
  const m = model(), p = params(), d = ds();
  const s = stats(m.f, d.R, d.W, p);
  $('sse').textContent = fmtSSE(s.sse);
  $('rmse').textContent = Number.isFinite(s.rmse) ? s.rmse.toFixed(1) : '–';
  $('r2').textContent = Number.isFinite(s.r2) ? s.r2.toFixed(4) : '–';
  const k = key();
  if (manual && !state.fitted[k] && (state.best[k] === undefined || s.sse < state.best[k])) state.best[k] = s.sse;
  $('best').textContent = fmtSSE(state.best[k]);
  const f = state.fitted[k];
  $('fitsse').textContent = f ? fmtSSE(f.sse) : '–';
  $('eq-numeric').innerHTML = m.numeric(p);
}

function showReport() {
  const k = key(), f = state.fitted[k], m = model();
  const box = $('fit-report');
  if (!f) { box.hidden = true; return; }
  const rows = m.params.map((n, j) =>
    `<tr><td style="text-align:left">${P[n].html}</td><td>${fmtParam(n, f.params[j])}</td><td>± ${Number.isFinite(f.stderr[j]) ? f.stderr[j].toPrecision(2) : '–'}</td><td style="text-align:left">${P[n].units}</td></tr>`).join('');
  const hand = state.best[k];
  const cmp = hand !== undefined
    ? `Your best hand fit had SSE ${fmtSSE(hand)}: ${hand <= f.sse * 1.0001 ? 'you matched the optimum!' : `${((hand / f.sse - 1) * 100).toFixed(1)}% above the minimum.`}`
    : '';
  box.innerHTML = `<b>Least-squares best fit</b> (SSE ${fmtSSE(f.sse)}, R² ${f.r2.toFixed(4)}). ${cmp}
    <table class="data"><tr><th style="text-align:left">Parameter</th><th>Estimate</th><th>Std. error</th><th></th></tr>${rows}</table>`;
  box.hidden = false;
}

// ---------- Autofit (animated) ----------
let anim = null;
function cancelAnim() { if (anim) { cancelAnimationFrame(anim); anim = null; } }

$('autofit').addEventListener('click', () => {
  const m = model(), d = ds();
  const starts = [params().slice(), ...m.starts(d.R, d.W)];
  const res = multiStartFit(m.f, d.R, d.W, starts, { lower: m.lower, upper: m.upper });
  const k = key();
  state.fitted[k] = res;
  const from = params().slice(), to = res.params;
  const t0 = performance.now(), dur = 900;
  cancelAnim();
  const step = now => {
    const t = Math.min(1, (now - t0) / dur);
    const e = 1 - (1 - t) ** 3;
    state.params[k] = from.map((v, j) => v + (to[j] - v) * e);
    syncSliders();
    update();
    if (t < 1) anim = requestAnimationFrame(step);
    else { anim = null; state.params[k] = to.slice(); syncSliders(); update(); }
  };
  anim = requestAnimationFrame(step);
});

$('reset').addEventListener('click', () => {
  cancelAnim();
  const k = key();
  state.params[k] = model().init.slice();
  delete state.best[k];
  delete state.fitted[k];
  buildSliders();
  update();
});

// ---------- Render ----------
function update({ manual = false } = {}) {
  $('eq-general').innerHTML = model().general;
  $('model-note').innerHTML = model().note;
  for (const b of dsBox.children) b.setAttribute('aria-checked', b.dataset.id === state.dataset);
  hideTip();
  drawMain();
  drawResiduals();
  updateStats(manual);
  showReport();
}

// Data table (accessible view of the data)
$('data-table').innerHTML = DATASETS.map(d => `
  <div><h3>${d.name} <span style="font-weight:400;color:var(--text-secondary)">(${d.detail})</span></h3>
  <table class="data"><tr><th>R (MJ m⁻²)</th><th>W (g m⁻²)</th></tr>
  ${d.R.map((R, i) => `<tr><td>${R.toFixed(1)}</td><td>${d.W[i].toFixed(1)}</td></tr>`).join('')}</table></div>`).join('');

buildSliders();
update();
