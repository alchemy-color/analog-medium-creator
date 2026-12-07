// SPDX-License-Identifier: GPL-3.0-or-later — Copyright (c) 2026 Paulo Cunha Martins - Alchemy Color
// Curve editor: each curve becomes a cubic Bézier path (anchors with in / out handles), fitted to the trace by least
// squares (Schneider's method with Catmull-Rom tangents), so it starts on the traced shape. Click the curve to add an
// anchor (the segment is split exactly), right-click an anchor to delete it (the neighbours are refitted), drag anchors
// and handles; Alt-drag a handle breaks the smooth anchor, double-click an anchor makes it smooth again.
// Edits are a temporary version (memory) until saved; leaving with unsaved edits asks first.
import { plot, el, curveStyle, KIND, extent, sheetMap, settings, niceTicks } from "./plot.js";
import { LOCAL, setReview, applyReviews } from "./local.js";
import { getSession, putSession, chartSession, chartState, baseCurves, buildReview, sessionFromReview, download,
  editState, saveSession, discardTemp, deleteSaved, sheetOf } from "./store.js";

let W = 780, H = 470;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const r6 = (v) => +v.toPrecision(6);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
const len = (a) => Math.hypot(a[0], a[1]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function rdpIdx(P, eps) {
  const n = P.length; if (n < 3) return [...Array(n).keys()];
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [[0, n - 1]];
  while (st.length) {
    const [a, b] = st.pop(); const [x0, y0] = P[a], [x1, y1] = P[b];
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1e-12; let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * (P[i][0] - x0) - dx * (P[i][1] - y0)) / L; if (d > best) { best = d; bi = i; } }
    if (best > eps) { keep[bi] = 1; st.push([a, bi], [bi, b]); }
  }
  return [...keep.keys()].filter((i) => keep[i]);
}
function densify(S, N = 400) {   // even spacing along the drawn (screen) curve
  const cum = [0]; for (let i = 1; i < S.length; i++) cum.push(cum[i - 1] + len(sub(S[i], S[i - 1])));
  const L = cum.at(-1) || 1, out = []; let j = 0;
  for (let k = 0; k <= N; k++) {
    const t = (k / N) * L; while (j < S.length - 2 && cum[j + 1] < t) j++;
    const seg = cum[j + 1] - cum[j] || 1; out.push(lerp(S[j], S[j + 1], Math.min(1, Math.max(0, (t - cum[j]) / seg))));
  }
  return out;
}
const bez = (P0, P1, P2, P3, t) => { const u = 1 - t; return [u * u * u * P0[0] + 3 * u * u * t * P1[0] + 3 * u * t * t * P2[0] + t * t * t * P3[0],
  u * u * u * P0[1] + 3 * u * u * t * P1[1] + 3 * u * t * t * P2[1] + t * t * t * P3[1]]; };
/** Least-squares handle lengths for one segment with fixed end tangents (Schneider, Graphics Gems 1990). */
function fitSegment(pts, t1, t2) {
  const P0 = pts[0], P3 = pts.at(-1), d = len(sub(P3, P0));
  if (pts.length < 3) return [add(P0, mul(t1, d / 3)), add(P3, mul(t2, d / 3))];
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + len(sub(pts[i], pts[i - 1])));
  const u = cum.map((c) => c / (cum.at(-1) || 1));
  let C00 = 0, C01 = 0, C11 = 0, X0 = 0, X1 = 0;
  pts.forEach((p, i) => {
    const t = u[i], b0 = (1 - t) ** 3, b1 = 3 * t * (1 - t) ** 2, b2 = 3 * t * t * (1 - t), b3 = t ** 3;
    const A1 = mul(t1, b1), A2 = mul(t2, b2);
    C00 += A1[0] * A1[0] + A1[1] * A1[1]; C01 += A1[0] * A2[0] + A1[1] * A2[1]; C11 += A2[0] * A2[0] + A2[1] * A2[1];
    const tmp = sub(p, add(mul(P0, b0 + b1), mul(P3, b2 + b3)));
    X0 += A1[0] * tmp[0] + A1[1] * tmp[1]; X1 += A2[0] * tmp[0] + A2[1] * tmp[1];
  });
  const det = C00 * C11 - C01 * C01;
  let a1 = det ? (X0 * C11 - X1 * C01) / det : 0, a2 = det ? (C00 * X1 - C01 * X0) / det : 0;
  if (!(a1 > d * 1e-3) || !(a2 > d * 1e-3) || a1 > d * 1.5 || a2 > d * 1.5) a1 = a2 = d / 3;
  return [add(P0, mul(t1, a1)), add(P3, mul(t2, a2))];
}
/** Bézier nodes fitted to a screen-space polyline: anchors by RDP (about 6–12), smooth tangents, fitted handles. */
function fitNodes(S) {
  const D = densify(S, 480);
  let eps = 0.6, idx = rdpIdx(D, eps);
  for (let k = 0; k < 40 && idx.length > 12; k++) idx = rdpIdx(D, (eps *= 1.3));
  if (idx.length < 3 && D.length > 10) idx = [0, Math.floor(D.length / 2), D.length - 1];
  const tan = idx.map((ix, k) => unit(sub(D[idx[Math.min(idx.length - 1, k + 1)]], D[idx[Math.max(0, k - 1)]])));
  const nodes = idx.map((ix) => ({ p: D[ix], hi: D[ix], ho: D[ix], smooth: true }));
  for (let k = 0; k < idx.length - 1; k++) {
    const [h1, h2] = fitSegment(D.slice(idx[k], idx[k + 1] + 1), tan[k], mul(tan[k + 1], -1));
    nodes[k].ho = h1; nodes[k + 1].hi = h2;
  }
  return nodes;
}
const pathOf = (N) => N.length ? "M" + N[0].p.map((v) => v.toFixed(1)).join(",") + N.slice(1).map((n, k) =>
  "C" + [N[k].ho, n.hi, n.p].map((q) => q[0].toFixed(1) + "," + q[1].toFixed(1)).join(" ")).join("") : "";
function sampleNodes(N, per = 40) {
  const out = [N[0].p];
  for (let k = 0; k < N.length - 1; k++) for (let i = 1; i <= per; i++) out.push(bez(N[k].p, N[k].ho, N[k + 1].hi, N[k + 1].p, i / per));
  return out;
}

export function renderEditor(main, rec, row, kind, opts = {}) {
  const bw = row.colour === "bw";
  let sess = getSession(rec.id);
  const meta = KIND[kind] || { title: kind, x: "x", y: "y" };
  const ch = rec.charts[kind];
  // the Edit tab (app.js, 2026-12-04) builds the layout with the ids used below; the editor fills and binds it
  if (!opts.shell) main.innerHTML = `<div class="editor"><div class="chart"><div id="ed"></div></div><aside class="tools"><div id="curves"></div><div id="deleted"></div>
    <input type="checkbox" id="lockx"><input type="checkbox" id="showorig" checked><button id="undo">Undo</button><button id="reset">Reset curve</button><button id="del">Delete curve</button>
    <div id="status"></div><textarea id="note"></textarea><span id="vstate"></span><p id="vtext"></p><button id="save">Save</button><button id="discard">Discard</button>
    <button id="export">Export</button><input type="file" id="imp" hidden><button id="delsaved">Delete saved</button></aside></div>`;
  const $ = (s) => main.querySelector(s);
  let active = null, undo = [], redo = [], T = null, nodes = null, selN = -1, lockx = false, showOrig = true, tool = "curves";
  const size = () => { const box = $("#ed")?.parentElement; if (box && box.clientWidth > 100 && box.clientHeight > 100) { W = Math.round(box.clientWidth); H = Math.round(box.clientHeight); } };
  size();
  const NODES = new Map();   // curve name -> Bézier nodes (screen units), kept while this editor is open

  const state = () => chartState(rec, kind, sess, bw);
  const RANGE = (() => {   // fixed axes for the whole session, so anchors keep their place while you edit
    const L = Object.values(state().curves).concat(Object.values(baseCurves(rec, kind))).map((p) => ({ pts: p }));
    const pad = (r, log) => log ? [r[0] / 1.5, r[1] * 1.5] : [r[0] - (r[1] - r[0]) * 0.06, r[1] + (r[1] - r[0]) * 0.06];
    return { x: extent(L, ch.xlog, 0), y: pad(extent(L, ch.ylog, 1), ch.ylog) };
  })();
  const label = (n, al) => (al[n] ? `neutral (${al[n].join(", ")})` : n);
  const isEdited = (n) => { const e = sess.charts[kind]?.edited || {}; const al = state().aliases; return (al[n] || [n]).some((a) => e[a]); };

  function versionUI() {
    const st = editState(rec.id);
    $("#vstate").className = "vstate " + (st || "");
    $("#vstate").textContent = st === "unsaved" ? "Unsaved" : st === "saved" ? "Saved" : "Original";
    $("#vstate").title = st === "unsaved" ? "Temporary version: a reload drops it unless you save it" : st === "saved" ? "Your saved version (this browser only)" : "The curves as traced: no edits";
    $("#vtext").textContent = st === "unsaved" ? "Your changes are temporary: a reload drops them. Save keeps them in this browser."
      : st === "saved" ? "This browser holds a saved version of this medium. Export it to apply it in the project." : "No edits yet: you see the curves as traced.";
    $("#save").disabled = st !== "unsaved"; $("#discard").disabled = st !== "unsaved"; $("#delsaved").hidden = !localStorage.getItem(`amc-web:edit:${rec.id}`);
    $("#undo").disabled = !undo.length; if ($("#redo")) $("#redo").disabled = !redo.length;
    opts.onState?.();
  }
  function commit(name, ptsData) {
    const cs = chartSession(sess, kind); const { aliases } = state();
    for (const a of aliases[name] || [name]) cs.edited[a] = ptsData;
    putSession(rec.id, sess);
  }
  const toData = (S) => { const pts = S.map(([x, y]) => [r6(T.ix(x)), r6(T.iy(y))]); return rdpIdx(S, 0.12).map((i) => pts[i]); };
  function selectCurve(n) {
    active = n; selN = -1; const { curves } = state();
    if (!curves[n]) { nodes = null; return draw(); }
    if (!NODES.has(n)) {
      const S = curves[n].map(([x, y]) => [T.sx(x), T.sy(y)]).filter((p) => isFinite(p[0]) && isFinite(p[1]));
      NODES.set(n, S.length > 1 ? fitNodes(S) : []);
    }
    nodes = NODES.get(n); draw();
  }
  function draw() {
    const { curves, aliases } = state(), base = baseCurves(rec, kind), series = [];
    if (ch.sheet && sess.charts[kind]?.calfix) {   // the traced curves re-expressed under your scale: same place on the sheet
      const Mo = sheetMap({ ...ch.sheet, calfix: ch.sheet.calfix || [1, 0, 1, 0] }), Mn = sheetMap(sheetOf(rec, kind, sess));
      for (const n of Object.keys(base)) base[n] = base[n].map((pt) => Mn.fix(Mo.unfix(pt)));
    }
    let i = 0;
    for (const [n, p] of Object.entries(curves)) {
      const st = curveStyle(n, i++);
      if (isEdited(n) && n !== active) series.push({ pts: p, color: "var(--edit)", width: 5, cls: "halo" });
      if (showOrig && isEdited(n) && n === active && base[n]) series.push({ pts: base[n], color: st.color, cls: "orig", title: "traced curve" });
      if (n !== active) series.push({ pts: p, ...st, cls: active ? "dim" : "", title: label(n, aliases) });
    }
    T = plot($("#ed"), { series, xlog: ch.xlog, ylog: ch.ylog, xlabel: ch.xlabel || meta.x, ylabel: meta.y, w: W, h: H, fill: true, xr: RANGE.x, yr: RANGE.y, sheet: sheetOf(rec, kind, sess) });
    T.svg.addEventListener("contextmenu", (e) => e.preventDefault());
    toolLayer();
    T.hoverSeries = T.hoverSeries.filter((s) => s.cls !== "halo");
    if (active && curves[active]) T.hoverSeries.push({ pts: curves[active], color: curveStyle(active, Object.keys(curves).indexOf(active)).color, title: label(active, aliases) });
    if (active && nodes?.length) drawBezier(curves);
    $("#curves").innerHTML = Object.keys(curves).map((n, k) => {
      const st = curveStyle(n, k);
      return `<div class="cv ${n === active ? "on" : ""}" data-n="${esc(n)}" title="Edit ${esc(label(n, aliases))}"><i style="border-top:2px ${st.dash ? "dashed" : "solid"} ${st.color}"></i>${esc(label(n, aliases))}${isEdited(n) ? ' <span class="badge warn">edited</span>' : ""}</div>`;
    }).join("");
    main.querySelectorAll(".cv").forEach((r) => r.addEventListener("click", () => selectCurve(r.dataset.n)));
    const dl = sess.charts[kind]?.deleted || [];
    $("#deleted").innerHTML = dl.length ? `<p class="note">Deleted: ${dl.map((n) => `<button class="link" data-r="${esc(n)}" title="Put this curve back">restore ${esc(n)}</button>`).join(" ")}</p>` : "";
    main.querySelectorAll("[data-r]").forEach((b) => b.addEventListener("click", () => {
      const c = chartSession(sess, kind); c.deleted = c.deleted.filter((x) => x !== b.dataset.r); putSession(rec.id, sess); draw();
    }));
    main.querySelectorAll("#status button").forEach((b) => b.classList.toggle("on", b.dataset.v === (sess.charts[kind]?.status || rec.review?.charts?.[kind]?.status || "unreviewed")));
    versionUI();
  }
  function svgPt(ev) {
    const p = T.svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY;
    const q = p.matrixTransform(T.svg.getScreenCTM().inverse()); return [q.x, q.y];
  }
  function handleMarks(hg) {
    for (const k of [selN - 1, selN, selN + 1]) {
      if (k < 0 || k >= nodes.length) continue; const n = nodes[k];
      for (const which of ["hi", "ho"]) {
        if ((which === "hi" && k === 0) || (which === "ho" && k === nodes.length - 1)) continue;
        if (k !== selN && !((k === selN - 1 && which === "ho") || (k === selN + 1 && which === "hi"))) continue;
        const h = n[which];
        el("line", { x1: n.p[0], y1: n.p[1], x2: h[0], y2: h[1], class: "hl" }, hg);
        const c = el("circle", { cx: h[0], cy: h[1], r: 4.5, class: "hdot" }, hg);
        el("title", {}, c).textContent = "Handle: drag to shape the curve (Alt-drag: break the smooth anchor)";
        c.addEventListener("pointerdown", (ev) => { if (ev.button === 0) dragHandle(ev, k, which); });
      }
    }
  }
  function drawBezier(curves) {
    const st = curveStyle(active, Object.keys(curves).indexOf(active));
    const g = el("g", { class: "bz" }, T.svg);
    if (isEdited(active)) el("path", { d: pathOf(nodes), class: "c halo", stroke: "var(--edit)", "stroke-width": 6, fill: "none" }, g);
    const path = el("path", { d: pathOf(nodes), class: "c main", stroke: st.color, "stroke-width": 2.2, fill: "none" }, g);
    if (st.dash) path.setAttribute("stroke-dasharray", st.dash);
    const hit = el("path", { d: pathOf(nodes), class: "hit" }, g);
    el("title", {}, hit).textContent = "Click to add an anchor here";
    hit.addEventListener("click", (e) => addAnchor(svgPt(e)));
    handleMarks(el("g", { class: "hg" }, g));
    nodes.forEach((n, k) => {
      const r = el("rect", { x: n.p[0] - 4.5, y: n.p[1] - 4.5, width: 9, height: 9, class: "anchor" + (k === selN ? " sel" : ""), stroke: st.color }, g);
      el("title", {}, r).textContent = "Anchor: drag to move · right-click to delete · double-click: smooth";
      r.addEventListener("pointerdown", (ev) => { if (ev.button === 0) dragAnchor(ev, k); });
      r.addEventListener("contextmenu", (ev) => { ev.preventDefault(); ev.stopPropagation(); delAnchor(k); });
      r.addEventListener("dblclick", (ev) => { ev.stopPropagation(); smoothAt(k); });
    });
  }
  // undo / redo (user 2026-12-04): each step keeps the curve's data and its Bézier nodes; a new change clears redo
  const snap = (name) => ({ name, prev: (sess.charts[kind]?.edited || {})[name], nodes: structuredClone(NODES.get(name) || nodes) });
  const pushUndo = () => { undo.push(snap(active)); redo = []; };
  function restore(u, into) {
    if (u.chart !== undefined) {   // a Scale / Image step: the whole chart's session
      into.push({ chart: structuredClone(sess.charts[kind] || null) });
      if (u.chart) sess.charts[kind] = u.chart; else delete sess.charts[kind];
      putSession(rec.id, sess); NODES.clear(); if (active) selectCurve(active); else draw(); toolUI(); return;
    }
    into.push(snap(u.name));
    const cs = chartSession(sess, kind); const { aliases } = state();
    for (const a of aliases[u.name] || [u.name]) { if (u.prev) cs.edited[a] = u.prev; else delete cs.edited[a]; }
    putSession(rec.id, sess); NODES.set(u.name, u.nodes); active = u.name; nodes = u.nodes; selN = -1; draw();
  }
  const finish = () => { commit(active, toData(sampleNodes(nodes))); draw(); };
  function redrawLive() {
    const g = T.svg.querySelector(".bz"); if (!g) return;
    g.querySelectorAll("path.c, path.hit").forEach((p) => p.setAttribute("d", pathOf(nodes)));
    g.querySelectorAll("rect.anchor").forEach((r, k) => { r.setAttribute("x", nodes[k].p[0] - 4.5); r.setAttribute("y", nodes[k].p[1] - 4.5); });
    const hg = g.querySelector(".hg"); hg.innerHTML = ""; handleMarks(hg);
  }
  function drag(ev, onMove) {
    ev.preventDefault(); ev.stopPropagation(); const tgt = T.svg; try { tgt.setPointerCapture(ev.pointerId); } catch {}
    const p0 = svgPt(ev), r0 = redo; pushUndo(); let moved = false;
    const mv = (e) => { const p = svgPt(e); if (Math.hypot(p[0] - p0[0], p[1] - p0[1]) > 0.5) moved = true; if (moved) { onMove(p, p0, e); redrawLive(); } };
    const up = () => { tgt.removeEventListener("pointermove", mv); tgt.removeEventListener("pointerup", up); if (moved) finish(); else { undo.pop(); redo = r0; draw(); } };
    tgt.addEventListener("pointermove", mv); tgt.addEventListener("pointerup", up);
  }
  function dragAnchor(ev, k) {
    selN = k; const n0 = structuredClone(nodes[k]);
    drag(ev, (p, p0) => {
      const d = [lockx ? 0 : p[0] - p0[0], p[1] - p0[1]];
      Object.assign(nodes[k], { p: add(n0.p, d), hi: add(n0.hi, d), ho: add(n0.ho, d) });
    });
  }
  function dragHandle(ev, k, which) {
    selN = k; const other = which === "hi" ? "ho" : "hi";
    drag(ev, (p, p0, e) => {
      const n = nodes[k]; n[which] = p;
      if (e.altKey) n.smooth = false;
      const opp = (which === "hi" && k < nodes.length - 1) || (which === "ho" && k > 0);
      if (n.smooth && opp) { const l = len(sub(n[other], n.p)); n[other] = add(n.p, mul(unit(sub(n.p, p)), l)); }
    });
  }
  function smoothAt(k) {
    pushUndo(); const n = nodes[k]; n.smooth = true;
    if (k > 0 && k < nodes.length - 1) { const t = unit(sub(n.ho, n.hi)); n.hi = add(n.p, mul(t, -len(sub(n.hi, n.p)))); n.ho = add(n.p, mul(t, len(sub(n.ho, n.p)))); }
    finish();
  }
  function addAnchor(q) {
    let best = { d: Infinity };
    for (let k = 0; k < nodes.length - 1; k++) for (let i = 0; i <= 80; i++) {
      const t = i / 80, b = bez(nodes[k].p, nodes[k].ho, nodes[k + 1].hi, nodes[k + 1].p, t), d = len(sub(b, q));
      if (d < best.d) best = { d, k, t };
    }
    if (best.d > 12 || best.t < 0.02 || best.t > 0.98) return;
    pushUndo();
    const { k, t } = best, A = nodes[k], B = nodes[k + 1];   // de Casteljau split: the shape does not change
    const p01 = lerp(A.p, A.ho, t), p12 = lerp(A.ho, B.hi, t), p23 = lerp(B.hi, B.p, t), p012 = lerp(p01, p12, t), p123 = lerp(p12, p23, t), m = lerp(p012, p123, t);
    A.ho = p01; B.hi = p23; nodes.splice(k + 1, 0, { p: m, hi: p012, ho: p123, smooth: true }); selN = k + 1;
    draw();   // the curve itself is unchanged: nothing to commit yet
  }
  function delAnchor(k) {
    if (k === 0 || k === nodes.length - 1 || nodes.length <= 2) return;
    pushUndo();
    const A = nodes[k - 1], B = nodes[k + 1];
    const pts = [...sampleNodes([A, nodes[k]], 30), ...sampleNodes([nodes[k], B], 30).slice(1)];
    const t1 = len(sub(A.ho, A.p)) ? unit(sub(A.ho, A.p)) : unit(sub(B.p, A.p)), t2 = len(sub(B.hi, B.p)) ? unit(sub(B.hi, B.p)) : unit(sub(A.p, B.p));
    const [h1, h2] = fitSegment(pts, t1, t2);
    A.ho = h1; B.hi = h2; nodes.splice(k, 1); selN = -1;
    finish();
  }

  // ---- Scale and Image tools (as in the Mac app's review editor, 2026-12-07) -------------------------------------
  // Scale = the calibration fix [sx, ox, sy, oy] (true = sx·lin(extracted) + ox per axis): dragging moves the scale,
  // the X / Y sliders stretch it about its origin corner (orange). The curves stay on the sheet's ink; their values
  // change with the scale, so every curve of the chart becomes an edit (as in the app). Image = the crop's alignment
  // [dx, dy (PDF points), sx, sy]: drag moves it, Alt-drag scales it; the curves do not move.
  const ID = [1, 0, 1, 0];
  const sh0 = () => ch.sheet && sheetOf(rec, kind, sess);
  const fixOf = () => sess.charts[kind]?.calfix || ch.sheet?.calfix || ID;
  const lin = (v, y) => { const s = ch.sheet; return (y ? s.log || s.ylog : s.log || s.xlog) ? Math.log10(Math.max(v, 1e-9)) : y && s.ylog_data ? Math.pow(10, v) : v; };
  function applyFix(f) {   // re-express every curve under the new fix: same place on the sheet, new values
    const cs = chartSession(sess, kind), f0 = fixOf(), Mo = sheetMap({ ...ch.sheet, calfix: f0 }), Mn = sheetMap({ ...ch.sheet, calfix: f });
    const { curves, aliases } = state();
    for (const [n, p] of Object.entries(curves)) {
      const q = p.map((pt) => Mn.fix(Mo.unfix(pt)).map(r6));
      for (const a of aliases[n] || [n]) cs.edited[a] = q;
    }
    cs.calfix = f.map((v) => +v.toPrecision(8)); putSession(rec.id, sess);
  }
  function scaleAnchor() {   // the scale's origin corner in true units: 0 when on the axis, else its first tick
    const fr = sh0().frame || [T.crop.x0, T.crop.y0, T.crop.x0 + T.crop.w / T.crop.k, T.crop.y0 + T.crop.h / T.crop.k], M = sheetMap(sh0());
    const xr = [M.datx(fr[0]), M.datx(fr[2])].sort((p, q) => p - q), yr = [M.daty(fr[3]), M.daty(fr[1])].sort((p, q) => p - q);
    const a = (r, log) => log ? niceTicks(r, true)[0] ?? r[0] : r[0] <= 0 && r[1] >= 0 ? 0 : niceTicks(r, false)[0] ?? r[0];
    return [a(xr, !!(ch.sheet.log || ch.sheet.xlog)), a(yr, !!(ch.sheet.log || ch.sheet.ylog))];
  }
  function stretch(axisX, k) {
    const f = fixOf().slice(), [si, oi] = axisX ? [0, 1] : [2, 3], an = scaleAnchor(), av = lin(axisX ? an[0] : an[1], !axisX);
    const u = (av - f[oi]) / f[si]; f[si] = 1 / k; f[oi] = av - f[si] * u; applyFix(f);
  }
  let rafP = 0; const redrawSoon = () => { if (!rafP) rafP = requestAnimationFrame(() => { rafP = 0; draw(); }); };
  function toolLayer() {
    T.svg.classList.add("tool-" + tool);
    if (tool === "curves" || !T.crop) return;
    if (tool === "scale") {   // the origin corner, as in the app
      const an = scaleAnchor(), X = T.sx(an[0]), Y = T.sy(an[1]), g = el("g", { class: "anchorx" }, T.svg);
      el("circle", { cx: X, cy: Y, r: 8 }, g); el("line", { x1: X - 14, x2: X + 14, y1: Y, y2: Y }, g); el("line", { x1: X, x2: X, y1: Y - 14, y2: Y + 14 }, g);
    }
    T.svg.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return; ev.preventDefault();
      undo.push({ chart: structuredClone(sess.charts[kind] || null) }); redo = [];
      const p0 = svgPt(ev), C = T.crop, cs = chartSession(sess, kind);
      const raw = sheetMap({ ...ch.sheet, calfix: ID }), f0 = fixOf().slice(), a0 = (cs.align || ch.sheet.align || [0, 0, 1, 1]).slice();
      const e0 = (p) => { const q = C.topt(p[0], p[1]); return [raw.datx(q[0]), raw.daty(q[1])]; };   // extracted units under the pointer
      const s0 = e0(p0);
      const mv = (e) => {
        const p = svgPt(e);
        if (tool === "scale") {
          const s1 = e0(p), f = f0.slice();
          f[1] = f0[1] - f0[0] * (lin(s1[0], false) - lin(s0[0], false)); f[3] = f0[3] - f0[2] * (lin(s1[1], true) - lin(s0[1], true));
          applyFix(f);
        } else {
          const a = a0.slice();
          if (e.altKey) { a[2] = Math.max(0.5, a0[2] * (1 + (p[0] - p0[0]) / C.w)); a[3] = Math.max(0.5, a0[3] * (1 + (p[1] - p0[1]) / C.h)); }
          else { a[0] = a0[0] + (p[0] - p0[0]) / C.k; a[1] = a0[1] + (p[1] - p0[1]) / C.k; }
          cs.align = a.map((v) => +v.toFixed(3)); putSession(rec.id, sess);
        }
        redrawSoon();
      };
      const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); draw(); toolUI(); };
      addEventListener("pointermove", mv); addEventListener("pointerup", up);
    });
  }
  function toolUI() {
    const ok = !!(ch.sheet && settings.crops && ch.sheet.img);
    main.querySelectorAll("#tool button").forEach((b) => { b.classList.toggle("on", b.dataset.t === tool); b.disabled = !ok && b.dataset.t !== "curves"; });
    const st = $("#scaleTools"), it = $("#imgTools"); if (st) st.hidden = tool !== "scale"; if (it) it.hidden = tool !== "image";
    const f = fixOf(), al = sess.charts[kind]?.align || ch.sheet?.align || [0, 0, 1, 1];
    if ($("#kx")) { $("#kx").value = 1 / f[0]; $("#ky").value = 1 / f[2]; $("#kxv").textContent = "×" + (1 / f[0]).toFixed(3); $("#kyv").textContent = "×" + (1 / f[2]).toFixed(3); }
    if ($("#rscale")) $("#rscale").disabled = f.join() === ID.join();
    if ($("#rimg")) $("#rimg").disabled = al.join() === "0,0,1,1";
  }
  main.querySelectorAll("#tool button").forEach((b) => b.addEventListener("click", () => { tool = b.dataset.t; draw(); toolUI(); }));
  for (const [id, ax] of [["kx", true], ["ky", false]]) {
    $("#" + id)?.addEventListener("pointerdown", () => { undo.push({ chart: structuredClone(sess.charts[kind] || null) }); redo = []; });
    $("#" + id)?.addEventListener("input", (e) => { stretch(ax, +e.target.value); redrawSoon(); toolUI(); });
  }
  $("#rscale")?.addEventListener("click", () => { undo.push({ chart: structuredClone(sess.charts[kind] || null) }); redo = []; applyFix(ID); draw(); toolUI(); });
  $("#rimg")?.addEventListener("click", () => { undo.push({ chart: structuredClone(sess.charts[kind] || null) }); redo = []; chartSession(sess, kind).align = [0, 0, 1, 1]; putSession(rec.id, sess); draw(); toolUI(); });

  $("#lockx").addEventListener("change", (e) => (lockx = e.target.checked));
  $("#showorig")?.addEventListener("change", (e) => { showOrig = e.target.checked; draw(); });
  $("#undo").addEventListener("click", () => { const u = undo.pop(); if (u) restore(u, redo); });
  $("#redo")?.addEventListener("click", () => { const u = redo.pop(); if (u) restore(u, undo); });
  $("#reset").addEventListener("click", () => {
    if (!active) return; pushUndo(); const cs = chartSession(sess, kind); const { aliases } = state();   // undoable
    for (const a of aliases[active] || [active]) delete cs.edited[a];
    putSession(rec.id, sess); NODES.delete(active); selectCurve(active);
  });
  $("#del").addEventListener("click", () => {
    if (!active || !confirm(`Delete curve "${active}" from this chart? (Restorable.)`)) return;
    const cs = chartSession(sess, kind); const { aliases } = state();
    for (const a of aliases[active] || [active]) { delete cs.edited[a]; if (!cs.deleted.includes(a)) cs.deleted.push(a); }
    putSession(rec.id, sess); NODES.delete(active); active = null; nodes = null; draw();
  });
  const rv = rec.review?.charts?.[kind] || {};
  $("#note").value = sess.charts[kind]?.note ?? rv.note ?? "";
  main.querySelectorAll("#status button").forEach((b) => b.addEventListener("click", async () => {
    chartSession(sess, kind).status = b.dataset.v; putSession(rec.id, sess); draw();
    if (LOCAL.on) try { await setReview(rec.id, kind, b.dataset.v); applyReviews(rec); } catch (err) { alert("Review not saved to the project: " + err.message); }   // local server: analysis/reviews/<id>.json
  }));
  $("#note").addEventListener("input", (e) => { chartSession(sess, kind).note = e.target.value; putSession(rec.id, sess); versionUI(); });
  $("#save").addEventListener("click", () => { saveSession(rec.id); sess = getSession(rec.id); draw(); });
  $("#discard").addEventListener("click", () => { discardTemp(rec.id); sess = getSession(rec.id); NODES.clear(); undo = []; redo = []; selectCurve(active); });
  $("#delsaved").addEventListener("click", () => {
    if (!confirm("Delete the saved version of this medium from this browser?")) return;
    deleteSaved(rec.id); sess = getSession(rec.id); NODES.clear(); undo = []; redo = []; selectCurve(active);
  });
  $("#export").addEventListener("click", () => {
    const r = buildReview(rec, sess, bw);
    if (!Object.keys(r.charts).length) return alert("Nothing edited yet.");
    download(`${rec.id}.json`, r);
  });
  $("#imp").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j.stock && j.stock !== rec.id && !confirm(`This file is for ${j.stock}, not ${rec.id}. Load anyway?`)) return;
      sess = sessionFromReview(rec, j); putSession(rec.id, sess); undo = []; redo = []; NODES.clear(); selectCurve(active);
    } catch (err) { alert("Not a review JSON: " + err.message); }
  });
  // keys: ⌘Z / Ctrl+Z undo, ⌘S / Ctrl+S save, Backspace / Delete removes the selected anchor (not while typing)
  const onKey = (e) => {
    if (!main.isConnected) return document.removeEventListener("keydown", onKey);
    if (e.target.closest?.("input, textarea, select") || document.querySelector(".modal")) return;
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && k === "z" && !e.shiftKey) { e.preventDefault(); $("#undo").click(); }
    else if ((e.metaKey || e.ctrlKey) && ((k === "z" && e.shiftKey) || k === "y")) { e.preventDefault(); $("#redo")?.click(); }
    else if ((e.metaKey || e.ctrlKey) && k === "s") { e.preventDefault(); if (!$("#save").disabled) $("#save").click(); }
    else if ((k === "backspace" || k === "delete") && selN > 0 && nodes && selN < nodes.length - 1) { e.preventDefault(); delAnchor(selN); }
  };
  document.addEventListener("keydown", onKey);
  draw(); toolUI();
  const first = Object.keys(state().curves)[0]; if (first) selectCurve(opts.curve && state().curves[opts.curve] ? opts.curve : first);
  return {
    /** redraw at the cell's new size; anchors and handles move with the axes (through data units) */
    resize() {
      const w0 = W, h0 = H; size(); if (Math.abs(W - w0) < 3 && Math.abs(H - h0) < 3) return;
      const T0 = T; draw(); const T1 = T;
      const map = (q) => [T1.sx(T0.ix(q[0])), T1.sy(T0.iy(q[1]))];
      const remap = (N) => N && N.forEach((n) => { n.p = map(n.p); n.hi = map(n.hi); n.ho = map(n.ho); });
      NODES.forEach(remap); undo.concat(redo).forEach((u) => remap(u.nodes));
      draw();
    },
    get active() { return active; },
  };
}
