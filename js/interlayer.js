// SPDX-License-Identifier: GPL-3.0-or-later — Copyright (c) 2026 Paulo Cunha Martins - Alchemy Color
// Interlayer curves on the characteristic chart (LOCAL build only, 2026-12-11). Source: an external benchmark
// inferred interlayer fit, copied to <amc-local>/local/interlayer/<id>.json (never in the site data, never promoted; the local Export menu includes it).
// File: {medium, status, basis, x: "source layer density above base", curves: [{source, target, D_source, dD_target}], fit, note}
// R / G / B = red- / green- / blue-sensitive layers (cyan / magenta / yellow dye). ΔD <= 0.
import { LOCAL } from "./local.js";

const CACHE = {};
export const ILV = { on: false, view: "effect", src: "neutral" };   // view: effect | raw · src: neutral | R | G | B
export const IL_LABEL = "Interlayer — inferred (white-light bracket fit, not measured)";
const CH = { R: "red", G: "green", B: "blue" };

export async function loadInterlayer(id) {
  if (!LOCAL.on) return null;
  if (id in CACHE) return CACHE[id];
  let j = null;
  try { const r = await fetch(`local/interlayer/${encodeURIComponent(id)}.json`, { cache: "no-store" }); if (r.ok) j = await r.json(); } catch {}
  return (CACHE[id] = j && Array.isArray(j.curves) && j.curves.length ? j : null);
}
export const interlayerOf = (id) => CACHE[id] || null;
export function interlayerStatus(il) {
  if (!il) return null;
  return `${il.stub ? "STUB (layout only)" : il.status || "inferred"} · ${il.curves.length} curves`;
}

// piecewise-linear y(x), x ascending, held flat beyond the ends
function lerp(xs, ys, x) {
  if (x <= xs[0]) return ys[0];
  const n = xs.length; if (x >= xs[n - 1]) return ys[n - 1];
  let i = 1; while (xs[i] < x) i++;
  const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[i - 1] + t * (ys[i] - ys[i - 1]);
}
function curveFn(pts) {
  const p = pts.filter(([x, y]) => isFinite(x) && isFinite(y)).sort((a, b) => a[0] - b[0]);
  return { x0: p[0][0], x1: p[p.length - 1][0], f: (x) => lerp(p.map((q) => q[0]), p.map((q) => q[1]), x), min: Math.min(...p.map((q) => q[1])) };
}
// f_st(d): ΔD of target t from source density d above base; 0 at d = 0 when the table does not start there
function shiftFn(c) {
  let xs = c.D_source.slice(), ys = c.dD_target.slice();
  if (xs[0] > 0) { xs.unshift(0); ys.unshift(0); }
  return (d) => (d <= 0 ? 0 : lerp(xs, ys, d));
}

/** Extra / replacement series for the characteristic chart. base = seriesOf(c) (named red / green / blue). */
export function interlayerSeries(base, il) {
  const byName = {}; for (const s of base) if (s.cls !== "halo") byName[s.title] = s;
  const C = {}; for (const k of "RGB") { const s = byName[CH[k]]; if (!s) return null; C[k] = curveFn(s.pts); }
  const x0 = Math.max(C.R.x0, C.G.x0, C.B.x0), x1 = Math.min(C.R.x1, C.G.x1, C.B.x1), N = 160;
  const X = Array.from({ length: N }, (_, i) => x0 + ((x1 - x0) * i) / (N - 1));
  const F = il.curves.map((c) => ({ s: c.source, t: c.target, f: shiftFn(c), c }));
  const color = (k) => byName[CH[k]].color;
  if (ILV.view === "raw") {
    // the 6 ΔD curves, x = log H where the SOURCE layer has that density above base (its own characteristic curve),
    // drawn about a baseline just under the lowest D-min, coloured by the target layer, dashed by the source layer
    const dmin = Math.min(...il.curves.flatMap((c) => c.dD_target));
    const y0 = Math.max(Math.min(C.R.min, C.G.min, C.B.min) - 0.03, -dmin + 0.03);
    const SD = { R: "8 3", G: "4 2", B: "1.5 2" };   // all dashed (user 2026-12-11), source by dash length
    const raw = F.map(({ s, t, c }) => {
      const src = C[s], b = src.min, xs = X, ds = xs.map((x) => src.f(x) - b);
      const pts = c.D_source.map((d, i) => {
        let j = ds.findIndex((v) => v >= d); if (j < 0) return null;
        const x = j === 0 ? xs[0] : xs[j - 1] + ((d - ds[j - 1]) / (ds[j] - ds[j - 1] || 1)) * (xs[j] - xs[j - 1]);
        return [x, y0 + c.dD_target[i]];
      }).filter(Boolean);
      return { pts, color: color(t), dash: SD[s], width: 1.1, title: `${s}→${t} ΔD (0 at D ${y0.toFixed(2)})` };
    });
    return [...base, { pts: [[x0, y0], [x1, y0]], color: "var(--muted)", dash: "1 3", width: 0.8, cls: "orig", title: "ΔD = 0" }, ...raw];
  }
  // Effect view: D_with_t(x) = D0_t(x) + Σ_s f_st(d_s(x)); single-colour = only that source layer exposed
  const S = ILV.src === "neutral" ? ["R", "G", "B"] : [ILV.src];
  const d = (k, x) => (S.includes(k) ? C[k].f(x) - C[k].min : 0);
  const out = [];
  for (const t of "RGB") {
    const D0 = (x) => (S.includes(t) ? C[t].f(x) : C[t].min);
    const W = (x) => D0(x) + F.filter((q) => q.t === t && S.includes(q.s)).reduce((a, q) => a + q.f(d(q.s, x)), 0);
    out.push({ pts: X.map((x) => [x, D0(x)]), color: color(t), dash: "", width: 1.6, title: `${CH[t]} — no interlayer` });
    out.push({ pts: X.map((x) => [x, W(x)]), color: color(t), dash: "5 3", width: 2, title: `${CH[t]} — with interlayer` });
  }
  return out;
}

/** Controls for the characteristic card header */
export function interlayerControls() {
  const o = (v, l, cur) => `<option value="${v}"${v === cur ? " selected" : ""}>${l}</option>`;
  return `<span class="ilctl" title="${IL_LABEL}"><button class="ilon ${ILV.on ? "on" : ""}" aria-pressed="${ILV.on}" title="${ILV.on ? "Hide" : "Show"} the inferred interlayer curves on this chart (local build only)"><span class="ilsw"></span>Interlayer</button>${ILV.on ? `
    <select class="ilview" title="Effect: curves without (solid) and with (dashed) interlayer · Raw: the six ΔD curves near the bottom">${o("effect", "Effect", ILV.view)}${o("raw", "Raw", ILV.view)}</select>${ILV.view === "effect" ? `
    <select class="ilsrc" title="Neutral: every layer exposed · single colour: only that layer has density, the others stay at base">${o("neutral", "Neutral", ILV.src)}${o("R", "Red only", ILV.src)}${o("G", "Green only", ILV.src)}${o("B", "Blue only", ILV.src)}</select>` : ""}` : ""}</span>`;
}
export function bindInterlayerControls(box, redraw) {
  box.querySelector(".ilon")?.addEventListener("click", () => { ILV.on = !ILV.on; redraw(); });
  box.querySelector(".ilview")?.addEventListener("change", (e) => { ILV.view = e.target.value; redraw(); });
  box.querySelector(".ilsrc")?.addEventListener("change", (e) => { ILV.src = e.target.value; redraw(); });
}

/** Export block (local build, user 2026-12-17): the inferred ΔD curves as received, plus the characteristic with
 *  interlayer computed here for each exposure (neutral, red / green / blue only). charCurves = {red, green, blue}. */
export function interlayerExport(il, charCurves) {
  const base = ["red", "green", "blue"].filter((n) => charCurves?.[n]).map((n) => ({ title: n, pts: charCurves[n] }));
  const keep = { ...ILV }, effect = {};
  if (base.length === 3) for (const src of ["neutral", "R", "G", "B"]) {
    Object.assign(ILV, { view: "effect", src });
    const S = interlayerSeries(base, il) || [];
    effect[src === "neutral" ? "neutral" : CH[src] + "_only"] = Object.fromEntries(S.map((s) => [s.title.replace(" — ", ", "),
      s.pts.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)])]));
  }
  Object.assign(ILV, keep);
  return { label: IL_LABEL, status: il.status || "inferred", basis: il.basis, note: il.note, fit: il.fit,
    layers: "R / G / B = red- / green- / blue-sensitive layers (cyan / magenta / yellow dye)",
    x: il.x || "source layer density above base", y: "ΔD of the target layer (<= 0)",
    curves: il.curves.map((c) => ({ source: c.source, target: c.target, D_source: c.D_source, dD_target: c.dD_target })),
    characteristic_with_interlayer: Object.keys(effect).length ? { method: "first order: D_with_t(log H) = D_t(log H) + Σ_s f_st(D_s(log H) − Dmin_s); single colour: the other layers at D-min; computed by Analog Medium Creator from the sheet curves", x: "log exposure (as the characteristic chart)", y: "density", ...effect } : undefined };
}
