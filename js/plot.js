// SPDX-License-Identifier: GPL-3.0-or-later — Copyright (c) 2026 Paulo Cunha Martins - Alchemy Color
// Small SVG line plot with linear / log axes. No dependencies.
const NS = "http://www.w3.org/2000/svg";
export const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};

export const KIND = {
  characteristic: { title: "Characteristic curves", x: "log exposure (lux·s)", y: "density" },
  spectral_sensitivity: { title: "Spectral sensitivity", x: "wavelength (nm)", y: "log sensitivity" },
  spectral_density: { title: "Spectral dye density", x: "wavelength (nm)", y: "diffuse spectral density" },
  mtf: { title: "MTF", x: "spatial frequency (cycles/mm)", y: "response (%)" },
  ctf: { title: "CTF", x: "spatial frequency (cycles/mm)", y: "response (%)" },
  granularity: { title: "Granularity", x: "log exposure / density", y: "RMS granularity" },
  granularity_characteristic: { title: "Granularity chart: characteristic", x: "log exposure (lux·s)", y: "density" },
};
export const ORDER = ["characteristic", "spectral_sensitivity", "spectral_density", "mtf", "ctf", "granularity", "granularity_characteristic"];

const PAL = ["#8a5cd1", "#d27a2c", "#2b9c8f", "#b04a6a", "#6b8e23", "#777"];
export function curveStyle(name, i = 0) {
  const n = name.toLowerCase();
  const v = (c) => `var(--${c})`;
  if (/minimum|d-?min|base/.test(n)) return { color: v("neutral"), dash: "4 3" };
  if (/midscale|neutral|visual|medium_density/.test(n)) return { color: v("neutral"), dash: "" };
  if (/^(red|r)\b|^red|_r$|^r$/.test(n)) return { color: v("red"), dash: /secondary/.test(n) ? "4 3" : "" };
  if (/^(green|g)\b|^green|^g$/.test(n)) return { color: v("green"), dash: "" };
  if (/^(blue|b)\b|^blue|^b$/.test(n)) return { color: v("blue"), dash: "" };
  if (/cyan/.test(n)) return { color: v("cyan"), dash: "" };
  if (/magenta/.test(n)) return { color: v("magenta"), dash: "" };
  if (/yellow/.test(n)) return { color: v("yellow"), dash: "" };
  if (/mtf_solid|ctf_solid|solid/.test(n)) return { color: v("neutral"), dash: "" };
  return { color: PAL[i % PAL.length], dash: "" };
}

function niceStep(span, n) {
  const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  return p * (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10);
}
function linTicks(a, b, n = 6) {
  const s = niceStep(b - a || 1, n), out = [];
  for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-9; v += s) out.push(+v.toPrecision(10));
  return out;
}
function logTicks(a, b) {
  const out = [];
  for (let e = Math.floor(Math.log10(a)); e <= Math.ceil(Math.log10(b)); e++)
    for (const m of [1, 2, 5]) { const v = m * Math.pow(10, e); if (v >= a * 0.999 && v <= b * 1.001) out.push(v); }
  return out;
}
export const niceTicks = (r, log) => (log ? logTicks(...r) : linTicks(...r));
const fmt = (v) => Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0) ? v.toExponential(0) : +v.toPrecision(4) + "";

export function extent(seriesList, log, axis) {
  let lo = Infinity, hi = -Infinity;
  for (const s of seriesList) for (const p of s.pts) {
    const v = p[axis]; if (!isFinite(v) || (log && v <= 0)) continue;
    if (v < lo) lo = v; if (v > hi) hi = v;
  }
  if (!isFinite(lo)) return log ? [1, 10] : [0, 1];
  if (log) return [lo, hi === lo ? lo * 10 : hi];
  const pad = (hi - lo || 1) * 0.04;
  return [lo - pad, hi + pad];
}

/** Draws a plot into `host`; returns a transform object for interaction. */
/** Data (true units) <-> PDF points of the sheet, exactly as Analog Medium Creator: ax / ay calibration, log flags,
 *  calibration_fix (calfix [sx, ox, sy, oy] acting on the printed scale). */
export function sheetMap(sh) {
  const c = sh.calfix || [1, 0, 1, 0], [a0, a1] = sh.ax, [b0, b1] = sh.ay;
  const lx = (v) => ((sh.log || sh.xlog) ? Math.log10(Math.max(v, 1e-9)) : v), ux = (v) => ((sh.log || sh.xlog) ? Math.pow(10, v) : v);
  const ly = (v) => (sh.log || sh.ylog ? Math.log10(Math.max(v, 1e-9)) : sh.ylog_data ? Math.pow(10, v) : v);
  const uy = (v) => (sh.log || sh.ylog ? Math.pow(10, v) : sh.ylog_data ? Math.log10(Math.max(v, 1e-9)) : v);
  return {
    ptx: (x) => (lx(ux((lx(x) - c[1]) / c[0])) - a1) / a0,   // unfix, then to points (lin/unlin of the fix are the axis' own)
    pty: (y) => (ly(uy((ly(y) - c[3]) / c[2])) - b1) / b0,
    datx: (px) => ux(c[0] * lx(ux(a0 * px + a1)) + c[1]),
    daty: (py) => uy(c[2] * ly(uy(b0 * py + b1)) + c[3]),
    fix: (p) => [ux(c[0] * lx(p[0]) + c[1]), uy(c[2] * ly(p[1]) + c[3])],
    unfix: (p) => [ux((lx(p[0]) - c[1]) / c[0]), uy((ly(p[1]) - c[3]) / c[2])],
  };
}

/** The sheet's crop (opacity: the --crop-op slider, 50 % by default) with the curves drawn in its own coordinates (no axes of ours: the sheet has them). */
function sheetPlot(host, { series, sheet, w = 440, xlabel }) {
  const [x0, y0, x1, y1] = sheet.crop, cw = x1 - x0, ch = y1 - y0, k = w / cw, h = ch * k;
  const svg = el("svg", { viewBox: `0 0 ${w} ${h.toFixed(1)}`, class: "plot sheet" }, host);
  // the crop as a whole (its page white included) fades into the chart's background: --crop-op slider (user 2026-12-07)
  const cg = el("g", { class: "crop" + (settings.ink ? " ink" : ""), style: "opacity: var(--crop-op, .25)" }, svg);
  // Ink mode (user 2026-12-07): vector sheets rendered without paper (transparent PNG), inverted to light ink on the
  // dark chart; scans keep their paper, inverted ("dark sheet"). Paper mode: the page as printed.
  if (!settings.ink) el("rect", { x: 0, y: 0, width: w, height: h, fill: "#fff" }, cg);
  const a = sheet.align || [0, 0, 1, 1], src = settings.ink && sheet.ink ? sheet.ink : sheet.img;
  if (src) el("image", { href: src.startsWith("data:") ? src : "data/" + src, x: a[0] * k, y: a[1] * k,
    width: cw * a[2] * k, height: ch * a[3] * k, preserveAspectRatio: "none", class: "cimg" }, cg);
  const M = sheetMap(sheet);
  const sx = (v) => (M.ptx(v) - x0) * k, sy = (v) => (M.pty(v) - y0) * k;
  scaleOverlay(svg, sheet, M, sx, sy, w, h, x0, y0, k);
  const crop = { k, x0, y0, w, h, cw, ch, M, topt: (px, py) => [px / k + x0, py / k + y0] };   // for the editor's scale / image tools
  const ix = (px) => M.datx(px / k + x0), iy = (py) => M.daty(py / k + y0);
  const layer = el("g", {}, svg);
  el("rect", { x: 0.5, y: 0.5, width: w - 1, height: h - 1, class: "frame" }, svg);
  const t = { svg, layer, sx, sy, ix, iy, crop, xlog: !!(sheet.log || sheet.xlog), ylog: !!(sheet.log || sheet.ylog), sheet: true, xr: [0, 1], yr: [0, 1],
    area: [0, 0, w, h], xlabelShort: shortX(xlabel), hoverSeries: series.filter((s) => s.cls !== "orig" && s.cls !== "halo") };
  for (const s of series) drawSeries(t, s);
  hover(t);
  return t;
}

/** Our calibration drawn over the crop (user 2026-12-07): gridlines and values where OUR scale puts them, so a
 *  mis-fit shows at once (they must sit on the sheet's own gridlines and labels). Inside the sheet's frame when known. */
function scaleOverlay(svg, sheet, M, sx, sy, w, h, x0, y0, k) {
  const [fx0, fy0, fx1, fy1] = sheet.frame || [x0, y0, x0 + w / k, y0 + h / k];
  const X0 = (fx0 - x0) * k, X1 = (fx1 - x0) * k, Y0 = (fy0 - y0) * k, Y1 = (fy1 - y0) * k;
  const xr = [M.datx(fx0), M.datx(fx1)].sort((p, q) => p - q), yr = [M.daty(fy1), M.daty(fy0)].sort((p, q) => p - q);
  const xl = !!(sheet.log || sheet.xlog), yl = !!(sheet.log || sheet.ylog);
  if (![...xr, ...yr].every(isFinite)) return;
  const shown = svg.getBoundingClientRect().width, ds = shown > 20 ? w / shown : 1;   // viewBox units per screen pixel
  const g = el("g", { class: "scaleov", style: `--fs: ${(11.5 * ds).toFixed(2)}px` }, svg);
  const labs = [];
  for (const v of xl ? logTicks(...xr) : linTicks(...xr, 8)) {
    const X = sx(v); if (!(X >= X0 - 0.5 && X <= X1 + 0.5)) continue;
    el("line", { x1: X, x2: X, y1: Y0, y2: Y1 }, g);
    labs.push([fmt(v), X + 2 * ds, Y1 - 3 * ds, "start"]);
  }
  // a right-hand axis (granularity sigma D beside the density): its own printed values, labelled on the right
  const right = sheet.yside === "right";
  for (const v of sheet.yticks || (yl ? logTicks(...yr) : linTicks(...yr, 6))) {
    const Y = sy(v); if (!(Y >= Y0 - 0.5 && Y <= Y1 + 0.5)) continue;
    el("line", { x1: X0, x2: X1, y1: Y, y2: Y }, g);
    labs.push(right ? [fmt(v), X1 - 3 * ds, Y - 3 * ds, "end"] : [fmt(v), X0 + 3 * ds, Y - 3 * ds, "start"]);
  }
  const kept = [], gap = 3 * ds;   // a box behind each value; a value that would touch another is left out (never overlap)
  for (const [t, x, y, a] of labs) {
    const r = el("rect", { class: "sb", rx: 2 * ds }, g), tx = el("text", { x, y, "text-anchor": a }, g); tx.textContent = t;
    let b; try { b = tx.getBBox(); } catch { continue; }
    const box = { x: b.x - 2 * ds, y: b.y - 0.5 * ds, width: b.width + 4 * ds, height: b.height + ds };
    if (box.width > 0 && kept.some((q) => box.x < q.x + q.width + gap && q.x < box.x + box.width + gap && box.y < q.y + q.height + gap && q.y < box.y + box.height + gap)) { r.remove(); tx.remove(); continue; }
    kept.push(box); Object.entries(box).forEach(([kk, vv]) => r.setAttribute(kk, vv));
  }
}

/** crops: draw the sheet's crop behind the curves; off = our own axes over the sheet's printed ranges (public build). */
export const settings = { crops: true };

export function plot(host, { series, xlog = false, ylog = false, xlabel = "", ylabel = "", w = 440, h = 280, xr, yr, sheet, sel, fill }) {
  host.innerHTML = "";
  if (sheet && settings.crops && sheet.img) return sheetPlot(host, { series, sheet, w, xlabel });
  if (sheet && sheet.frame) {   // no image: the same chart frame, its printed axis ranges and scales (from the calibration)
    const M = sheetMap(sheet), [fx0, fy0, fx1, fy1] = sheet.frame;
    xlog = !!(sheet.log || sheet.xlog); ylog = !!(sheet.log || sheet.ylog);
    xr = [M.datx(fx0), M.datx(fx1)].sort((a, b) => a - b); yr = [M.daty(fy1), M.daty(fy0)].sort((a, b) => a - b);
    if (!fill) h = Math.round(w * 0.62);
  }
  const m = { l: 48, r: 10, t: 8, b: 36 };
  const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, class: "plot" }, host);
  xr = xr || extent(series, xlog, 0); yr = yr || extent(series, ylog, 1);
  const fx = xlog ? Math.log10 : (v) => v, fy = ylog ? Math.log10 : (v) => v;
  const X0 = fx(xr[0]), X1 = fx(xr[1]), Y0 = fy(yr[0]), Y1 = fy(yr[1]);
  const pw = w - m.l - m.r, ph = h - m.t - m.b;
  const sx = (v) => m.l + ((fx(v) - X0) / (X1 - X0 || 1)) * pw;
  const sy = (v) => m.t + ph - ((fy(v) - Y0) / (Y1 - Y0 || 1)) * ph;
  const ix = (px) => { const t = X0 + ((px - m.l) / pw) * (X1 - X0); return xlog ? Math.pow(10, t) : t; };
  const iy = (py) => { const t = Y0 + ((m.t + ph - py) / ph) * (Y1 - Y0); return ylog ? Math.pow(10, t) : t; };
  const g = el("g", { class: "grid" }, svg), ax = el("g", { class: "axis" }, svg);
  for (const v of xlog ? logTicks(...xr) : linTicks(...xr)) {
    const x = sx(v); el("line", { x1: x, x2: x, y1: m.t, y2: m.t + ph }, g);
    el("text", { x, y: m.t + ph + 12, "text-anchor": "middle" }, ax).textContent = fmt(v);
  }
  for (const v of ylog ? logTicks(...yr) : linTicks(...yr, 5)) {
    const y = sy(v); el("line", { x1: m.l, x2: m.l + pw, y1: y, y2: y }, g);
    el("text", { x: m.l - 4, y: y + 3, "text-anchor": "end" }, ax).textContent = fmt(v);
  }
  el("rect", { x: m.l, y: m.t, width: pw, height: ph, class: "frame" }, svg);
  el("text", { x: m.l + pw / 2, y: h - 4, "text-anchor": "middle", class: "lbl" }, svg).textContent = xlabel;
  el("text", { x: 10, y: m.t + ph / 2, "text-anchor": "middle", class: "lbl", transform: `rotate(-90 10 ${m.t + ph / 2})` }, svg).textContent = ylabel;
  const clip = "c" + Math.random().toString(36).slice(2);
  const cp = el("clipPath", { id: clip }, el("defs", {}, svg)); el("rect", { x: m.l, y: m.t, width: pw, height: ph }, cp);
  const layer = el("g", { "clip-path": `url(#${clip})` }, svg);
  const t = { svg, layer, sx, sy, ix, iy, xr, yr, xlog, ylog, area: [m.l, m.t, m.l + pw, m.t + ph], xlabelShort: shortX(xlabel),
    hoverSeries: series.filter((s) => s.cls !== "orig" && s.cls !== "halo") };
  for (const s of series) drawSeries(t, s);
  hover(t);
  if (sel) selectable(t, sel);
  return t;
}

const shortX = (l = "") => /wavelength/.test(l) ? "nm" : /frequency/.test(l) ? "c/mm" : /log exposure|log H/.test(l) ? "log H" : /density/.test(l) ? "D" : "x";
/** y of a curve at x (first segment that spans x; interpolated in log space on log axes); null outside the curve. */
export function valueAt(pts, x, xlog, ylog) {
  const fx = xlog ? (v) => Math.log10(v) : (v) => v, fy = ylog ? (v) => Math.log10(v) : (v) => v;
  const X = fx(x);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i]; if ((xlog && (a[0] <= 0 || b[0] <= 0)) || (ylog && (a[1] <= 0 || b[1] <= 0))) continue;
    const xa = fx(a[0]), xb = fx(b[0]);
    if ((X - xa) * (X - xb) > 0 || xa === xb) continue;
    const f = (X - xa) / (xb - xa), y = fy(a[1]) + f * (fy(b[1]) - fy(a[1]));
    return ylog ? Math.pow(10, y) : y;
  }
  return null;
}
const fmtV = (v) => { const a = Math.abs(v); return a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : a >= 0.1 || v === 0 ? v.toFixed(2) : v.toPrecision(2); };

/** Mouse-over readout: a vertical line at the cursor's x; above it, the x value and each curve's value at that x
 *  (in its colour), with a dot on every curve. Reads t.hoverSeries, so callers may swap the curves (editor, blend). */
function hover(t) {
  const [ax0, ay0, ax1, ay1] = t.area, svg = t.svg;
  const g = el("g", { class: "hov", visibility: "hidden" }, svg);
  const line = el("line", { y2: ay1 }, g), box = el("rect", { rx: 3 }, g), texts = el("g", {}, g), dots = el("g", {}, g);
  const pt = svg.createSVGPoint();
  const move = (ev) => {
    pt.x = ev.clientX; pt.y = ev.clientY; const ctm = svg.getScreenCTM(); if (!ctm) return;
    const q = pt.matrixTransform(ctm.inverse());
    if (q.x < ax0 || q.x > ax1 || q.y < ay0 || q.y > ay1) { g.setAttribute("visibility", "hidden"); return; }
    const x = t.ix(q.x); texts.innerHTML = ""; dots.innerHTML = "";
    const rows = [{ txt: (t.xlabelShort || "x") + " " + fmtV(x), cls: "x" }];
    for (const s of t.hoverSeries || []) {
      const y = valueAt(s.pts, x, t.xlog, t.ylog); if (y === null || !isFinite(y)) continue;
      const py = t.sy(y); if (py < ay0 - 1 || py > ay1 + 1) continue;
      el("circle", { cx: q.x, cy: py, r: 2.6, fill: s.color || "var(--neutral)" }, dots);
      rows.push({ txt: (s.title ? String(s.title).slice(0, 22) + " " : "") + fmtV(y), color: s.color });
    }
    const lh = 13, bh = rows.length * lh + 4;
    let bw = 0;
    rows.forEach((r, i) => {
      const tx = el("text", { y: ay0 + 2 + lh * (i + 1) - 2, class: r.cls || "", fill: r.color || "" }, texts); tx.textContent = r.txt;
      bw = Math.max(bw, tx.getComputedTextLength ? tx.getComputedTextLength() : r.txt.length * 5.5);
    });
    bw += 8;
    const bx = Math.min(Math.max(q.x - bw / 2, ax0 + 1), ax1 - bw - 1);
    for (const tx of texts.children) tx.setAttribute("x", bx + 4);
    box.setAttribute("x", bx); box.setAttribute("y", ay0 + 1); box.setAttribute("width", bw); box.setAttribute("height", bh);
    line.setAttribute("x1", q.x); line.setAttribute("x2", q.x); line.setAttribute("y1", ay0 + 1 + bh);
    g.setAttribute("visibility", "visible"); if (svg.lastChild !== g) svg.appendChild(g);
  };
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerleave", () => g.setAttribute("visibility", "hidden"));
  t.hov = g;
}

export function pathD(t, pts) {
  let d = "", pen = false;
  for (const [x, y] of pts) {
    if (!isFinite(x) || !isFinite(y) || (t.xlog && x <= 0) || (t.ylog && y <= 0)) { pen = false; continue; }
    d += (pen ? "L" : "M") + t.sx(x).toFixed(1) + "," + t.sy(y).toFixed(1); pen = true;
  }
  return d;
}
export function drawSeries(t, s) {
  const p = el("path", { d: pathD(t, s.pts), class: "c " + (s.cls || ""), stroke: s.color || "var(--neutral)" }, t.layer);
  if (s.dash) p.setAttribute("stroke-dasharray", s.dash);
  if (s.opacity) p.setAttribute("opacity", s.opacity);
  if (s.width) p.setAttribute("stroke-width", s.width);
  if (s.title) el("title", {}, p).textContent = s.title;
  return p;
}

export function legend(host, items) {
  const d = document.createElement("div"); d.className = "legend";
  for (const it of items) {
    const s = document.createElement("span"); const i = document.createElement("i");
    i.style.borderTopColor = it.color; if (it.dash) i.style.borderTopStyle = "dashed";
    s.append(i, it.name); d.append(s);
  }
  host.append(d);
}


// ---------- in / out interval (video-editing logic): drag across a chart to mark an interval; drag the IN / OUT
// handles to trim, drag inside to slide it, click outside to clear; I / O set in / out at the cursor, X or Esc clears.
// One interval per chart kind, kept while browsing (compare the same interval film after film).
export const selections = {};
let activeSel = null;
document.addEventListener("keydown", (e) => {
  if (!activeSel || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select")) return;
  const k = e.key.toLowerCase(), A = activeSel;
  if (k === "i" || k === "o") {
    if (A.hoverX == null) return;
    const cur = selections[A.key] || { x0: A.t.xr0, x1: A.t.xr1 };
    let x0 = k === "i" ? A.hoverX : cur.x0, x1 = k === "o" ? A.hoverX : cur.x1;
    if (A.t.sx(x0) > A.t.sx(x1)) [x0, x1] = k === "i" ? [x0, A.t.xr1] : [A.t.xr0, x1];
    selections[A.key] = { x0, x1 }; A.draw(); A.onChange(selections[A.key]); e.preventDefault();
  } else if (k === "x" || k === "escape") { delete selections[A.key]; A.draw(); A.onChange(null); }
});

function selectable(t, { key, onChange = () => {} }) {
  const svg = t.svg, [ax0, ay0, ax1, ay1] = t.area;
  t.xr0 = t.ix(ax0); t.xr1 = t.ix(ax1);
  const g = el("g", { class: "sel" }), shade = el("rect", { class: "shade", y: ay0, height: ay1 - ay0 }, g);
  const mk = (cls) => { const h = el("g", { class: "hdl " + cls }, g); el("line", { y1: ay0, y2: ay1 }, h);
    el("rect", { class: "grab", y: ay0, width: 10, height: ay1 - ay0 }, h); const tx = el("text", { y: ay1 - 4 }, h); return { h, tx }; };
  const I = mk("in"), O = mk("out"), dur = el("text", { class: "dur", y: ay1 - 16 }, g);
  t.layer.after(g);
  const A = { key, t, hoverX: null, onChange, draw: () => {} };
  const fmt = (v) => { const a = Math.abs(v); return a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2); };
  A.draw = () => {
    const S = selections[key];
    g.setAttribute("visibility", S ? "visible" : "hidden"); if (!S) return;
    const a = Math.max(ax0, Math.min(ax1, t.sx(S.x0))), b = Math.max(ax0, Math.min(ax1, t.sx(S.x1)));
    shade.setAttribute("x", a); shade.setAttribute("width", Math.max(0, b - a));
    for (const [H, x, lab] of [[I, a, "IN " + fmt(S.x0)], [O, b, "OUT " + fmt(S.x1)]]) {
      H.h.querySelector("line").setAttribute("x1", x); H.h.querySelector("line").setAttribute("x2", x);
      H.h.querySelector("rect").setAttribute("x", x - 5); H.tx.textContent = lab;
    }
    // Labels never overlap: inside the band when both fit, else each outside its handle
    // (inside where the frame stops it), else OUT goes up one row (and Δ above it).
    const w = (tx) => { try { return tx.getComputedTextLength(); } catch { return tx.textContent.length * 6.5; } };
    const wI = w(I.tx), wO = w(O.tx), gap = 6, row = 12;
    const place = (x, wd, out, side) => { // side -1 = IN (left handle), +1 = OUT
      const dx = out ? side * 3 : -side * 3, left = (out ? side > 0 : side < 0);
      return { x: x + dx, anchor: left ? "start" : "end", l: left ? x + dx : x + dx - wd, r: left ? x + dx + wd : x + dx };
    };
    let pI, pO;
    if (wI + wO + 3 * gap <= b - a) { pI = place(a, wI, false, -1); pO = place(b, wO, false, 1); }
    else {
      pI = place(a, wI, a - 3 - wI >= ax0, -1); pO = place(b, wO, b + 3 + wO <= ax1, 1);
    }
    const stack = pI.r + gap > pO.l && pO.r + gap > pI.l;
    for (const [H, p, y] of [[I, pI, ay1 - 4], [O, pO, stack ? ay1 - 4 - row : ay1 - 4]]) {
      H.tx.setAttribute("x", p.x); H.tx.setAttribute("text-anchor", p.anchor); H.tx.setAttribute("y", y);
    }
    const d = t.xlog ? `×${(S.x1 / S.x0).toFixed(2)}` : `Δ ${fmt(S.x1 - S.x0)}`;
    dur.setAttribute("x", (a + b) / 2); dur.setAttribute("text-anchor", "middle");
    dur.setAttribute("y", ay1 - 4 - row * (stack ? 2 : 1)); dur.textContent = d;
    if (w(dur) + gap > b - a) dur.textContent = "";
  };
  const pt = svg.createSVGPoint();
  const px = (ev) => { pt.x = ev.clientX; pt.y = ev.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); };
  svg.addEventListener("pointerenter", () => (activeSel = A));
  svg.addEventListener("pointermove", (ev) => { const q = px(ev); A.hoverX = q.x >= ax0 && q.x <= ax1 ? t.ix(q.x) : null; });
  svg.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || ev.target.closest("circle.knot")) return;
    const q0 = px(ev); if (q0.x < ax0 || q0.x > ax1 || q0.y < ay0 || q0.y > ay1) return;
    ev.preventDefault(); activeSel = A;
    const S = selections[key], sa = S && t.sx(S.x0), sb = S && t.sx(S.x1);
    const hit = ev.target.closest(".hdl");
    const mode = hit ? (hit.classList.contains("in") ? "in" : "out") : S && q0.x > sa && q0.x < sb ? "move" : "new";
    let moved = false; try { svg.setPointerCapture(ev.pointerId); } catch {}
    const clamp = (x) => Math.max(ax0, Math.min(ax1, x));
    const mv = (e) => {
      const q = px(e); if (Math.abs(q.x - q0.x) > 3) moved = true; if (!moved) return;
      let a, b;
      if (mode === "new") { a = clamp(Math.min(q0.x, q.x)); b = clamp(Math.max(q0.x, q.x)); }
      else if (mode === "in") { a = clamp(Math.min(q.x, sb - 2)); b = sb; }
      else if (mode === "out") { a = sa; b = clamp(Math.max(q.x, sa + 2)); }
      else { const d = Math.max(ax0 - sa, Math.min(ax1 - sb, q.x - q0.x)); a = sa + d; b = sb + d; }
      selections[key] = { x0: t.ix(a), x1: t.ix(b) }; A.draw(); onChange(selections[key]);
    };
    const up = () => {
      svg.removeEventListener("pointermove", mv); svg.removeEventListener("pointerup", up);
      if (!moved && !hit) { delete selections[key]; A.draw(); onChange(null); }
    };
    svg.addEventListener("pointermove", mv); svg.addEventListener("pointerup", up);
  });
  A.draw();
  return A;
}

/** Statistics of each curve over [x0, x1] (sampled in plotted space: log10 on log axes). slope = Δy / Δx in plotted
 *  units (characteristic curves: the average gradient over the interval). */
export function intervalStats(series, S, xlog, ylog) {
  const N = 96, f = xlog ? Math.log10 : (v) => v, u = xlog ? (v) => Math.pow(10, v) : (v) => v;
  const X0 = f(S.x0), X1 = f(S.x1);
  return series.map((s) => {
    const ys = [];
    for (let i = 0; i <= N; i++) { const x = u(X0 + ((X1 - X0) * i) / N), y = valueAt(s.pts, x, xlog, ylog); if (y !== null && isFinite(y)) ys.push([x, y]); }
    if (!ys.length) return { name: s.title, color: s.color, none: true };
    const yi = valueAt(s.pts, S.x0, xlog, ylog), yo = valueAt(s.pts, S.x1, xlog, ylog);
    let mn = ys[0], mx = ys[0]; for (const p of ys) { if (p[1] < mn[1]) mn = p; if (p[1] > mx[1]) mx = p; }
    const mean = ys.reduce((a, p) => a + p[1], 0) / ys.length;
    const fy = ylog ? Math.log10 : (v) => v;
    const slope = yi !== null && yo !== null && X1 !== X0 ? (fy(yo) - fy(yi)) / (X1 - X0) : null;
    return { name: s.title, color: s.color, yin: yi, yout: yo, delta: yi !== null && yo !== null ? yo - yi : null, slope, min: mn, max: mx, mean,
      partial: ys.length < N + 1 };
  });
}
