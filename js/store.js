// SPDX-License-Identifier: GPL-3.0-or-later — Copyright (c) 2026 Paulo Cunha Martins - Alchemy Color
import { sheetMap } from "./plot.js";
import { applyReviews } from "./local.js";
// Data loading, local edit sessions (localStorage) and review export in the analysis/reviews/<id>.json format.
let INDEX = null;
const CACHE = new Map();

export async function loadIndex() {
  if (!INDEX) INDEX = await (await fetch("data/index.json")).json();
  return INDEX;
}
/** a medium made in this browser (a saved blend) is served from memory like a fetched one */
export function putMedium(id, rec) { CACHE.set(id, Promise.resolve(rec)); }
export async function loadMedium(id) {
  if (!CACHE.has(id)) CACHE.set(id, fetch(`data/media/${encodeURIComponent(id)}.json`).then((r) => (r.ok ? r.json() : null)).then(applyReviews));
  return CACHE.get(id);
}

// Edits are a TEMPORARY version of the medium (memory only: a reload drops them) until saved. Saving keeps the
// version in this browser (localStorage); Export writes the review file for the project.
const KEY = (id) => `amc-web:edit:${id}`;
const TEMP = new Map();
const isEmpty = (s) => !Object.values(s.charts || {}).some((c) => Object.keys(c.edited || {}).length || (c.deleted || []).length || c.status || c.note !== undefined);
function savedSession(id) { try { return JSON.parse(localStorage.getItem(KEY(id))) || null; } catch { return null; } }
export function getSession(id) {
  const t = TEMP.get(id); if (t) return structuredClone(t);
  return savedSession(id) || { charts: {} };
}
export function putSession(id, s) { TEMP.set(id, structuredClone(s)); }
/** "unsaved" (temporary changes), "saved" (stored version, no pending change) or null. */
export function editState(id) {
  // empty chart entries (everything undone) count as no change (2026-12-04)
  const norm = (c) => JSON.stringify(Object.fromEntries(Object.entries(c || {}).filter(([, v]) => Object.keys(v.edited || {}).length || (v.deleted || []).length || v.status || v.note)));
  if (TEMP.has(id) && norm(TEMP.get(id).charts) !== norm((savedSession(id) || { charts: {} }).charts)) return "unsaved";
  return savedSession(id) ? "saved" : null;
}
export function saveSession(id) {
  const t = TEMP.get(id); if (!t) return;
  if (isEmpty(t)) localStorage.removeItem(KEY(id)); else localStorage.setItem(KEY(id), JSON.stringify({ ...t, saved: new Date().toISOString() }));
  TEMP.delete(id);
}
export function discardTemp(id) { TEMP.delete(id); }
export function deleteSaved(id) { TEMP.delete(id); localStorage.removeItem(KEY(id)); }
export const unsavedIds = () => [...TEMP.keys()].filter((id) => editState(id) === "unsaved");
export function editedIds() {
  const out = new Set(unsavedIds());
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith("amc-web:edit:")) out.add(k.slice(13)); }
  return [...out];
}
export function chartSession(s, kind) { return (s.charts[kind] ||= { edited: {}, deleted: [] }); }

const same = (a, b) => a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);

/** The curves a chart starts from: the sheet extraction, the saved review on top (its final curves, its deleted). */
export function baseCurves(rec, kind) {
  const ch = rec.charts?.[kind]; if (!ch) return {};
  const rv = rec.review?.charts?.[kind] || {};
  const out = { ...ch.curves };
  for (const [n, p] of Object.entries(rv.curves || {})) if (p?.length > 1) out[n] = p;
  for (const n of rv.deleted || []) delete out[n];
  return out;
}
/** Effective curves (base + this browser's edits − deletions) and B&W aliases (identical layers shown as one). */
export function chartState(rec, kind, sess, bw) {
  const cs = sess.charts[kind] || {};
  const cur = { ...baseCurves(rec, kind), ...(cs.edited || {}) };
  for (const n of cs.deleted || []) delete cur[n];
  const aliases = {};
  if (bw) {
    const names = Object.keys(cur).filter((n) => /^(red|green|blue)$/.test(n));
    const used = new Set();
    for (const a of names) {
      if (used.has(a)) continue;
      const grp = names.filter((b) => !used.has(b) && same(cur[a], cur[b]));
      if (grp.length > 1) { grp.forEach((b) => used.add(b)); aliases[a] = grp; grp.slice(1).forEach((b) => delete cur[b]); }
    }
  }
  return { curves: cur, aliases };
}

/** Review file for one medium (only charts touched in this browser; tools/import_web_review.py merges it per chart). */
export function buildReview(rec, sess, bw) {
  const charts = {};
  for (const [kind, cs] of Object.entries(sess.charts)) {
    const rv = rec.review?.charts?.[kind] || {};
    const touched = Object.keys(cs.edited || {}).length || (cs.deleted || []).length || cs.status || cs.note !== undefined || cs.calfix || cs.align;
    if (!touched || !rec.charts?.[kind]) continue;
    const { curves, aliases } = chartState(rec, kind, { charts: { [kind]: cs } }, bw);
    const e = { status: cs.status || rv.status || "unreviewed", note: cs.note ?? rv.note ?? "" };
    const align = cs.align || rv.align, fix = cs.calfix || rv.calibration_fix;   // the editor's Image / Scale tools (2026-12-07)
    if (align && align.join() !== "0,0,1,1") e.align = align;
    if (rv.added) e.added = rv.added;
    const del = [...new Set([...(rv.deleted || []), ...(cs.deleted || [])])].sort();
    if (del.length) e.deleted = del;
    const names = new Set([...Object.keys(rv.curves || {}), ...Object.keys(cs.edited || {}), ...(cs.calfix ? Object.keys(cs.edited || {}) : [])]);
    const out = {};
    for (const n of names) {
      if (del.includes(n)) continue;
      const shown = curves[n] ? n : Object.keys(aliases).find((a) => aliases[a].includes(n));
      if (!shown || !curves[shown]) continue;
      for (const a of aliases[shown] || [n]) out[a] = curves[shown];
    }
    if (Object.keys(out).length) {
      const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
      e.curves = sorted; e.base_curves = sorted;
      // a chart with an axis-calibration fix: the app keeps base_curves on the sheet's (unfixed) scale and re-applies the fix
      const sh = rec.charts[kind].sheet;
      if (fix && fix.join() !== "1,0,1,0" && sh) {
        const M = sheetMap({ ...sh, calfix: fix });
        e.calibration_fix = fix;
        e.base_curves = Object.fromEntries(Object.entries(sorted).map(([k, p]) => [k, p.map((q) => M.unfix(q).map((v) => +v.toPrecision(6)))]));
      }
      e.kink = Object.fromEntries(Object.keys(sorted).map((k) => [k, 0]));
      e.rolloff = Object.fromEntries(Object.keys(sorted).map((k) => [k, [0, 0]]));
    }
    charts[kind] = e;
  }
  return {
    stock: rec.id, updated: new Date().toISOString().replace(/\.\d+Z$/, "Z"), charts,
    note: "Written by Analog Medium Browser (web). `curves` (final) replace the raw extraction in tools/build_profile.py; " +
      "base_curves / kink / rolloff let the editor resume. Merge with tools/import_web_review.py, then tools/apply_review.py.",
  };
}
/** The chart's sheet placement with this session's Scale (calibration fix) and Image (alignment) changes on top. */
export function sheetOf(rec, kind, sess) {
  const sh = rec.charts?.[kind]?.sheet, cs = sess?.charts?.[kind] || {};
  return sh && { ...sh, ...(cs.calfix ? { calfix: cs.calfix } : {}), ...(cs.align ? { align: cs.align } : {}) };
}
/** Load a review file (from this site or the app) into the browser session as edits. */
export function sessionFromReview(rec, review) {
  const s = { charts: {} };
  for (const [kind, c] of Object.entries(review.charts || {})) {
    const cs = chartSession(s, kind);
    if (c.status) cs.status = c.status;
    if (c.note) cs.note = c.note;
    for (const [n, p] of Object.entries(c.curves || {})) if (Array.isArray(p) && p.length > 1) cs.edited[n] = p;
    cs.deleted = [...(c.deleted || [])];
  }
  return s;
}

export function download(name, obj) {
  if (document.documentElement.hasAttribute("data-noexport")) return;   // export off (public build, 2026-12-04)
  const b = new Blob([JSON.stringify(obj, null, 2) + "\n"], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
