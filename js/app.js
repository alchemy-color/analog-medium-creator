// SPDX-License-Identifier: GPL-3.0-or-later — Copyright (c) 2026 Paulo Cunha Martins - Alchemy Color
import { loadIndex, loadMedium, putMedium, getSession, putSession, chartState, editedIds, buildReview, download, editState, unsavedIds, saveSession, discardTemp, sessionFromReview, deleteSaved, sheetOf } from "./store.js";
import { plot, legend, curveStyle, KIND, ORDER, extent, settings, pathD, selections, intervalStats } from "./plot.js";
import { renderEditor } from "./editor.js";
import { commonAxes } from "./scale.js";
import { ILV, IL_LABEL, interlayerExport, loadInterlayer, interlayerOf, interlayerStatus, interlayerSeries, interlayerControls, bindInterlayerControls } from "./interlayer.js";
import { LOCAL, initLocal, setFlag, applyFlags, pdfURL, saveToProject } from "./local.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem("amc-web:" + k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem("amc-web:" + k, JSON.stringify(v)) };

const GROUPS = ["Negative", "Positive", "Slide", "B&W", "Paper", "Instant", "Cine", "Print", "Specialized", "My blends", "Other"];
let IDX, ROWS, BY = {};
// "Positive" cuts across the groups (user 2026-12-10): every positive medium except papers (slides, print films, instant, B&W reversal…)
// extra list filters (user 2026-12-10): process, ISO range, decade
const ISO_BINS = [["≤ 50", 0, 50], ["64–125", 51, 125], ["160–250", 126, 250], ["320–500", 251, 500], ["640–1000", 501, 1000], ["1250 +", 1001, 1e9]];
const XF = {
  process: { all: "All processes", of: (r) => r.process || "" },
  iso: { all: "All speeds", of: (r) => { const n = parseFloat(String(r.iso || "").replace(",", ".")); return isFinite(n) ? (ISO_BINS.find(([, a, b]) => n >= a && n <= b) || [""])[0] : ""; }, order: ISO_BINS.map((b) => b[0]) },
  decade: { all: "All decades", of: (r) => (r.year ? Math.floor(r.year / 10) * 10 + "s" : "") },
};
const xf = LS.get("xf", {});
const xfOK = (r, skip) => Object.keys(XF).every((k) => k === skip || !xf[k] || XF[k].of(r) === xf[k]);
const inGroup = (r, g) => !g || (g === "Positive" ? r.type === "positive" && r.group !== "Paper" : r.group === g);
let group = LS.get("group", ""), brand = LS.get("brand", ""), sortKey = LS.get("sort", "name"), dir = LS.get("dir", 1);
let FAM = {};   // base id -> [members], the base film first: the list shows one entry per film, the Variant menu the rest
// variants (development, push / pull, grade, filter, roll-off, sheet edition…) carry "__" in their id: <base>__<variant>
const baseId = (id) => id.split("__")[0];
const isVariant = (r) => r.id.includes("__");
const variantLabel = (r) => {
  if (r.name.includes(" — ")) return r.name.split(" — ").slice(1).join(" — ");
  const b = BY[baseId(r.id)]; if (b && r.name.startsWith(b.name + " ")) return r.name.slice(b.name.length + 1);
  return r.id.split("__").slice(1).join(" ").replace(/_/g, " ");
};
let compare = LS.get("compare", []), cmpMode = LS.get("cmpMode", "side");
if (cmpMode === "blend") cmpMode = "morph";   // Compare's animated mode is Morph since the Blend tab exists (2026-12-04)
let shown = [];

const addedTime = (r) => (r.added ? Date.parse(r.added + ":00") : 0);
function matches(r) {
  if (!inGroup(r, group)) return false;
  if (brand && r.brand !== brand) return false;
  if (!xfOK(r)) return false;
  const q = ($("#q").value || "").toLowerCase().trim();
  if (!q) return true;
  const hay = [r.name, r.brand, r.family, r.id, r.iso && "iso " + r.iso, r.headline, r.docs, r.group].join(" ").toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w));
}
function sorter(a, b) { return dir * sorter1(a, b); }
function sorter1(a, b) {
  const byName = a.name.localeCompare(b.name);
  if (sortKey === "added") return addedTime(b) - addedTime(a) || byName;
  if (sortKey === "brand") return String(a.brand).localeCompare(String(b.brand)) || byName;
  if (sortKey === "iso" || sortKey === "year") {
    const x = parseFloat(a[sortKey]), y = parseFloat(b[sortKey]);
    if (isNaN(x) !== isNaN(y)) return isNaN(x) ? 1 : -1;
    return (x - y) || byName;
  }
  return byName;
}

function renderControls() {
  const cnt = (g) => ROWS.filter((r) => (!brand || r.brand === brand) && inGroup(r, g) && xfOK(r)).length;
  $("#groups").innerHTML = ["", ...GROUPS].filter((g) => !g || cnt(g)).map((g) =>
    `<button data-g="${esc(g)}" class="${g === group ? "on" : ""}" title="${g ? "Show only " + esc(g) : "Show every category"} (${cnt(g)} media)">${g || "All"} <span class="muted">${cnt(g)}</span></button>`).join("");
  const brands = [...new Set(ROWS.filter((r) => inGroup(r, group) && xfOK(r)).map((r) => r.brand).concat(brand ? [brand] : []))].sort();
  $("#brand").innerHTML = `<option value="">All brands</option>` + brands.map((b) => `<option ${b === brand ? "selected" : ""}>${esc(b)}</option>`).join("");
  $("#dir").textContent = dir > 0 ? "↑" : "↓";
  for (const [k, f] of Object.entries(XF)) {   // options from the media the other filters leave, with counts
    const c = {}; ROWS.filter((r) => inGroup(r, group) && (!brand || r.brand === brand) && xfOK(r, k)).forEach((r) => { const v = f.of(r); if (v) c[v] = (c[v] || 0) + 1; });
    if (xf[k] && !c[xf[k]]) c[xf[k]] = 0;
    const vals = Object.keys(c).sort((a, b) => f.order ? f.order.indexOf(a) - f.order.indexOf(b) : k === "process" ? c[b] - c[a] : a.localeCompare(b));
    const el = $("#f" + k); if (!el) continue;
    el.innerHTML = `<option value="">${f.all}</option>` + vals.map((v) => `<option value="${esc(v)}" ${v === xf[k] ? "selected" : ""}>${esc(v)} (${c[v]})</option>`).join("");
  }
  $("#clear").hidden = !(group || brand || $("#q").value || Object.values(xf).some(Boolean));
}
const famOf = (id) => FAM[baseId(id)] || [BY[id]];
const repOf = (id) => famOf(id)[0];
function renderVariantMenu() {
  const cur = currentId(), sel = $("#variant"); if (!sel) return;
  const fam = cur && BY[cur] ? famOf(cur) : [];
  sel.disabled = fam.length < 2;
  sel.innerHTML = fam.length < 2 ? `<option>${cur ? "No variants" : "—"}</option>`
    : fam.map((r) => `<option value="${esc(r.id)}" ${r.id === cur ? "selected" : ""}>${esc(isVariant(r) ? variantLabel(r) : "Base film")}</option>`).join("");
  sel.title = fam.length < 2 ? "This medium has no variants" : `${fam.length} versions of ${fam[0].name.split(" — ")[0]} (development, push / pull, grade, roll-off…)`;
}
function renderList() {
  shown = ROWS.filter((r) => r === repOf(r.id) && famOf(r.id).some(matches)).sort(sorter);
  const nm = shown.reduce((n, r) => n + famOf(r.id).length, 0);
  $("#count").innerHTML = `<b>${shown.length}</b> films · ${nm} media`;
  const cur = currentId() && BY[currentId()] ? repOf(currentId()).id : null;
  $("#list").innerHTML = shown.map((r) => {
    const tag = (r.verified ? `<span class="badge ok">verified</span>` : r.reviewed ? `<span class="badge">reviewed</span>` : "") + (r.hidden ? ` <span class="badge hid">hidden</span>` : "") + (r.mine ? ` <span class="badge mix">blend</span>` : "")
      + ((r.borrowed || []).length ? ` <span class="dot o-borrowed" title="borrowed / template data: ${esc(r.borrowed.join(", "))}"></span>` : "");
    const extra = sortKey === "added" ? (r.added || "").replace("T", " ") : sortKey === "year" ? r.year || "–" : r.group;
    return `<li data-id="${esc(r.id)}" class="${r.id === cur ? "sel" : ""}"><input type="checkbox" title="Add to the compare set" ${compare.includes(r.id) ? "checked" : ""}>
      <span class="nm">${esc(isVariant(r) ? r.name.split(" — ")[0] : r.name)} ${tag}<small>${famOf(r.id).length > 1 ? `<i>+${famOf(r.id).length - 1} variant${famOf(r.id).length > 2 ? "s" : ""}</i> · ` : ""}${esc(r.brand || "")}${r.iso ? " · ISO " + esc(r.iso) : ""} · ${esc(extra)}</small></span></li>`;
  }).join("");
  $("#compareLink").innerHTML = compare.length ? `Compare <b class="cn">${compare.length}</b>` : "Compare";
  $("#selClear").disabled = !compare.length; $("#selN").textContent = compare.length ? `☑ ${compare.length}` : ""; $("#selN").title = `${compare.length} film${compare.length === 1 ? "" : "s"} ticked for Compare`; $("#selClear").hidden = !compare.length;
}
function refresh() { renderControls(); renderList(); }
function currentId() { const m = location.hash.match(/^#\/(?:m|edit)\/([^/?]+)/); return m ? decodeURIComponent(m[1]) : null; }

// ---------- charts and provenance
const ORIGIN = {
  sheet: { label: "Datasheet", long: "read off the datasheet" },
  modelled: { label: "Modelled", long: "modelled (not printed on the sheet)" },
  borrowed: { label: "Borrowed", long: "borrowed from other films (inferred)" },
  template: { label: "Template", long: "from the profile's template film" },
  profile: { label: "Profile", long: "the built profile's curves (no sheet chart)" },
  measured: { label: "Measured", long: "the author's own measurement (chart shoots), not a datasheet" },
  mix: { label: "Blend", long: "blended from other films in this browser (not from a datasheet)" },
};
const editable = (k, ch) => !!ch?.curves && Object.keys(ch.curves).length > 0;   // every chart (user 2026-12-04); non-sheet charts say so in the editor
const pill = (o, extra = "") => `<span class="pill o-${esc(o)}" title="${esc(ORIGIN[o]?.long || o)}${extra ? ": " + esc(extra) : ""}">${esc(ORIGIN[o]?.label || o)}</span>`;
const names = (l) => (l || []).join(", ");

function chartsOf(rec, row) {
  const sess = getSession(rec.id), out = [];
  for (const k of ORDER.concat(Object.keys(rec.charts || {}).filter((k) => !ORDER.includes(k)))) {
    const ch = rec.charts?.[k]; if (!ch) continue;
    const origin = ch.origin || "sheet", ed = editable(k, ch);
    const { curves, aliases } = ed ? chartState(rec, k, sess, row.colour === "bw") : { curves: ch.curves, aliases: {} };
    out.push({ kind: k, curves, aliases, origin, noEdit: !ed, ch: { ...ch, kind: k, sheet: sheetOf(rec, k, sess) },
      edited: ed && (!!Object.keys(sess.charts[k]?.edited || {}).length || !!(sess.charts[k]?.deleted || []).length),
      editedCurves: new Set(ed ? Object.keys(curves).filter((n) => (aliases[n] || [n]).some((a) => sess.charts[k]?.edited?.[a])) : []),
      editKind: ed ? editState(rec.id) : null,
      status: ed ? sess.charts[k]?.status || rec.review?.charts?.[k]?.status : null });
  }
  return out;
}
function seriesOf(c) {
  const name = (n) => (c.aliases[n] ? "neutral" : n), inf = c.origin !== "sheet" && c.origin !== "measured";
  const ed = c.editedCurves || new Set();
  return Object.entries(c.curves).flatMap(([n, p], i) => {
    const st = curveStyle(n, i);
    const s = { pts: p, ...st, dash: inf && !st.dash ? "5 3" : st.dash, title: name(n), width: c.ch.sheet ? 1.8 : undefined };
    return ed.has(n) ? [{ pts: p, color: "var(--edit)", width: 5, cls: "halo", title: name(n) + " (edited)" }, s] : [s];
  });
}
// View options (detail header): axes = "sheet" (the datasheet's printed ranges) or "common" (one range per chart kind).
const VIEW = { axes: "common", stats: false };
/** plot() options for a chart under the current axes option; .fallback = common axes asked for but the units fit none */
function axesOf(c, series) {
  const meta = KIND[c.kind] || { x: "", y: "" };
  const base = { series, xlog: c.ch.xlog, ylog: c.ch.ylog, xlabel: c.ch.xlabel || meta.x, ylabel: meta.y, sheet: c.ch.sheet };
  if (VIEW.axes !== "common") return base;
  const a = commonAxes(c.kind, c.curves);
  if (!a) return { ...base, fallback: true };
  return { ...base, sheet: undefined, xlog: a.xlog, ylog: a.ylog, xr: a.xr, yr: a.yr, xlabel: a.conv ? `${base.xlabel || meta.x} · ${a.conv}` : base.xlabel };
}
function drawChart(host, c, { w = 440, xr, yr } = {}) {
  const series = seriesOf(c), o = axesOf(c, series);
  const T = plot(host, { ...o, w, xr: o.xr || xr, yr: o.yr || yr });
  legend(host, series.filter((s) => s.cls !== "halo").map((s) => ({ name: s.title, color: s.color, dash: s.dash })));
  return T;
}
// Fixed panels: every medium shows the same six chart slots and the same inspector rows, blank where it has no data,
// so the layout does not move while browsing.
const SLOTS = ["characteristic", "spectral_sensitivity", "spectral_density", "mtf", "granularity", "other"];
const slotChart = (list, k) => (k === "other" ? list.find((c) => !SLOTS.includes(c.kind)) : list.find((c) => c.kind === k));
// short titles in the chart cells (they fit beside the tag); the full title shows on hover (UI pass 2026-12-04)
const SHORT = { characteristic: "Characteristic", spectral_sensitivity: "Sensitivity", spectral_density: "Dye density", mtf: "MTF", granularity: "Granularity" };
const cardT = (t, k, c) => { const kk = k === "other" ? c?.kind : k; return `<span class="t" title="${esc(t)}">${esc(SHORT[kk] || t)}</span>`; };
const slotTitle = (k, c) => (k === "other" ? (c ? KIND[c.kind]?.title || c.kind : "Other chart") : KIND[k]?.title || k);
// Provenance panel: every medium lists the same rows (six chart slots, four key figures, interlayer).
// 4th item: where a figure comes from: "sheet" = printed on the datasheet, "chart" = computed from our trace of a sheet chart
// (2026-12-07: MTF 50 % is never printed; RMS granularity sometimes read off the granularity curves)
const FIGS = [["grain_rms", "RMS granularity", (r) => r.grain_rms, (r) => r.grain_src], ["grain_pgi", "Print Grain Index", () => null, () => null],
  ["resolution_lpmm", "Resolving power (lines/mm)", () => null, () => null], ["mtf50_lpmm", "MTF 50 % (cycles/mm)", (r) => r.mtf50, (r) => r.mtf50_src || "chart"]];
const FIG_CHART = { grain_rms: "granularity curves", mtf50_lpmm: "MTF curve" };
function provHTML(rec, row, list) {
  const line = (dot, name, right, sub, title = "") => `<div class="pr${dot === "none" ? " none" : ""}" title="${esc(title)}"><span class="dot o-${dot}"></span><span class="what">${esc(name)}</span>${right}${sub ? `<small>${esc(sub)}</small>` : ""}</div>`;
  const charts = SLOTS.map((k) => {
    const c = slotChart(list, k);
    if (!c) return line("none", slotTitle(k), `<span class="pill o-none">none</span>`, "");
    const ch = c.ch;
    const sub = c.origin === "sheet" ? (ch.document ? `${ch.document}${ch.page ? ", p. " + ch.page : ""}` : "datasheet")
      : (ch.from || []).length ? "from " + names(ch.from) : ORIGIN[c.origin]?.long || "";
    return line(c.origin, slotTitle(k, c), pill(c.origin), sub, [ch.method, ch.anchor && "anchor: " + ch.anchor].filter(Boolean).join("\n"));
  }).join("");
  const figs = FIGS.map(([key, label, measured, src]) => {
    const m = measured(row), f = rec.inferred?.[key];
    if (m !== null && m !== undefined && m !== "") return src(row) === "chart"
      ? line("computed", label, `<b>${esc(m)}</b><span class="pill o-computed">Computed</span>`, `from our trace of the sheet's ${FIG_CHART[key]}`,
             "Not printed on the datasheet: computed from this project's trace of the sheet's chart")
      : line("sheet", label, `<b>${esc(m)}</b><span class="pill o-sheet">Datasheet</span>`, "printed on the sheet");
    if (f) return line("borrowed", label, `<b>${esc(f.value)}</b><span class="pill o-borrowed">Inferred</span>`, "from " + names(f.from), f.method || "");
    return line("none", label, `<span class="pill o-none">none</span>`, "");
  }).join("");
  const il = rec.interlayer;
  const inter = il ? line("modelled", "Interlayer effect", `<b>${esc(il.value)}</b><span class="pill o-modelled">${il.user ? "user pick" : "model"}</span>`, "render setting, not datasheet data", il.why || "")
    : line("none", "Interlayer effect", `<span class="pill o-none">n/a</span>`, "colour negatives only");
  const n = list.filter((c) => c.origin === "sheet").length;
  return `<h4>Data provenance <small title="Solid curves are traced from the sheet; dashed ones are not">${n} of 6 charts traced</small></h4>
    <div class="ph">Charts</div>${charts}<div class="ph">Key figures</div>${figs}<div class="ph">Model</div>${inter}`;
}
function blendDocs(rec) {
  const b = rec?.blend; if (!b) return "";
  const w = b.weights?.all || [];
  return `<div class="ph">Blend of</div><ul class="src">${b.films.map((f, i) => `<li>${BY[f.id] ? `<a href="#/m/${encodeURIComponent(f.id)}">${esc(f.name)}</a>` : esc(f.name)} — ${w[i] ?? "?"} %</li>`).join("")}</ul>
    ${Object.keys(b.weights || {}).filter((k) => k !== "all").map((k) => `<p class="muted">${esc(KIND[k]?.title || k)}: ${b.weights[k].map((v, i) => `${LETTER[i]} ${v} %`).join(" · ")}</p>`).join("")}
    <p class="muted">Made in this browser; the source films' documents are on their own pages.</p>`;
}
// Local build: your rating / verified lock / hidden, written to analysis/user_flags.json as the Mac app does
function localCtl(row) {
  const r = row.rating || 0;
  return `<span class="lctl" title="Saved in the project (analysis/user_flags.json); the tools read it">
    <span class="stars" title="Your rating of this extraction (click the same star again to clear)">${[1, 2, 3, 4, 5].map((n) => `<button data-rate="${n}" class="${n <= r ? "on" : ""}">${n <= r ? "★" : "☆"}</button>`).join("")}</span>
    <button data-lflag="verified" class="${row.verified ? "on ok" : ""}" title="${row.verified ? "Verified on " + esc(row.verified) + ": locked, batch tools skip it. Click to unlock" : "Verified: lock this extraction (batch tools skip it)"}">${row.verified ? "Verified ✓" : "Verify"}</button>
    <button data-lflag="hidden" class="${row.hidden ? "on hid" : ""}" title="${row.hidden ? "Hidden in the app. Click to show it again" : "Hide this medium in the app (not relevant)"}">${row.hidden ? "Hidden" : "Hide"}</button></span>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest?.(".lctl button"); if (!b || !LOCAL.on) return;
  const id = location.hash.match(/^#\/m\/([^/?]+)/)?.[1]; const row = id && BY[decodeURIComponent(id)]; if (!row) return;
  let key, val;
  if (b.dataset.rate) { key = "rating"; val = +b.dataset.rate === row.rating ? null : b.dataset.rate; }
  else if (b.dataset.lflag === "verified") { key = "verified"; val = row.verified ? null : new Date().toISOString().slice(0, 10); }
  else { key = "hidden"; val = row.hidden ? null : "yes"; }
  if (key === "verified" && val === null && !confirm(`Unlock ${row.name}? Batch tools may then re-extract it.`)) return;
  try { await setFlag([row.id], key, val); applyFlags(row); route(); } catch (err) { alert("Not saved: " + err.message); }
});

function docsHTML(rec) {
  if (rec?.blend) return `<h4>Documents &amp; notes <small>blend</small></h4>${blendDocs(rec)}`;
  const src = (rec?.sources || []).map((s) => `<li>${esc(s.title || s.document)}${s.title && s.title !== s.document ? ` <span class="muted">(${esc(s.document)})</span>` : ""}${s.pages ? `, p. ${esc(s.pages)}` : ""}${
    LOCAL.on && /\.pdf$/i.test(s.document || "") ? ` <a class="lpdf" href="${pdfURL(rec.id, s.document, String(s.pages || "").match(/\d+/)?.[0])}" target="_blank" title="The PDF in your Film database">open local PDF ↗</a>` : ""}${
    ((l) => (l ? ` <a href="${esc(l.url)}" rel="noopener" target="_blank">open PDF ↗</a> <span class="muted">${esc(l.label)}${/filmcolors/.test(l.label) ? " — Flueckiger, <i>Timeline of Historical Film Colors</i>" : ""}</span>` : ""))((s.via || []).find((v) => v.url))}</li>`).join("") || "<li class='muted'>none recorded</li>";
  const notes = (rec?.notes || []).map((n) => `<li>${esc(n)}</li>`).join("") || "<li class='muted'>none</li>";
  return `<h4>Documents &amp; notes <small>${(rec?.sources || []).length} document${(rec?.sources || []).length === 1 ? "" : "s"}</small></h4><div class="ph">Source documents</div><ul class="src">${src}</ul>
    <div class="ph">Notes</div><ul class="src">${notes}</ul>
    ${rec?.summary ? `<div class="ph">Summary</div><p class="note">${esc(rec.summary)}</p>` : ""}
`;
}

const CW = 460, CH = Math.round(CW * 0.62);
function statsHTML(c, series, S) {
  if (!S) return `<div class="hint">no interval marked</div>`;
  const f = (v) => (v === null || v === undefined || !isFinite(v) ? "–" : Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : Math.abs(v) >= 0.01 ? v.toFixed(2) : v.toPrecision(2));
  const st = intervalStats(series, S, !!c.ch.xlog, !!c.ch.ylog);
  const slope = c.kind === "characteristic" ? "gradient" : c.ch.xlog ? "slope/dec" : "slope";
  return `<table><tr><th></th><th>in</th><th>out</th><th>Δ</th><th title="Δy / Δx over the interval${c.ch.xlog ? " (per decade)" : ""}">${slope}</th><th>min</th><th title="hover a value for where the maximum is">max</th><th>mean</th></tr>${
    st.map((r) => `<tr><td><i style="border-color:${r.color}"></i>${esc(r.name)}</td>${r.none ? `<td colspan="7" class="muted">outside this curve</td>`
      : [r.yin, r.yout, r.delta, r.slope, r.min[1]].map((v) => `<td>${f(v)}</td>`).join("") + `<td title="at x = ${f(r.max[0])}">${f(r.max[1])}</td><td>${f(r.mean)}</td>`}</tr>`).join("")}</table>`;
}
function chartCard(id, k, c, edit = false) {
  const box = document.createElement("div"); box.className = "chart";
  const il = k === "characteristic" ? interlayerOf(id) : null;
  if (!c) {
    box.classList.add("empty");
    box.innerHTML = `<h3>${cardT(slotTitle(k), k)}<span class="pill o-none">none</span></h3><div class="p"><div class="blank"><span>No ${esc(slotTitle(k).toLowerCase())} for this medium</span></div><div class="legend"></div></div><div class="stats"></div>`;
    return box;
  }
  const st = c.status ? `<span class="badge ${c.status === "ok" ? "ok" : c.status === "needs_revision" ? "warn" : ""}">${c.status.replace("_", " ")}</span>` : "";
  const why = c.origin === "sheet" ? "" : c.origin === "profile" ? "No chart of this kind on the sheet: the built profile's curves."
    : `${ORIGIN[c.origin].long}${(c.ch.from || []).length ? ": " + names(c.ch.from) : ""}`;
  box.innerHTML = `<h3 title="${esc(why)}">${cardT(slotTitle(k, c), k, c)}${pill(c.origin, names(c.ch.from))}<span class="sp"></span>${c.edited ? `<span class="badge edit" title="${c.editKind === "unsaved" ? "Temporary edit: a reload drops it unless you save it in the editor" : "Your saved edit (this browser only)"}; orange outline = edited curve">${c.editKind === "unsaved" ? "unsaved edit" : "saved edit"}</span>` : ""}${st}${
    c.noEdit || !edit ? "" : ` <a class="btnlike sm ebtn" href="#/edit/${encodeURIComponent(id)}/${c.kind}" title="Edit these curves in the Edit tab (Bézier editor); edits stay in this browser">Edit</a>`}</h3><div class="p"></div>`;
  const ilS = il && ILV.on ? interlayerSeries(seriesOf(c), il) : null;
  const series = ilS || seriesOf(c), p = box.querySelector(".p"), o = axesOf(c, seriesOf(c));
  o.series = series;
  if (il) box.querySelector("h3").insertAdjacentHTML("afterend", `<div class="ilbar">${interlayerControls()}${ILV.on ? `<span class="ilnote" title="${esc((il.stub ? "STUB values, layout only. " : "") + (il.basis || ""))}">${esc(IL_LABEL)}${il.stub ? " · STUB" : ""}</span>` : ""}</div>`);
  if (il) bindInterlayerControls(box, () => { const nb = chartCard(id, k, c, edit); box.replaceWith(nb); nb._draw(); });
  if (o.fallback) box.querySelector("h3 .sp").insertAdjacentHTML("afterend", `<span class="badge" title="No common scale fits this chart's units: shown on the datasheet's axes">sheet axes</span>`);
  p.title = "Hover: every curve's value at the cursor · drag: mark an interval (I / O set in / out, X clears)";
  const pw = document.createElement("div"); pw.className = "pw"; p.append(pw);
  const stats = document.createElement("div"); stats.className = "stats";
  legend(p, ilS ? (ILV.view === "raw" ? [{ name: "ΔD dashed, colour = target · source: R long dash, G medium, B short", color: "var(--muted)" }]
    : [{ name: "solid: characteristic (no interlayer)", color: "var(--muted)" }, { name: "dashed: with interlayer", color: "var(--muted)", dash: "5 3" }])
    : series.filter((s) => s.cls !== "halo").map((s) => ({ name: s.title, color: s.color, dash: s.dash })));
  stats.innerHTML = statsHTML(c, series.filter((s) => s.cls !== "halo"), selections[c.kind]); box.append(stats);
  // drawn at the size of its cell (fitCharts), so the chart fills the card instead of keeping a fixed aspect
  box._draw = () => {
    const w = Math.max(240, Math.round(pw.clientWidth)), h = Math.max(150, Math.round(pw.clientHeight));
    plot(pw, { ...o, w, h, fill: true,
      sel: { key: c.kind, onChange: (S) => (stats.innerHTML = statsHTML(c, series.filter((s) => s.cls !== "halo"), S)) } });
  };
  return box;
}

async function renderDetail(id) {
  const row = BY[id], main = $("#main");
  if (!row) { main.innerHTML = `<p>Unknown medium <code>${esc(id)}</code>.</p>`; return; }
  const rec = await loadMedium(id);
  const il = await loadInterlayer(id);
  if (currentId() !== id) return;
  const ch = row.character || {}, dash = "–";
  const kv = [["Brand", row.brand], ["Category", row.category], ["Type", row.type], ["ISO", row.iso], ["Year", row.year], ["Process", row.process],
    ["Contrast", ch.contrast], ["Saturation", ch.saturation], ["Grain RMS", row.grain_rms], ["MTF50 (lp/mm, computed)", row.mtf50],
    ["Interlayer", rec?.interlayer ? rec.interlayer.value + (rec.interlayer.user ? " (user)" : " (model)") : null],
    ...(LOCAL.on ? [["Interlayer curves", il ? interlayerStatus(il) : "none"]] : []),
    ["Template", rec?.template_name || rec?.template, BY[rec?.template] ? `<a href="#/m/${encodeURIComponent(rec.template)}">${esc(rec.template_name || BY[rec.template].name)}</a>` : null],
    ["Added", row.added?.replace("T", " ")], ["Verified", row.verified], ["Id", row.id]];
  const list = rec ? chartsOf(rec, row) : [];
  const inCmp = compare.includes(id);
  const meta = [row.brand, row.group, row.iso && "ISO " + row.iso, row.year].filter(Boolean).join(" · ");
  main.innerHTML = `<div class="dview"><div class="dhead"><div class="hl">${row.photo ? `<a class="roll" href="data/${esc(row.photo)}" target="_blank" title="Photo of the film (local build only; product photo, © its owner)"><img src="data/${esc(row.photo)}" alt=""></a>` : ""}
      <div class="row"><h1 title="${esc(row.name)}">${esc(row.name)}</h1>
        <span class="acts"><button id="cmpBtn" class="tint-blue ${inCmp ? "on" : ""}" title="Add to / remove from the compare set">${inCmp ? "✓ In compare" : "+ Compare"}</button>
        <span class="menu"><button id="expBtn" class="tint-green" title="Download this medium's curves (JSON / CSV)">Export ▾</button><div id="expMenu" hidden>
          ${rec?.blend ? `<button data-x="blendproj">Blend project — .blend.json</button>` : ""}<button data-x="json">Curves — JSON</button><button data-x="csv">Curves — CSV</button>${interlayerOf(id) ? `<button data-x="interlayer">Interlayer curves — JSON <small>(inferred)</small></button>` : ""}
          <span class="muted">Curves: CC BY-SA 4.0, with attribution. Your edits are exported from the Edit tab.</span></div></span></span>
        ${row.mine ? `<span class="acts"><button id="reBlend" title="Open this blend's recipe in the Blend tab">Open in Blend</button><button id="delBlend" class="tint-red" title="Delete this blend from this browser">Delete blend</button></span>` : ""}
        ${LOCAL.on ? "" : `${row.verified ? '<span class="badge ok">verified</span>' : ""}${row.hidden ? '<span class="badge hid">hidden in the app</span>' : ""}`}</div>
      <div class="meta">${esc(meta)}${variantLine(row) ? " · " + variantLine(row) : ""}</div>
      <div class="desc" title="${row.headline_quote ? "The maker's own description, quoted from the datasheet" : "Short description"}">${!row.headline || /^no manufacturer/i.test(row.headline) || row.headline.replace(/\W/g, "").toLowerCase() === ((row.brand || "") + row.name).replace(/\W/g, "").toLowerCase() ? "&nbsp;"
        : row.headline_quote ? `<q>${esc(row.headline)}</q> <span class="muted">— ${esc(row.brand || "the maker")}, datasheet</span>` : esc(row.headline)}</div>
      <div class="vopts">${axesSwitch()}${statsSwitch()}${LOCAL.on ? localCtl(row) : ""}${famOf(id).length > 1 ? `<label class="vsel" title="Other versions of this film (development, push / pull, grade, edition…)">Version <select id="variant" class="pill"></select></label>` : ""}</div></div><div class="aux" title="What the pointer is over"><h4>Help <small>hover anything</small><span class="sp"></span><button class="tourbtn hq" title="Guide to this tab: what it does and where everything is">?</button></h4><div class="hnow"></div></div></div>
    <div class="charts" id="charts"></div>
    <div class="grip vgrip" id="rgrip" title="Drag to resize the charts against the side panels"></div>
    <div class="rarea"><section class="pane props" title="Catalogue facts of this medium"><h4>Properties <small>${esc(row.group || "")}</small></h4><div class="props">${kv.map(([k, v, h]) => `<div><span>${k}</span><b>${h || (v === undefined || v === null || v === "" ? dash : esc(v))}</b></div>`).join("")}</div></section>
      <section class="pane docs">${docsHTML(rec)}</section><div class="hgrip" id="hgrip" title="Drag to share the height between the upper and lower panels (double-click: reset)"></div>
      <section class="pane provp">${provHTML(rec || {}, row, list)}</section>
      <section class="pane helpc" id="helpc"><h4>Guide <small>how this view works</small></h4><div class="hguide">${HELP_GUIDE}</div></section></div></div>`;
  main.querySelector(".dview").style.setProperty("--rw", LS.get("rightW", 660) + "px");
  bindRightGrip(main.querySelector(".dview"));
  main.querySelector(".dview").classList.toggle("nostats", !VIEW.stats);
  bindViewSwitches(() => renderDetail(id));
  renderVariantMenu(); $("#variant")?.addEventListener("change", (e) => { location.hash = `#/m/${encodeURIComponent(e.target.value)}`; });
  showHelp(null);
  $("#cmpBtn").addEventListener("click", () => { toggleCompare(id); renderDetail(id); });
  bindExport(rec, row, list);
  if (row.mine) {
    $("#delBlend").addEventListener("click", () => deleteBlend(id));
    $("#reBlend").addEventListener("click", () => { const b = rec.blend; mixSet = b.films.map((f) => f.id).filter((x) => BY[x]);
      const n = mixSet.length; if (n === b.films.length && okB(b.project?.all, n)) mixB = structuredClone(b.project); else mixFromWeights(n === b.films.length ? b.weights : null, n);
      saveMix(); location.hash = "#/blend"; });
  }
  const host = $("#charts");
  for (const k of SLOTS) host.append(chartCard(id, k, slotChart(list, k)));
  fitCharts();
}

let fitT = null;
function fitCharts() { document.querySelectorAll("#charts .chart").forEach((b) => b._draw?.()); }
// Help cell (detail view): shows the help text of whatever is under the mouse; the native tooltip is held back meanwhile.
const HELP_GUIDE = `<div class="ph">Charts</div><ul>
  <li>Hover: every curve's value at the cursor</li>
  <li>Drag across: mark an interval · <kbd>I</kbd> / <kbd>O</kbd> set in / out at the cursor · <kbd>X</kbd> clears</li>
  <li>The <b>Edit</b> tab edits this film's curves (Bézier editor)</li></ul>
  <div class="ph">Curves and tags</div><ul>
  <li>Solid: traced from this medium's datasheet · dashed: not</li>
  <li>${pill("sheet")} traced · ${pill("borrowed")} from similar films · ${pill("template")} profile template · ${pill("modelled")} modelled · ${pill("profile")} built profile</li>
  <li><span class="edmark"></span> orange outline: curve you edited</li></ul>
  <div class="ph">Keys</div><ul><li><kbd>↑</kbd> / <kbd>↓</kbd> (or <kbd>k</kbd> / <kbd>j</kbd>): previous / next medium</li></ul>`;
// Help cell (user 2026-12-04): no box inside; idle it lists what this view does, on hover it names the thing and explains it
const HELP_IDLE = {
  browse: ["Hover a chart: values at the cursor · drag: measure an interval", "<kbd>↑</kbd> <kbd>↓</kbd> next film · tick films to compare"],
  compare: ["Up to six films on common axes", "Drag the pills to reorder · Copy link shares this view"],
  blend: ["Mix films of one kind, chart by chart · All moves every row", "<kbd>⌘Z</kbd> undo · <kbd>⇧⌘Z</kbd> redo"],
  edit: ["Every chart of this film · <b>Edit</b> opens it large", "Pick another film in the list or with <kbd>↑</kbd> <kbd>↓</kbd>"],
  editor: ["Click the curve: add an anchor · drag: move", "<kbd>⌘Z</kbd> undo · <kbd>⇧⌘Z</kbd> redo · <kbd>⌘S</kbd> save"],
};
const viewOf = () => (location.hash.startsWith("#/compare") ? "compare" : location.hash.startsWith("#/blend") ? "blend"
  : /^#\/edit\/[^/]+\/[^/?]+/.test(location.hash) ? "editor" : location.hash.startsWith("#/edit") ? "edit" : "browse");
function showHelp(text, label) {
  const b = document.querySelector(".dhead .hnow"); if (!b) return;
  b.innerHTML = text ? `${label ? `<span class="hk">${esc(label)}</span>` : ""}${esc(text).replace(/\n/g, "<br>")}`
    : `<ul class="hidle">${HELP_IDLE[viewOf()].map((l) => `<li>${l}</li>`).join("")}</ul>`;
  b.parentElement.classList.toggle("on", !!text);
}
function bindTopGrip(view) {   // horizontal divider between the upper and lower side panels (user 2026-12-04)
  const g = view.querySelector("#hgrip"), ra = view.querySelector(".rarea"); if (!g || !ra) return;
  const set = (v) => (v ? ra.style.setProperty("--rt", v + "px") : ra.style.removeProperty("--rt"));
  set(LS.get("rightTop", 0));
  g.addEventListener("pointerdown", (e) => {
    e.preventDefault(); try { g.setPointerCapture(e.pointerId); } catch {} g.classList.add("on");
    const top = ra.getBoundingClientRect().top, H = ra.clientHeight; let v = 0;
    // snap (user 2026-12-04): level with the gap between the two rows of chart cells, and (Blend) the bottom of the weight bars
    const snaps = [], c4 = view.querySelector("#charts > .chart:nth-child(4)"), c1 = view.querySelector("#charts > .chart:nth-child(1)");
    if (c4 && c1) snaps.push(Math.round((c1.getBoundingClientRect().bottom + c4.getBoundingClientRect().top) / 2 - top - 8));
    const wr = view.querySelector(".wts .wrows"); if (wr) snaps.push(Math.round(wr.getBoundingClientRect().bottom - top + 9));
    const mv = (ev) => { v = Math.round(Math.max(40, Math.min(H - 46, ev.clientY - top - 8)));
      const s = snaps.find((t) => Math.abs(t - v) < 16); if (s !== undefined) v = s; set(v); };   // free down to the lower panels' headers
    const up = () => { g.classList.remove("on"); if (v) LS.set("rightTop", v); g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); };
    g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up);
  });
  g.addEventListener("dblclick", () => { set(0); LS.set("rightTop", 0); });
}
function bindRightGrip(view) {
  bindTopGrip(view);
  const g = view.querySelector("#rgrip");
  g.addEventListener("pointerdown", (e) => {
    e.preventDefault(); try { g.setPointerCapture(e.pointerId); } catch {} g.classList.add("on");
    const right = view.getBoundingClientRect().right; let raf = 0, w = 0;
    const mv = (ev) => { w = Math.max(320, Math.min(1100, right - ev.clientX - 8)); view.style.setProperty("--rw", w + "px");
      cancelAnimationFrame(raf); raf = requestAnimationFrame(fitCharts); };
    const up = () => { g.classList.remove("on"); if (w) LS.set("rightW", w); g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); fitCharts(); };
    g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up);
  });
  g.addEventListener("dblclick", () => { view.style.setProperty("--rw", "660px"); LS.set("rightW", 660); fitCharts(); });
}
let helpEl = null;
function onHelpOver(e) {
  if (!document.querySelector("#helpc")) return;
  const t = e.target.closest?.("[title], [data-help]");
  if (t === helpEl) return;
  if (helpEl && helpEl.dataset.help !== undefined && !helpEl.hasAttribute("title")) { helpEl.setAttribute("title", helpEl.dataset.help); delete helpEl.dataset.help; }
  helpEl = t;
  if (!t) return showHelp(null);
  const txt = t.getAttribute("title") ?? t.dataset.help; if (t.hasAttribute("title")) { t.dataset.help = txt; t.removeAttribute("title"); }
  // the thing's own name (button / link / label text) above the explanation, when it is short and not already the text
  const own = (t.matches("button, a, label, .cm, .pill, .badge, h3, h4, th, td") ? t.textContent : "").replace(/\s+/g, " ").replace(/[▾×]/g, "").trim();
  showHelp(txt || null, own && own.length <= 48 && !txt?.startsWith(own) ? own : "");
}

function variantLine(row) {
  const b = baseId(row.id), others = ROWS.filter((r) => r.id !== row.id && r.id !== b && baseId(r.id) === b);
  if (!isVariant(row) && !others.length) return "";
  const n = others.length + (BY[b] && b !== row.id ? 1 : 0);
  return isVariant(row) ? `variant <b>${esc(variantLabel(row))}</b>${BY[b] ? ` of <a href="#/m/${encodeURIComponent(b)}">${esc(BY[b].name)}</a>` : ""} · ${n} other version${n === 1 ? "" : "s"}`
    : `${others.length} variant${others.length === 1 ? "" : "s"}`;
}

// ---------- export
const hasEdits = (rec) => !!rec && Object.keys(getSession(rec.id).charts || {}).length > 0;
function curvesDoc(rec, row, list) {
  return { id: row.id, name: row.name, brand: row.brand, generated: IDX.generated, credit: IDX.credit, licence: IDX.licence,
    copyright: rec.copyright, attribution: rec.attribution, blend: rec.blend,
    sources: (rec.sources || []).map((s) => ({ document: s.document, title: s.title, pages: s.pages, url: (s.via || []).find((v) => v.url)?.url })),
    interlayer: rec.interlayer, inferred: rec.inferred,
    interlayer_curves: ilExport(row, list),
    charts: Object.fromEntries(list.map((c) => [c.kind, { origin: c.origin, from: c.ch.from, method: c.ch.method,
      x: c.ch.xlabel || KIND[c.kind]?.x, y: KIND[c.kind]?.y, xlog: !!c.ch.xlog, ylog: !!c.ch.ylog, curves: c.curves }])) };
}
// the interlayer block of an export (local build, a medium with an interlayer file); undefined otherwise
const ilExport = (row, list) => { const il = interlayerOf(row.id); return il ? interlayerExport(il, list.find((c) => c.kind === "characteristic")?.curves) : undefined; };
function curvesCSV(rec, row, list) {
  const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
  const out = [`# ${row.name} (${row.id}) — ${IDX.credit}. ${IDX.licence}`, "chart,origin,curve,x,y"];
  for (const c of list) for (const [n, pts] of Object.entries(c.curves)) for (const [x, y] of pts) out.push([c.kind, c.origin, n, x, y].map(q).join(","));
  const il = ilExport(row, list);   // local build only: inferred interlayer ΔD (x = source density above base, y = ΔD target)
  if (il) for (const c of il.curves) c.D_source.forEach((x, i) => out.push(["interlayer", "inferred", `${c.source}->${c.target} dD`, x, c.dD_target[i]].map(q).join(",")));
  return out.join("\n") + "\n";
}
// Medium export is "coming soon" in the public build (user 2026-12-04): build_public.sh sets <html data-noexport>. The
// export buttons carry a "soon" tag and open a short note (corrections first, Watch › Releases to hear when it opens);
// downloads do nothing. Importing and saving in this browser still work.
const NOEXPORT = document.documentElement.hasAttribute("data-noexport");
const REPO = "https://github.com/alchemy-color/analog-medium-creator";
const NOEXPORT_MSG = "Export is coming soon. Until then, your edits and blends stay saved in this browser.";
const NOEXPORT_HTML = `<p><b>Downloading media is coming soon.</b> First, the traces get a round of checks by the community:
  if a curve looks off against its datasheet, please report it.</p>
  <p>Until then you can browse, compare, blend and edit freely; everything you make stays saved in this browser.</p>
  <p>To hear when export opens, <b>Watch</b> the <a href="${REPO}" target="_blank" rel="noopener">GitHub repo</a>
  (Watch › Custom › Releases).</p>`;
function soonSheet() {
  sheet("Export: coming soon", NOEXPORT_HTML, [["issue", "Report a bad trace"], ["ok", "OK", "primary"]],
    (a) => { if (a === "issue") window.open(`${REPO}/issues/new?template=1-bad-trace.yml`, "_blank", "noopener"); });
}
function lockExports() {
  if (!NOEXPORT) return;
  document.querySelectorAll("#expBtn, #export, #ovExport, #expAll, #bside").forEach((b) => {
    if (b.type === "checkbox") { if (!b.disabled) b.disabled = true; if (b.checked) b.checked = false; }
    if (b.dataset.locked) return; b.dataset.locked = "1"; b.title = NOEXPORT_MSG; b.classList.add("noexp");
    if (b.tagName === "BUTTON") { b.disabled = false; b.insertAdjacentHTML("beforeend", ' <span class="soon">soon</span>'); }
    const at = b.id === "expBtn" ? null : b.closest(".btns, label");
    if (at && !at.nextElementSibling?.classList.contains("noexpnote")) at.insertAdjacentHTML("afterend", `<p class="note noexpnote">${NOEXPORT_MSG}</p>`);
  });
}
function saveText(name, text, type) {
  if (NOEXPORT) return;
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function bindExport(rec, row, list) {
  const menu = $("#expMenu");
  $("#expBtn").addEventListener("click", (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; });
  document.addEventListener("click", () => (menu.hidden = true), { once: true });
  menu.addEventListener("click", async (e) => {
    const x = e.target.closest("button")?.dataset.x; if (!x) return; menu.hidden = true;
    if (x === "json") download(`${row.id}.curves.json`, curvesDoc(rec, row, list));
    if (x === "interlayer") download(`${row.id}.interlayer.json`, { id: row.id, name: row.name, ...ilExport(row, list) });
    if (x === "csv") saveText(`${row.id}.curves.csv`, curvesCSV(rec, row, list), "text/csv");
    if (x === "review") download(`${row.id}.json`, buildReview(rec, getSession(rec.id), row.colour === "bw"));
    if (x === "blendproj") download(`${row.id}.blend.json`, blendProject(row, rec));
    if (x === "all") download(`amc-web-edits-${new Date().toISOString().slice(0, 10)}.json`, await allEdits());
  });
}
async function allEdits() {
  const reviews = [];
  for (const id of editedIds()) {
    const rec = await loadMedium(id); if (!rec || !BY[id]) continue;
    const r = buildReview(rec, getSession(id), BY[id].colour === "bw"); if (Object.keys(r.charts).length) reviews.push(r);
  }
  return { reviews, note: "Analog Medium Creator (web): all edits; apply with tools/import_web_review.py <this file> --apply" };
}

function toggleCompare(id) {
  compare = compare.includes(id) ? compare.filter((x) => x !== id) : [...compare, id].slice(-6);
  LS.set("compare", compare); renderList();
}
const DASH = ["", "6 3", "2 3", "8 3 2 3", "1 2", "10 4"];
const MODES = [["side", "Side by side", "Each film in its own small chart, all on the same axes"],
  ["overlay", "Overlay", "All films in one chart: the dash style tells the films apart"], ["morph", "Morph", "Morph the curve shapes from film to film, A → … → last and back"]];
const modeSeg = () => `<span class="seg" id="modeSeg">${MODES.map(([m, l, t]) => `<button data-m="${m}" class="${cmpMode === m ? "on" : ""}" title="${t}">${l}</button>`).join("")}</span>`;
const canon = (n) => { const l = n.toLowerCase(); return /^(r|red)$/.test(l) ? "red" : /^(g|green)$/.test(l) ? "green" : /^(b|blue)$/.test(l) ? "blue"
  : /^(mtf_solid|borrowed|ctf_solid|neutral)$/.test(l) ? "neutral" : l; };
function pairs(ca, cb) {   // curves matched by name; a single curve pairs with each curve of the other side
  const A = Object.entries(ca).map(([n, p]) => [canon(n), p]), B = Object.entries(cb).map(([n, p]) => [canon(n), p]);
  const out = [];
  for (const [n, p] of A) { const q = B.find(([m]) => m === n); if (q) out.push([n, p, q[1]]); }
  if (out.length) return out;
  if (A.length === 1) return B.map(([n, q]) => [n, A[0][1], q]);
  if (B.length === 1) return A.map(([n, p]) => [n, p, B[0][1]]);
  return out;
}
function resample(pts, xlog, ylog, N = 160) {   // in plotted space (log on log axes), uniform in x over the curve's own span
  const P = pts.filter(([x, y]) => isFinite(x) && isFinite(y) && (!xlog || x > 0) && (!ylog || y > 0))
    .map(([x, y]) => [xlog ? Math.log10(x) : x, ylog ? Math.log10(y) : y]).sort((a, b) => a[0] - b[0]);
  if (P.length < 2) return null;
  const x0 = P[0][0], x1 = P.at(-1)[0], out = []; let j = 0;
  for (let i = 0; i <= N; i++) {
    const x = x0 + ((x1 - x0) * i) / N; while (j < P.length - 2 && P[j + 1][0] < x) j++;
    const [xa, ya] = P[j], [xb, yb] = P[j + 1], f = xb === xa ? 0 : Math.min(1, Math.max(0, (x - xa) / (xb - xa)));
    out.push([x, ya + f * (yb - ya)]);
  }
  return out;
}
const mix = (RA, RB, t, xlog, ylog) => RA.map(([xa, ya], i) => {
  const x = xa + t * (RB[i][0] - xa), y = ya + t * (RB[i][1] - ya);
  return [xlog ? Math.pow(10, x) : x, ylog ? Math.pow(10, y) : y];
});
let blendAnim = null;
const smoother = (x) => x * x * x * (x * (x * 6 - 15) + 10);   // smootherstep: eases out hard as it reaches either end
const MOVE = 1800, HOLD = 450, LEG = MOVE + HOLD, MAXBLEND = 6, LETTER = "ABCDEF";
/** position on the bounce A → B → … → last → … → A (user 2026-12-04: bounce, not loop): integer = on a film (held),
 *  fraction = between two (decelerating into each stop) */
const blendPos = (ms, n) => {
  const legs = 2 * (n - 1), leg = Math.floor(ms / LEG) % legs, p = ms % LEG, e = p < HOLD ? 0 : smoother((p - HOLD) / MOVE);
  return leg < n - 1 ? leg + e : legs - leg - e;
};
/** curves matched across all members by name (union of names, user 2026-12-04): a member with a single curve stands
 *  in for each name; a member without the curve (or the chart) gets null, and Blend fades that curve in / out */
function matchAll(maps) {
  const C = maps.map((m) => Object.entries(m || {}).map(([n, p]) => [canon(n), p]));
  const multi = C.filter((c) => c.length > 1).sort((a, b) => b.length - a.length);
  const names = multi.length ? [...new Set(multi.flatMap((c) => c.map(([n]) => n)))] : [C.find((c) => c.length)?.[0][0]].filter(Boolean);
  return names.map((n) => ({ n, ps: C.map((c) => (c.length === 1 ? c[0][1] : c.find(([m]) => m === n)?.[1]) || null) }));
}
// ---------- view switches (Browse and Compare): small toggles whose label says the current state
const sw = (id, on, onL, offL, title) => `<label class="sw" title="${esc(title)}"><input type="checkbox" id="${id}" ${on ? "checked" : ""} data-on="${esc(onL)}" data-off="${esc(offL)}"><span class="knob"></span><span class="sl">${esc(on ? onL : offL)}</span></label>`;
const axesSwitch = () => sw("vAxes", VIEW.axes === "common", "Common axes", "Datasheet axes",
  "Common axes: one fixed range per chart kind, so films compare at a glance. Datasheet axes: each chart on the ranges its sheet prints");
const statsSwitch = () => sw("vStats", VIEW.stats, "Interval stats", "Interval stats off", "Show the in / out interval statistics under each chart");
function bindViewSwitches(redraw) {
  document.querySelectorAll(".sw input").forEach((i) => i.addEventListener("change", () => { i.nextElementSibling.nextElementSibling.textContent = i.checked ? i.dataset.on : i.dataset.off; }));
  $("#vAxes")?.addEventListener("change", (e) => {
    VIEW.axes = e.target.checked ? "common" : "sheet"; LS.set("axes2", VIEW.axes);
    if (VIEW.axes === "common" && settings.crops) { settings.crops = false; LS.set("crops", false); $("#crops").checked = false; }   // crops need the sheet's axes
    redraw();
  });
  $("#vStats")?.addEventListener("change", (e) => { VIEW.stats = e.target.checked; LS.set("stats2", VIEW.stats); redraw(); });
}

// ---------- compare: the Browse layout (same six chart cells, same side panels), films A–F from the compare set
const cmpRows = () => compare.map((id) => BY[id]).filter(Boolean).slice(0, MAXBLEND);
const addOpts = () => `<option value="">+ Add a film…</option>${[...ROWS].sort((a, b) => a.name.localeCompare(b.name)).filter((r) => !compare.includes(r.id))
  .map((r) => `<option value="${esc(r.id)}">${esc(r.name)} — ${esc(r.brand)}</option>`).join("")}`;
const dashSample = (i) => `<svg width="28" height="6" class="dsm"><line x1="0" y1="3" x2="28" y2="3" stroke="currentColor" stroke-width="2" stroke-dasharray="${DASH[i]}"/></svg>`;
function membersHTML(rows) {
  return rows.map((r, i) => `<span class="cm" draggable="true" data-id="${esc(r.id)}" data-flip="c:${esc(r.id)}" title="${esc(r.name)} — ${esc(r.brand)}${cmpMode === "overlay" ? " (dash style in Overlay)" : ""} (drag to reorder)"><b>${LETTER[i]}</b>${cmpMode === "overlay" ? dashSample(i) : ""}<a href="#/m/${encodeURIComponent(r.id)}" draggable="false">${esc(r.name)}</a><button class="link" data-rm="${esc(r.id)}" title="Take ${esc(r.name)} out of the compare set">×</button></span>`).join("")
    + (rows.length < MAXBLEND ? `<select id="cadd" class="pill" title="Add a film to the compare set (up to ${MAXBLEND})">${addOpts()}</select>` : "");
}
const CMP_GUIDE = {
  side: `<div class="ph">Side by side</div><ul><li>Each cell shows every film in its own small chart, lettered A–F.</li><li>All films share one scale (Compare is always on common axes).</li></ul>`,
  overlay: `<div class="ph">Overlay</div><ul><li>All films in one chart; colour = layer, dash style = film (see the letters above).</li><li>Drag across a chart to mark an interval: the stats list every film's curves.</li></ul>`,
  morph: `<div class="ph">Morph</div><ul><li>Curve shapes morphed point by point over each curve's own span (log on log axes), bouncing A → B → … → last → … → A.</li><li>The films themselves are drawn faint; a curve only some films have fades in on them and out on the others. Drag the dot to scrub; the shares show under it. Play / Pause.</li><li>Blend here → opens the mix at the dot in the Blend tab.</li><li>A viewing aid, not a medium.</li></ul>`,
};
const CMP_KEYS = `<div class="ph">Compare set</div><ul><li>Tick films in the list (up to ${MAXBLEND}), or + Add a film above; × takes one out.</li><li>Clear set unticks them all.</li></ul>`;
/** figures read off the traced curves (user 2026-12-04: the catalogue words were of little use side by side) */
const byName = (curves, re) => Object.entries(curves || {}).find(([n]) => re.test(n.toLowerCase()))?.[1];
function xAt(pts, yt) {   // first x where the curve crosses density yt (rising or falling)
  for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    if ((y0 - yt) * (y1 - yt) <= 0 && y0 !== y1) return x0 + ((yt - y0) / (y1 - y0)) * (x1 - x0); }
  return null;
}
const peakX = (pts) => (pts?.length ? pts.reduce((a, b) => (b[1] > a[1] ? b : a))[0] : null);
const r3 = (v, d = 2) => (v === null || v === undefined || !isFinite(v) ? null : +v.toFixed(d));
function figuresOf(list) {
  const f = {}, ch = slotChart(list, "characteristic");
  if (ch) {
    const pts = [...(byName(ch.curves, /^(g|green)$/) || byName(ch.curves, /neutral|^n$|visual/) || Object.values(ch.curves)[0] || [])].sort((a, b) => a[0] - b[0]);
    if (pts.length > 2) {
      const ys = pts.map((p) => p[1]), lo = Math.min(...ys), hi = Math.max(...ys), sp = hi - lo;
      const a = xAt(pts, lo + 0.25 * sp), b = xAt(pts, lo + 0.75 * sp), u0 = xAt(pts, lo + 0.1), u1 = xAt(pts, hi - 0.1);
      Object.assign(f, { dmin: r3(lo), dmax: r3(hi), grad: a !== null && b !== null && a !== b ? r3(Math.abs((0.5 * sp) / (b - a))) : null,
        range: u0 !== null && u1 !== null ? r3(Math.abs(u1 - u0) / 0.30103, 1) : null });
    }
  }
  const ss = slotChart(list, "spectral_sensitivity");
  if (ss) { const c = ss.curves, B = peakX(byName(c, /^(b|blue)$/)), G = peakX(byName(c, /^(g|green)$/)), R = peakX(byName(c, /^(r|red)$/));
    f.sens = B || G || R ? [B, G, R].map((v) => (v ? Math.round(v) : "–")).join(" / ") : (peakX(Object.values(c)[0]) ? Math.round(peakX(Object.values(c)[0])) + "" : null); }
  const sd = slotChart(list, "spectral_density");
  if (sd) { const c = sd.curves, Y = peakX(byName(c, /^(y|yellow)$/)), M = peakX(byName(c, /^(m|magenta)$/)), C = peakX(byName(c, /^(c|cyan)$/));
    f.dyes = Y || M || C ? [Y, M, C].map((v) => (v ? Math.round(v) : "–")).join(" / ") : null; }
  return f;
}
function cmpPropsHTML(rows, recs, lists) {
  if (!rows.length) return `<p class="muted">No films yet.</p>`;
  const FG = lists.map(figuresOf);
  const F = [["Kind", (r) => r.category, "The maker's category"], ["ISO", (r) => r.iso], ["Process", (r) => r.process],
    ["D-min", (r, i) => FG[i].dmin, "Lowest density of the characteristic curve (green, or the neutral curve)"],
    ["D-max", (r, i) => FG[i].dmax, "Highest density of the characteristic curve"],
    ["Mid gradient", (r, i) => FG[i].grad, "Slope (density per log exposure) between 25 % and 75 % of the density range: the film's contrast"],
    ["Range (stops)", (r, i) => FG[i].range, "Exposure range between D-min + 0.1 and D-max − 0.1, in stops"],
    ["Sens. peaks B/G/R", (r, i) => FG[i].sens, "Wavelength (nm) of each layer's highest sensitivity"],
    ["Dye peaks Y/M/C", (r, i) => FG[i].dyes, "Wavelength (nm) of each dye's highest density"],
    ["MTF50 (lp/mm)", (r) => r.mtf50, "Frequency where the MTF falls to 50 % (computed from our trace of the sheet's MTF curve)"], ["Grain RMS", (r) => r.grain_rms, "RMS granularity: printed on the sheet, or computed from our trace of its granularity curves"]];
  return `<table class="ctab"><tr><th></th>${rows.map((r, i) => `<th title="${esc(r.name)}">${LETTER[i]}</th>`).join("")}</tr>${F.map(([l, f, h]) => `<tr><td${h ? ` title="${esc(h)}"` : ""}>${l}</td>${rows.map((r, i) => {
    const v = f(r, i); return v === undefined || v === null || v === "" ? "<td>–</td>" : `<td title="${esc(v)}">${esc(v)}</td>`; }).join("")}</tr>`).join("")}</table>
    <p class="note muted">Measured on the traced curves.</p>`;
}
function cmpProvHTML(rows, lists) {
  if (!rows.length) return `<p class="muted">No films yet.</p>`;
  const cell = (c) => (c ? `<span class="dot o-${esc(c.origin)}" title="${esc(ORIGIN[c.origin]?.long || c.origin)}${(c.ch.from || []).length ? ": " + esc(names(c.ch.from)) : ""}"></span>` : `<span class="dot o-none" title="none"></span>`);
  return `<p class="note">${Object.entries(ORIGIN).map(([o, v]) => `<span class="dot o-${o}"></span> ${esc(v.label)}`).join(" · ")}</p>
    <table class="ctab mat"><tr><th></th>${rows.map((r, i) => `<th title="${esc(r.name)}">${LETTER[i]}</th>`).join("")}</tr>${SLOTS.map((k) =>
    `<tr><td>${esc(slotTitle(k))}</td>${lists.map((l) => `<td>${cell(slotChart(l, k))}</td>`).join("")}</tr>`).join("")}</table>`;
}
function cmpDocsHTML(rows, recs) {
  if (!rows.length) return `<p class="muted">No films yet.</p>`;
  return rows.map((r, i) => `<div class="ph">${LETTER[i]} · ${esc(r.name)}</div><ul class="src">${(recs[i]?.sources || []).map((s) => `<li>${esc(s.title || s.document)}${
    ((l) => (l ? ` <a href="${esc(l.url)}" rel="noopener" target="_blank">open PDF ↗</a>` : ""))((s.via || []).find((v) => v.url))}</li>`).join("") || "<li class='muted'>none recorded</li>"}</ul>`).join("");
}

let cmpLive = [], bU = 0, morphN = null;
/** shareable links (user 2026-12-04): #/compare?mode=<side|overlay|blend>&films=<id>,<id>… opens that comparison */
function cmpFromHash(h) {
  const q = new URLSearchParams(h.split("?")[1] || ""); if (!q.has("films") && !q.has("mode")) return;
  const md = q.get("mode") === "blend" ? "morph" : q.get("mode");
  if (MODES.some(([m]) => m === md)) { cmpMode = md; LS.set("cmpMode", cmpMode); }
  if (q.has("films")) { compare = q.get("films").split(",").map(decodeURIComponent).filter((id) => BY[id]).slice(0, MAXBLEND); LS.set("compare", compare); renderList(); }
}
function syncCmpHash(rows) {
  const h = `#/compare?mode=${cmpMode}${rows.length ? "&films=" + rows.map((r) => encodeURIComponent(r.id)).join(",") : ""}`;
  if (location.hash !== h) { history.replaceState(null, "", h); lastHash = h; }
}
async function renderCompare() {
  const main = $("#main");
  if (blendAnim) { cancelAnimationFrame(blendAnim); blendAnim = null; }
  const rows = cmpRows(), recs = await Promise.all(rows.map((r) => loadMedium(r.id)));
  if (!location.hash.startsWith("#/compare")) return;
  const lists = recs.map((rec, i) => (rec ? chartsOf(rec, rows[i]) : []));
  const blend = cmpMode === "morph";
  main.innerHTML = `<div class="dview cview ${cmpMode !== "overlay" || !VIEW.stats ? "nostats" : ""}"><div class="dhead"><div class="hl">
      <div class="row"><h1>Compare</h1>${modeSeg()}<span class="acts"><button id="share" ${rows.length ? "" : "disabled"} title="Copy a link to this comparison (films and mode)">Copy link</button><button id="clr" class="tint-red" ${rows.length ? "" : "disabled"} title="Untick every film (empties the compare set)">Clear set</button></span></div>
      <div class="cmembers">${rows.length ? "" : `<span class="muted">Tick up to ${MAXBLEND} films in the list, or</span>`}${membersHTML(rows)}</div>
      ${blend && rows.length >= 2 ? `<div class="bctl"><button id="play" class="tint-blue" title="Play / pause the loop">❚❚ Pause</button>
        <div class="bsl" id="bsl" title="Drag to scrub between the films">${rows.map((r, k) => `<span class="mk" data-flip="m:${esc(r.id)}" style="left:${(k / (rows.length - 1)) * 100}%"><span class="nm" title="${esc(r.name)}"><b>${LETTER[k]}</b> ${esc(r.name)}</span><i></i></span>`).join("")}
        <div class="bth" id="bth"><span id="bpct"></span></div></div><button id="toBlend" class="primary" title="Open the mix at the dot's position in the Blend tab">Blend here →</button></div>` : cmpMode === "overlay" ? `<div class="vopts">${statsSwitch()}</div>` : ""}</div><div class="aux" title="What the pointer is over"><h4>Help <small>hover anything</small><span class="sp"></span><button class="tourbtn hq" title="Guide to this tab: what it does and where everything is">?</button></h4><div class="hnow"></div></div></div>
    <div class="charts" id="charts"></div>
    <div class="grip vgrip" id="rgrip" title="Drag to resize the charts against the side panels"></div>
    <div class="rarea"><section class="pane props" title="Catalogue facts, film by film"><h4>Properties <small>${rows.length} film${rows.length === 1 ? "" : "s"}</small></h4>${cmpPropsHTML(rows, recs, lists)}</section>
      <section class="pane docs"><h4>Documents <small>${recs.reduce((n, r) => n + (r?.sources || []).length, 0)} in all</small></h4>${cmpDocsHTML(rows, recs)}</section><div class="hgrip" id="hgrip" title="Drag to share the height between the upper and lower panels (double-click: reset)"></div>
      <section class="pane provp"><h4>Data provenance <small>where each chart comes from</small></h4>${cmpProvHTML(rows, lists)}</section>
      <section class="pane helpc" id="helpc"><h4>Guide <small>how this view works</small></h4><div class="hguide">${CMP_GUIDE[cmpMode]}${CMP_KEYS}</div></section></div></div>`;
  const view = main.querySelector(".dview");
  view.style.setProperty("--rw", LS.get("rightW", 660) + "px"); bindRightGrip(view); showHelp(null);
  main.querySelectorAll("#modeSeg button").forEach((b) => b.addEventListener("click", () => { cmpMode = b.dataset.m; LS.set("cmpMode", cmpMode); renderCompare(); }));
  $("#clr").addEventListener("click", () => { compare = []; LS.set("compare", compare); renderList(); renderCompare(); });
  syncCmpHash(rows);
  bindReorder(main.querySelector(".cmembers"), (ids) => { compare = [...ids, ...compare.filter((x) => !ids.includes(x))]; LS.set("compare", compare); renderList(); renderCompare(); });
  $("#share").addEventListener("click", async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(location.href); b.textContent = "Link copied"; }
    catch { prompt("Copy this link:", location.href); } setTimeout(() => b.isConnected && (b.textContent = "Copy link"), 1600); });
  main.querySelectorAll(".cm [data-rm]").forEach((b) => b.addEventListener("click", () => { toggleCompare(b.dataset.rm); renderCompare(); }));
  $("#cadd")?.addEventListener("change", (e) => { if (e.target.value) { toggleCompare(e.target.value); renderCompare(); } });
  bindViewSwitches(renderCompare);
  cmpLive = [];
  const host = $("#charts");
  SLOTS.forEach((k, si) => host.append(cmpCard(k, si, rows, lists)));
  fitCharts();
  if (blend && rows.length >= 2) startBlend(rows); else morphN = rows.length;
  flipPlay();
}
function cmpCard(k, si, rows, lists) {
  const box = document.createElement("div"); box.className = "chart";
  const cs = lists.map((l) => slotChart(l, k)), first = cs.find(Boolean), kind = first?.kind, title = slotTitle(k, first);
  const have = cs.filter(Boolean).length, same = cs.filter(Boolean).every((c) => c.kind === kind);
  const blank = (msg) => { box.classList.add("empty"); box.innerHTML = `<h3>${cardT(title, k, first)}<span class="pill o-none">none</span></h3><div class="p"><div class="blank"><span>${esc(msg)}</span></div></div><div class="stats"></div>`; return box; };
  if (!rows.length) return blank("No films in the compare set");
  if (!have) return blank(`None of them has this chart`);
  if (!same && cmpMode !== "side") return blank("Different chart kinds in this slot");
  const tags = cs.map((c, i) => `<span class="lt" title="${esc(rows[i].name)}: ${c ? esc(ORIGIN[c.origin]?.long || c.origin) + ((c.ch.from || []).length ? " (" + esc(names(c.ch.from)) + ")" : "") : "no such chart"}">${LETTER[i]}<span class="dot o-${c ? esc(c.origin) : "none"}"></span></span>`).join("");
  box.innerHTML = `<h3>${cardT(title, k, first)}<span class="sp"></span>${tags}</h3><div class="p"><div class="pw"></div></div><div class="stats"></div>`;
  const p = box.querySelector(".p"), pw = box.querySelector(".pw"), stats = box.querySelector(".stats"), meta = KIND[kind] || { x: "", y: "" };
  const own = cs.map((c) => (c ? seriesOf(c) : []));
  const axesFor = (series) => {
    const xlog = cs.some((c) => c?.ch.xlog), ylog = cs.some((c) => c?.ch.ylog);
    const cm = commonAxes(kind, Object.fromEntries(series.map((s, i) => [i, s.pts])));   // Compare is always on common axes (user 2026-12-04)
    return cm ? { xlog: cm.xlog, ylog: cm.ylog, xr: cm.xr, yr: cm.yr } : { xlog, ylog, xr: extent(series, xlog, 0), yr: extent(series, ylog, 1) };
  };
  const size = () => [Math.max(240, Math.round(pw.clientWidth)), Math.max(150, Math.round(pw.clientHeight))];
  if (cmpMode === "overlay") {
    const series = own.flatMap((l, i) => l.filter((s) => s.cls !== "halo").map((s) => ({ ...s, dash: DASH[i], title: `${LETTER[i]} ${s.title}` })));
    const ax = axesFor(series), cfake = { kind, ch: { xlog: ax.xlog, ylog: ax.ylog } };
    legend(p, cs.map((c, i) => (c ? { name: `${LETTER[i]} ${rows[i].name}`, color: "var(--neutral)", dash: DASH[i] } : null)).filter(Boolean));
    stats.innerHTML = statsHTML(cfake, series, selections[kind]);
    box._draw = () => { const [w, h] = size(); plot(pw, { series, ...ax, xlabel: meta.x, ylabel: meta.y, w, h, fill: true,
      sel: { key: kind, onChange: (S) => (stats.innerHTML = statsHTML(cfake, series, S)) } }); };
  } else if (cmpMode === "side") {
    pw.classList.add("multi");
    const shared = same ? axesFor(own.flat()) : null;
    box._draw = () => {
      pw.innerHTML = "";
      const cols = have <= 1 ? 1 : have <= 4 ? 2 : 3, rws = Math.ceil(have / cols);
      pw.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`; pw.style.gridTemplateRows = `repeat(${rws}, minmax(0, 1fr))`;
      const W = pw.clientWidth / cols, H = pw.clientHeight / rws;
      cs.forEach((c, i) => {
        if (!c) return;
        const cell = document.createElement("div"); cell.className = "mini"; cell.innerHTML = `<span class="ml" title="${esc(rows[i].name)}">${LETTER[i]}</span>`;
        const h = document.createElement("div"); cell.append(h); pw.append(cell);
        const o = shared ? { series: own[i], ...shared } : axesOf(c, own[i]);
        plot(h, { ...o, xlabel: "", ylabel: "", w: Math.max(120, Math.round(W - 4)), h: Math.max(90, Math.round(H - 4)), fill: true });
      });
    };
    legend(p, own.find((l) => l.length).filter((s) => s.cls !== "halo").map((s) => ({ name: s.title, color: s.color, dash: s.dash })));
  } else {   // blend
    if (rows.length < 2) return blank("Morph needs at least two films");
    const faint = [];
    const M = matchAll(cs.map((c) => c?.curves));
    M.forEach((o, j) => { const st = curveStyle(o.n, j); o.ps.forEach((pts, i) => pts && faint.push({ pts, color: st.color, dash: DASH[i] || "2 2", opacity: 0.35, width: 1 })); });
    if (!M.length) return blank("No matching curves");
    const ax = axesFor(faint);
    const P = M.map((o) => ({ ...o, R: o.ps.map((pts) => (pts ? resample(pts, ax.xlog, ax.ylog) : null)) })).filter((o) => o.R.some(Boolean));
    if (!P.length) return blank("No matching curves");
    legend(p, P.map((o, j) => ({ name: o.n, color: curveStyle(o.n, j).color })));
    box._draw = () => {
      const [w, h] = size();
      const T = plot(pw, { series: faint, ...ax, xlabel: meta.x, ylabel: meta.y, w, h, fill: true });
      T.hoverSeries = [];
      const paths = P.map((o, j) => { const st = curveStyle(o.n, j), hs = { pts: [], color: st.color, title: o.n }; T.hoverSeries.push(hs); return { o, hs, el: drawSeriesEl(T, st.color) }; });
      cmpLive[si] = { T, paths, xlog: ax.xlog, ylog: ax.ylog }; blendUpdate();
    };
  }
  return box;
}
function blendUpdate() {
  const rows = cmpRows(), N = rows.length; if (N < 2) return;
  const i = Math.min(Math.floor(bU), N - 2), f = bU - i, j = i + 1;
  const th = $("#bth"); if (th) th.style.left = `${(bU / (N - 1)) * 100}%`;
  const rd = $("#bpct");   // percentages under the dot (user 2026-12-04); nothing on a film's own stop
  if (rd) { const p = Math.round(f * 100); rd.textContent = p === 0 || p === 100 ? "" : `${LETTER[i]} ${100 - p} · ${LETTER[j]} ${p} %`; }
  const tb = $("#toBlend"); if (tb) {   // three states (user 2026-12-04): blend the two films here / they cannot be blended / on a stop: just go to Blend
    const p = Math.round(f * 100), stop = p === 0 || p === 100, ok = natureOf(rows[i]) === natureOf(rows[j]), mode = stop ? "go" : ok ? "here" : "no";
    if (tb.dataset.mode !== mode || mode === "here") {
      tb.dataset.mode = mode; tb.disabled = mode === "no"; tb.classList.toggle("primary", mode === "here");
      tb.textContent = mode === "go" ? "Go to Blend ›" : mode === "here" ? "Blend here →" : `Can't blend: ${kindDiff(rows[i], rows[j])}`;
      tb.title = mode === "go" ? "Open the Blend tab (the dot is on a film: move it between two films to blend them)"
        : mode === "here" ? `Open ${rows[i].name} ${100 - p} % + ${rows[j].name} ${p} % in the Blend tab`
        : `${rows[i].name} (${natureLabel(rows[i])}) and ${rows[j].name} (${natureLabel(rows[j])}) are different kinds: they cannot be blended`;
    }
  }
  document.querySelectorAll("#bsl .mk").forEach((m, k) => m.classList.toggle("on", Math.abs(bU - k) < 0.02));
  for (const L of cmpLive) if (L) for (const p of L.paths) {   // a curve one film lacks fades out towards it, in towards the films that have it
    const A = p.o.R[i], B = p.o.R[j], a = (A ? 1 - f : 0) + (B ? f : 0);
    if (!A && !B) { p.hs.pts = []; p.el.setAttribute("d", ""); continue; }
    const pts = A && B ? mix(A, B, f, L.xlog, L.ylog) : mix(A || B, A || B, 0, L.xlog, L.ylog);
    p.hs.pts = a > 0.05 ? pts : []; p.el.setAttribute("d", pathD(L.T, pts)); p.el.style.opacity = a.toFixed(3);
  }
}
function startBlend(rows) {
  const N = rows.length; bU = Math.min(bU, N - 1);
  if (morphN !== null && morphN < 2) LS.set("blendPlay", true);   // the morph starts playing as soon as a second film is there (user 2026-12-04)
  morphN = N; let playing = LS.get("blendPlay", true);
  const btn = $("#play"), bsl = $("#bsl");
  const stop = () => { if (blendAnim) cancelAnimationFrame(blendAnim); blendAnim = null; };
  const play = () => {
    stop(); let t0 = null; const start = Math.round(bU) * LEG;
    const step = (ts) => { if (!btn.isConnected) { blendAnim = null; return; } t0 ??= ts; bU = blendPos(start + ts - t0, N); blendUpdate(); blendAnim = requestAnimationFrame(step); };
    blendAnim = requestAnimationFrame(step);
  };
  const label = () => (btn.textContent = playing ? "❚❚ Pause" : "▶ Play");
  label(); blendUpdate(); if (playing) play();
  btn.addEventListener("click", () => { playing = !playing; LS.set("blendPlay", playing); label(); playing ? play() : stop(); });
  $("#toBlend").addEventListener("click", (e) => {   // the mix at the dot, as a new blend (user 2026-12-04)
    if (e.currentTarget.dataset.mode === "go") { location.hash = "#/blend"; return; }
    const i = Math.min(Math.floor(bU), N - 2), p = Math.round((bU - i) * 100);
    const go = () => { stop(); playing = false; label(); LS.set("blendPlay", false); mixSet = [rows[i].id, rows[i + 1].id]; mixB = { all: [100 - p], off: {} }; saveMix(); location.hash = "#/blend"; };
    const cur = mixRows();
    if (!cur.length || (cur.length === 2 && cur[0].id === rows[i].id && cur[1].id === rows[i + 1].id)) return go();
    sheet("Replace the current blend?", `The Blend tab holds ${cur.map((r) => esc(r.name)).join(", ")}. Blend here replaces it with ${esc(rows[i].name)} ${100 - p} % + ${esc(rows[i + 1].name)} ${p} %. Save the current blend first (Save as medium) to keep it.`,
      [["cancel", "Cancel"], ["go", "Replace", "primary"]], (a) => a === "go" && go());
  });
  const at = (ev) => { const r = bsl.getBoundingClientRect(); let u = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * (N - 1);
    const near = Math.round(u); if (Math.abs(u - near) < 0.05) u = near;   // snap onto a film's stop
    bU = u; blendUpdate(); };
  bsl.addEventListener("pointerdown", (ev) => {   // dragging: names on the stops, no shuffling title on the dot
    ev.preventDefault(); stop(); playing = false; label(); try { bsl.setPointerCapture(ev.pointerId); } catch {} bsl.classList.add("drag"); at(ev);
    const mv = (e) => at(e), up = () => { bsl.classList.remove("drag"); bsl.removeEventListener("pointermove", mv); bsl.removeEventListener("pointerup", up); };
    bsl.addEventListener("pointermove", mv); bsl.addEventListener("pointerup", up);
  });
}
function drawSeriesEl(T, color) {
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("class", "c"); p.setAttribute("stroke", color); p.setAttribute("stroke-width", "2"); T.layer.append(p); return p;
}


// ---------- Blend tab (user 2026-12-04): up to six films of the same kind mixed into a new medium. Weights are bars of
// shares adding up to 100 %. The All bar moves every characteristic; each characteristic keeps its own offset from All
// (it can be dragged on its own), and that offset is remembered past the ends of the scale ("headroom"), so a row
// clipped at 0 % / 100 % by a move of All returns to its own ratio when All comes back.
const natureOf = (r) => (r ? r.nature || `${r.type || "?"}|${r.colour || "?"}|${({ Paper: "paper", Instant: "instant", Print: "print" })[r.group] || "film"}` : "");
const natureLabel = (r) => { const [t, c, m] = natureOf(r).split("|"); return `${c === "bw" ? "B&W" : "colour"} ${t} ${m === "print" ? "print film" : m}`; };
const MSLOTS = SLOTS.filter((k) => k !== "other");
/** what makes two films unblendable, in a few words: "B&W + colour", "negative + positive", "film + paper" */
function kindDiff(a, b) {
  const [ta, ca, ma] = natureOf(a).split("|"), [tb, cb, mb] = natureOf(b).split("|"), out = [];
  if (ca !== cb) out.push(`${ca === "bw" ? "B&W" : "colour"} + ${cb === "bw" ? "B&W" : "colour"}`);
  if (ta !== tb) out.push(`${ta} + ${tb}`);
  if (ma !== mb) out.push(`${ma} + ${mb}`);
  return out.join(", ") || "different kinds";
}
let mixSet = LS.get("mix", []), mixB = LS.get("mixB", {}), mixLive = [];
const mixRows = () => mixSet.map((id) => BY[id]).filter(Boolean).slice(0, MAXBLEND);
const evenB = (n) => Array.from({ length: n - 1 }, (_, k) => Math.round(((k + 1) * 100) / n));
const okB = (b, n) => Array.isArray(b) && b.length === n - 1 && b.every((v) => Number.isFinite(v));
const monoB = (b) => b.every((v, k) => v >= 0 && v <= 100 && (!k || v >= b[k - 1]));
const allB = (n) => (okB(mixB.all, n) && monoB(mixB.all) ? mixB.all : evenB(n));
const offB = (k, n) => (okB(mixB.off?.[k], n) ? mixB.off[k] : Array(n - 1).fill(0));
const clampB = (v) => v.reduce((d, x, k) => (d.push(Math.max(k ? d[k - 1] : 0, Math.min(100, Math.round(x)))), d), []);
const dispB = (k, n) => (k === "all" ? allB(n) : clampB(allB(n).map((b, i) => b + offB(k, n)[i])));
const bandsW = (d) => [...d, 100].map((x, i) => x - (i ? d[i - 1] : 0));
const toB = (w) => w.slice(0, -1).map((_, i) => w.slice(0, i + 1).reduce((a, b) => a + b, 0));
const weightsFor = (k, n) => bandsW(dispB(k, n));
// undo / redo (user 2026-12-04): every committed change of the blend (films, order, weights) is one step
let mixCur = JSON.stringify({ s: mixSet, b: mixB }), mixUndo = [], mixRedo = [];
const saveMix = () => {
  LS.set("mix", mixSet); LS.set("mixB", mixB);
  const now = JSON.stringify({ s: mixSet, b: mixB });
  if (now !== mixCur) { mixUndo.push(mixCur); if (mixUndo.length > 100) mixUndo.shift(); mixRedo = []; mixCur = now; }
  mixHistUI();
};
function mixStep(from, to) {
  const st = from.pop(); if (!st) return; to.push(mixCur); mixCur = st;
  const o = JSON.parse(st); mixSet = o.s; mixB = o.b; LS.set("mix", mixSet); LS.set("mixB", mixB); renderBlend();
}
const mixHistUI = () => { const u = document.querySelector("#mUndo"), r = document.querySelector("#mRedo"); if (u) u.disabled = !mixUndo.length; if (r) r.disabled = !mixRedo.length; };
/** set the blend from effective weights (all + per characteristic), e.g. after a reorder or from an old recipe */
function mixFromWeights(W, n) {
  const all = Array.isArray(W?.all) && W.all.length === n ? toB(W.all) : evenB(n), off = {};
  for (const k of MSLOTS) if (Array.isArray(W?.[k]) && W[k].length === n) { const b = toB(W[k]); if (b.some((v, i) => v !== all[i])) off[k] = b.map((v, i) => v - all[i]); }
  mixB = { all, off };
}
/** share v of film i, the others rescaled to the rest in proportion (largest remainder: whole percentages adding up to 100) */
function setShare(w, i, v) {
  v = Math.max(0, Math.min(100, Math.round(v))); const rest = w.reduce((a, b, j) => a + (j === i ? 0 : b), 0), n = w.length;
  const raw = w.map((x, j) => (j === i ? v : rest ? (x / rest) * (100 - v) : (100 - v) / (n - 1)));
  const out = raw.map(Math.floor); let d = 100 - out.reduce((a, b) => a + b, 0);
  raw.map((x, j) => [x - Math.floor(x), j]).filter(([, j]) => j !== i).sort((a, b) => b[0] - a[0]).forEach(([, j]) => { if (d > 0) { out[j]++; d--; } });
  if (d > 0) out[i] += d; return out;
}
/** weighted point-by-point mix of resampled curves (plotted space); films without the curve or with 0 % drop out */
function wmix(R, w, xlog, ylog) {
  const idx = R.map((r, i) => (r && w[i] > 0 ? i : -1)).filter((i) => i >= 0), W = idx.reduce((a, i) => a + w[i], 0);
  if (!W) return null;
  return R[idx[0]].map((_, p) => { let x = 0, y = 0; for (const i of idx) { x += w[i] * R[i][p][0]; y += w[i] * R[i][p][1]; }
    x /= W; y /= W; return [xlog ? 10 ** x : x, ylog ? 10 ** y : y]; });
}
/** one characteristic of the blend: members' charts, matched curves resampled in the common-axes space */
function slotMix(k, lists) {
  const cs = lists.map((l) => slotChart(l, k)), first = cs.find(Boolean); if (!first) return null;
  const kind = first.kind; if (!cs.filter(Boolean).every((c) => c.kind === kind)) return { cs, kind, bad: true };
  const M = matchAll(cs.map((c) => c?.curves));
  const all = []; M.forEach((o) => o.ps.forEach((p) => p && all.push(p)));
  const cm = commonAxes(kind, Object.fromEntries(all.map((p, i) => [i, p])));
  const xlog = cm ? cm.xlog : cs.some((c) => c?.ch.xlog), ylog = cm ? cm.ylog : cs.some((c) => c?.ch.ylog);
  return { cs, kind, M, cm, xlog, ylog, R: M.map((o) => ({ n: o.n, R: o.ps.map((p) => (p ? resample(p, xlog, ylog) : null)) })).filter((o) => o.R.some(Boolean)) };
}
const SEGC = ["#4c8dff", "#f0a030", "#36b37e", "#e0567a", "#9b72e8", "#2bb3c0"];
function mixMembersHTML(rows) {
  const nat = rows[0] ? natureOf(rows[0]) : null;
  const opts = [...ROWS].filter((r) => !mixSet.includes(r.id) && (!nat || natureOf(r) === nat)).sort((a, b) => a.name.localeCompare(b.name));
  return rows.map((r, i) => `<span class="cm" draggable="true" data-id="${esc(r.id)}" data-flip="c:${esc(r.id)}" title="${esc(r.name)} — ${esc(r.brand)} (drag to reorder)"><i class="sq" style="background:${SEGC[i]}"></i><b>${LETTER[i]}</b><a href="#/m/${encodeURIComponent(r.id)}" draggable="false">${esc(r.name)}</a><button class="link" data-mrm="${esc(r.id)}" title="Take ${esc(r.name)} out of the blend">×</button></span>`).join("")
    + (rows.length < MAXBLEND ? `<select id="madd" class="pill" title="${nat ? "Only " + esc(natureLabel(rows[0])) + "s can join this blend" : "Add a film (the first one sets the kind)"}"><option value="">+ Add a film…</option>${opts.map((r) => `<option value="${esc(r.id)}">${esc(r.name)} — ${esc(r.brand)}</option>`).join("")}</select>` : "");
}
function barHTML(k, rows, has) {
  const n = rows.length, w = weightsFor(k, n); let acc = 0;
  return `<div class="mbar" data-k="${k}">${w.map((v, i) => `<span class="seg ${has[i] ? "" : "miss"}" data-i="${i}" style="flex-basis:${v}%;--c:${SEGC[i]}" title="${esc(rows[i].name)}: ${v} %${has[i] ? "" : " — has no such chart: its share goes to the others"} (double-click to type a value)">${v >= 7 ? `<b>${LETTER[i]}</b> ${v}%` : ""}</span>`).join("")}${w.slice(0, -1).map((v, i) => `<i class="bd" data-i="${i}" style="left:${(acc += v)}%" title="Drag to move the share between ${esc(rows[i].name)} and ${esc(rows[i + 1].name)}"></i>`).join("")}</div>`;
}
function weightsHTML(rows, lists) {
  if (rows.length < 2) return `<p class="muted">Add at least two films of the same kind.</p>`;
  const names = `<span></span><div class="mnames">${rows.map((r, i) => `<span class="mn" data-i="${i}" data-flip="n:${esc(r.id)}" style="--c:${SEGC[i]}" title="${esc(r.name)}"><b>${LETTER[i]}</b> ${esc(r.name)}</span>`).join("")}</div>`;
  return `<div class="wrows">${names}<span class="wl all" title="Moves every characteristic">All</span>${barHTML("all", rows, rows.map(() => true))}${MSLOTS.map((k) =>
    `<span class="wl" title="This characteristic on its own (All still moves it)">${esc(KIND[k]?.title || k)}</span>${barHTML(k, rows, lists.map((l) => !!slotChart(l, k)))}`).join("")}</div>`;
}
const BLEND_GUIDE = `<div class="ph">Blend</div><ul><li>Up to ${MAXBLEND} films of the same kind (colour negatives with colour negatives, slides with slides, B&amp;W with B&amp;W, papers with papers…). Drag the chips to reorder.</li>
  <li><b>All</b> moves every characteristic; a characteristic's own bar moves only it. Drag a border, or double-click a share to type it; the others adapt so the total stays 100 %.</li>
  <li>A characteristic pushed to 0 % or 100 % by All keeps its own ratio and gets it back when All returns.</li>
  <li>Curves are mixed point by point over each curve's own span (log on log axes). A film without a chart or curve gives its share to the others.</li>
  <li>Save as medium keeps the result in this browser (list group "My blends") and downloads its project file (.blend.json), which Open project… reloads. A blend is a mix of traced curves, not a datasheet film.</li></ul>`;
async function renderBlend() {
  const main = $("#main");
  if (blendAnim) { cancelAnimationFrame(blendAnim); blendAnim = null; }
  const rows = mixRows(), recs = await Promise.all(rows.map((r) => loadMedium(r.id)));
  if (!location.hash.startsWith("#/blend")) return;
  const lists = recs.map((rec, i) => (rec ? chartsOf(rec, rows[i]) : []));
  main.innerHTML = `<div class="dview cview mview nostats"><div class="dhead"><div class="hl">
      <div class="row"><h1>Blend</h1>${rows[0] ? `<span class="natc" title="Only films of this kind can join">${esc(natureLabel(rows[0]))}</span>` : ""}<span class="acts">
        <button id="mUndo" title="Undo the last change to the blend (⌘Z)">↶ Undo</button><button id="mRedo" title="Redo what you undid (⇧⌘Z)">↷ Redo</button>
        <button id="mSave" class="tint-green" ${rows.length >= 2 ? "" : "disabled"} title="Keep this blend as a medium in this browser and download its project file">Save as medium…</button></span></div>
      <div class="cmembers">${rows.length ? "" : `<span class="muted">Add up to ${MAXBLEND} films of the same kind:</span>`}${mixMembersHTML(rows)}</div>
      <div class="vopts mtools"><button id="mOpen" title="Load a blend project file (.blend.json)">Open project…</button><input type="file" id="mFile" accept=".json,application/json" hidden>
        <button id="mCmp" ${compare.length ? "" : "disabled"} title="Start from the films ticked for Compare (same kind as the first one only)">Use compare set</button>
        <button id="mShare" ${rows.length ? "" : "disabled"} title="Copy a link to this blend (films and weights)">Copy link</button>
        <button id="mClr" class="tint-red" ${rows.length ? "" : "disabled"} title="Take every film out of the blend">Clear</button></div></div><div class="aux" title="What the pointer is over"><h4>Help <small>hover anything</small><span class="sp"></span><button class="tourbtn hq" title="Guide to this tab: what it does and where everything is">?</button></h4><div class="hnow"></div></div></div>
    <div class="charts" id="charts"></div>
    <div class="grip vgrip" id="rgrip" title="Drag to resize the charts against the side panels"></div>
    <div class="rarea"><section class="pane wts" title="How much of each film goes into each characteristic"><h4>Weights <small>drag a border · double-click a share</small></h4>${weightsHTML(rows, lists)}</section>
      <div class="hgrip" id="hgrip" title="Drag to share the height between the upper and lower panels (double-click: reset)"></div>
      <section class="pane provp"><h4>Data provenance <small>where each chart comes from</small></h4>${cmpProvHTML(rows, lists)}</section>
      <section class="pane helpc" id="helpc"><h4>Guide <small>how this view works</small></h4><div class="hguide">${BLEND_GUIDE}</div></section></div></div>`;
  const view = main.querySelector(".dview");
  view.style.setProperty("--rw", LS.get("rightW", 660) + "px"); bindRightGrip(view); showHelp(null);
  syncMixHash(rows);
  const reset = () => { mixB = {}; saveMix(); renderBlend(); };
  main.querySelectorAll("[data-mrm]").forEach((b) => b.addEventListener("click", () => { mixSet = mixSet.filter((x) => x !== b.dataset.mrm); reset(); }));
  $("#madd")?.addEventListener("change", (e) => { if (e.target.value) { mixSet = [...mixSet, e.target.value].slice(0, MAXBLEND); reset(); } });
  $("#mClr").addEventListener("click", () => { mixSet = []; reset(); });
  $("#mCmp").addEventListener("click", () => useCompareSet((pick) => { mixSet = pick.map((r) => r.id); reset(); }));
  $("#mShare").addEventListener("click", async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(location.href); b.textContent = "Link copied"; }
    catch { prompt("Copy this link:", location.href); } setTimeout(() => b.isConnected && (b.textContent = "Copy link"), 1600); });
  $("#mSave").addEventListener("click", () => saveBlendSheet(rows, lists));
  $("#mUndo").addEventListener("click", () => mixStep(mixUndo, mixRedo)); $("#mRedo").addEventListener("click", () => mixStep(mixRedo, mixUndo)); mixHistUI();
  $("#mOpen").addEventListener("click", () => $("#mFile").click());
  $("#mFile").addEventListener("change", async (e) => { const f = e.target.files?.[0]; if (f) openBlendProject(await f.text()); });
  bindReorder(main.querySelector(".cmembers"), (ids) => {   // reorder: the weights follow their films
    const n = rows.length, perm = ids.map((id) => mixSet.indexOf(id)), W = { all: perm.map((i) => weightsFor("all", n)[i]) };
    for (const k of MSLOTS) W[k] = perm.map((i) => weightsFor(k, n)[i]);
    mixSet = ids; mixFromWeights(W, n); saveMix(); renderBlend();
  });
  bindWeights(rows);
  mixLive = [];
  const host = $("#charts");
  SLOTS.forEach((k, si) => host.append(mixCard(k, si, rows, lists)));
  fitCharts();
  flipPlay();
}
/** chips reorder by drag and drop (Compare and Blend) */
function bindReorder(box, done) {
  if (!box) return; let from = null;
  box.querySelectorAll(".cm[data-id]").forEach((c) => {
    c.addEventListener("dragstart", (e) => { from = c.dataset.id; c.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", from); });
    c.addEventListener("dragend", () => { c.classList.remove("dragging"); box.querySelectorAll(".cm").forEach((x) => x.classList.remove("dropL", "dropR")); });
    c.addEventListener("dragover", (e) => { if (!from) return; e.preventDefault(); const r = c.getBoundingClientRect(), right = e.clientX > r.left + r.width / 2;
      box.querySelectorAll(".cm").forEach((x) => x.classList.remove("dropL", "dropR")); c.classList.add(right ? "dropR" : "dropL"); });
    c.addEventListener("drop", (e) => { e.preventDefault(); if (!from || from === c.dataset.id) return;
      const ids = [...box.querySelectorAll(".cm[data-id]")].map((x) => x.dataset.id).filter((x) => x !== from), r = c.getBoundingClientRect();
      ids.splice(ids.indexOf(c.dataset.id) + (e.clientX > r.left + r.width / 2 ? 1 : 0), 0, from);
      flipFrom = { pos: flipSnap(), moved: from }; from = null; done(ids); });
  });
}
// reorder animation (user 2026-12-04): every chip / slider stop / name glides from where it was; the moved one pops
let flipFrom = null;
const flipSnap = () => Object.fromEntries([...document.querySelectorAll("[data-flip]")].map((el) => [el.dataset.flip, el.getBoundingClientRect()]));
function flipPlay() {
  if (!flipFrom) return; const { pos, moved } = flipFrom; flipFrom = null;
  document.querySelectorAll("[data-flip]").forEach((el) => {
    const a = pos[el.dataset.flip]; if (!a) return; const b = el.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
    const pop = el.dataset.flip.endsWith(moved);
    if (!dx && !dy && !pop) return;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)${pop ? " scale(1.12)" : ""}`, zIndex: pop ? 5 : 1 }, { transform: "none", zIndex: pop ? 5 : 1 }],
      { duration: pop ? 460 : 380, easing: "cubic-bezier(.2, .9, .25, 1.15)" });
  });
}
function mixCard(k, si, rows, lists) {
  const box = document.createElement("div"); box.className = "chart";
  const S = k === "other" ? null : slotMix(k, lists), first = S?.cs.find(Boolean) || lists.map((l) => slotChart(l, k)).find(Boolean), title = slotTitle(k, first);
  const blank = (msg) => { box.classList.add("empty"); box.innerHTML = `<h3>${cardT(title, k, first)}<span class="pill o-none">none</span></h3><div class="p"><div class="blank"><span>${esc(msg)}</span></div></div><div class="stats"></div>`; return box; };
  if (rows.length < 2) return blank(rows.length ? "Add a second film" : "No films in the blend");
  if (k === "other") return blank("Not blended (chart kinds differ between films)");
  if (!S) return blank("None of them has this chart");
  if (S.bad) return blank("Different chart kinds in this slot");
  if (!S.R.length) return blank("No matching curves");
  const meta = KIND[S.kind] || { x: "", y: "" };
  const tags = S.cs.map((c, i) => `<span class="lt" title="${esc(rows[i].name)}: ${c ? esc(ORIGIN[c.origin]?.long || c.origin) : "no such chart"}">${LETTER[i]}<span class="dot o-${c ? esc(c.origin) : "none"}"></span></span>`).join("");
  box.innerHTML = `<h3>${cardT(title, k, first)}<span class="sp"></span>${tags}</h3><div class="p"><div class="pw"></div></div><div class="stats"></div>`;
  const p = box.querySelector(".p"), pw = box.querySelector(".pw");
  const faint = []; S.M.forEach((o, j) => { const st = curveStyle(o.n, j); o.ps.forEach((pts, i) => pts && faint.push({ pts, color: st.color, dash: DASH[i] || "2 2", opacity: 0.3, width: 1 })); });
  const ax = S.cm ? { xlog: S.xlog, ylog: S.ylog, xr: S.cm.xr, yr: S.cm.yr } : { xlog: S.xlog, ylog: S.ylog, xr: extent(faint, S.xlog, 0), yr: extent(faint, S.ylog, 1) };
  legend(p, S.R.map((o, j) => ({ name: o.n, color: curveStyle(o.n, j).color })));
  box._draw = () => {
    const w = Math.max(240, Math.round(pw.clientWidth)), h = Math.max(150, Math.round(pw.clientHeight));
    const T = plot(pw, { series: faint, ...ax, xlabel: meta.x, ylabel: meta.y, w, h, fill: true }); T.hoverSeries = [];
    const paths = S.R.map((o, j) => { const st = curveStyle(o.n, j), hs = { pts: [], color: st.color, title: "blend " + o.n }; T.hoverSeries.push(hs); return { o, hs, el: drawSeriesEl(T, st.color) }; });
    mixLive[si] = { T, paths, k, S }; mixUpdate(si);
  };
  return box;
}
function mixUpdate(si) {
  const L = mixLive[si]; if (!L) return; const w = weightsFor(L.k, mixRows().length);
  for (const p of L.paths) { const pts = wmix(p.o.R, w, L.S.xlog, L.S.ylog); p.hs.pts = pts || []; p.el.setAttribute("d", pts ? pathD(L.T, pts) : ""); }
}
function paintWeights() {
  const n = mixRows().length; if (n < 2) return;
  document.querySelectorAll(".wrows .mbar").forEach((bar) => {
    const w = weightsFor(bar.dataset.k, n); let acc = 0;
    bar.querySelectorAll(".seg").forEach((s, i) => { s.style.flexBasis = w[i] + "%"; s.innerHTML = w[i] >= 7 ? `<b>${LETTER[i]}</b> ${w[i]}%` : ""; s.title = s.title.replace(/: \d+ %/, `: ${w[i]} %`); });
    bar.querySelectorAll(".bd").forEach((b, i) => { acc += w[i]; b.style.left = acc + "%"; });
  });
  const d = [0, ...allB(n), 100];   // film names centred over their All share, moving with it
  document.querySelectorAll(".mnames .mn").forEach((m, i) => { m.style.left = (d[i] + d[i + 1]) / 2 + "%"; m.style.maxWidth = `max(48px, ${d[i + 1] - d[i]}%)`; m.classList.toggle("zero", d[i + 1] - d[i] === 0); });
}
const mixRedraw = () => mixLive.forEach((L, si) => L && mixUpdate(si));
function bindWeights(rows) {
  const n = rows.length; if (n < 2) return;
  paintWeights();
  const commit = () => { saveMix(); syncMixHash(rows); paintWeights(); mixRedraw(); };
  document.querySelectorAll(".wrows .mbar").forEach((bar) => {
    const k = bar.dataset.k;
    bar.querySelectorAll(".bd").forEach((bd) => bd.addEventListener("pointerdown", (e) => {
      e.preventDefault(); try { bd.setPointerCapture(e.pointerId); } catch {} bd.classList.add("on");
      const i = +bd.dataset.i, r = bar.getBoundingClientRect(); let raf = 0;
      const mv = (ev) => {
        const d = dispB(k, n), lo = i ? d[i - 1] : 0, hi = i < n - 2 ? d[i + 1] : 100;
        const pos = Math.max(lo, Math.min(hi, Math.round(((ev.clientX - r.left) / r.width) * 100)));
        if (k === "all") { const B = [...allB(n)]; B[i] = pos; mixB.all = B; }   // All: every row follows with its own offset
        else { const off = [...offB(k, n)]; off[i] = pos - allB(n)[i]; mixB.off = { ...(mixB.off || {}), [k]: off }; }
        cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { paintWeights(); mixRedraw(); });
      };
      const up = () => { bd.classList.remove("on"); bd.removeEventListener("pointermove", mv); bd.removeEventListener("pointerup", up); commit(); };
      bd.addEventListener("pointermove", mv); bd.addEventListener("pointerup", up);
    }));
    bar.addEventListener("dblclick", (e) => {
      const sg = e.target.closest(".seg"); if (!sg) return;
      const i = +sg.dataset.i, w = weightsFor(k, n), v = prompt(`Share of ${rows[i].name} in ${k === "all" ? "every characteristic" : KIND[k]?.title || k} (%):`, w[i]);
      if (v === null || v.trim() === "" || isNaN(+v)) return;
      const nb = toB(setShare(w, i, +v));
      if (k === "all") mixB.all = nb; else mixB.off = { ...(mixB.off || {}), [k]: nb.map((b, j) => b - allB(n)[j]) };
      commit();
    });
  });
}
/** shareable links: #/blend?films=a,b,c&b=<All borders>&o.<kind>=<offsets> (older links with w= weights still open) */
function mixFromHash(h) {
  const q = new URLSearchParams(h.split("?")[1] || ""); if (!q.has("films")) return;
  mixSet = q.get("films").split(",").filter((id) => BY[id]).slice(0, MAXBLEND); const n = mixSet.length, nums = (v) => v.split(",").map(Number);
  if (q.has("w")) { const W = { all: nums(q.get("w")) }; for (const [key, v] of q) if (key.startsWith("w.")) W[key.slice(2)] = nums(v); mixFromWeights(W, n); }
  else { mixB = { all: q.has("b") ? nums(q.get("b")) : evenB(n), off: {} }; for (const [key, v] of q) if (key.startsWith("o.") && okB(nums(v), n)) mixB.off[key.slice(2)] = nums(v); }
  saveMix();
}
function syncMixHash(rows) {
  const n = rows.length, nz = (k) => offB(k, n).some((v) => v !== 0);
  const ps = n > 1 ? [`b=${allB(n).join(",")}`, ...MSLOTS.filter(nz).map((k) => `o.${k}=${offB(k, n).join(",")}`)] : [];
  const h = `#/blend${n ? `?films=${rows.map((r) => encodeURIComponent(r.id)).join(",")}${ps.length ? "&" + ps.join("&") : ""}` : ""}`;
  if (location.hash !== h) { history.replaceState(null, "", h); lastHash = h; }
}
// saved blends: a medium of this browser (list group "My blends"), curves and recipe kept, editable like any medium;
// the project file (.blend.json, "sidecar") holds everything needed to reopen it in the Blend tab
function blendRecord(name, rows, lists) {
  const n = rows.length, id0 = "blend_" + (name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "mix");
  let id = id0, j = 2; while (BY[id]) id = `${id0}_${j++}`;
  const charts = {}, weights = { all: weightsFor("all", n) };
  for (const k of MSLOTS) {
    const S = slotMix(k, lists); if (!S || S.bad || !S.R.length) continue;
    const w = weightsFor(k, n); if (w.some((v, i) => v !== weights.all[i])) weights[k] = w;
    const curves = {}; for (const o of S.R) { const pts = wmix(o.R, w, S.xlog, S.ylog); if (pts) curves[o.n] = pts.map(([x, y]) => [+x.toPrecision(5), +y.toPrecision(5)]); }
    if (!Object.keys(curves).length) continue;
    const any = S.cs.find(Boolean);
    charts[S.kind] = { curves, xlog: !!any.ch.xlog, ylog: !!any.ch.ylog, xlabel: any.ch.xlabel, origin: "mix", from: rows.filter((_, i) => S.cs[i] && w[i] > 0).map((r) => r.name) };
  }
  const films = rows.map((r) => ({ id: r.id, name: r.name, brand: r.brand }));
  const recipe = films.map((f, i) => `${f.name} ${weights.all[i]} %`).join(" · ");
  const now = new Date(), added = new Date(now - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  const row = { id, name, brand: "My blends", group: "My blends", nature: natureOf(rows[0]), category: "blend — " + natureLabel(rows[0]), type: rows[0].type, colour: rows[0].colour,
    added, charts: Object.keys(charts), mine: true, headline: "Blend of " + recipe };
  const project = { all: [...allB(n)], off: Object.fromEntries(MSLOTS.filter((k) => offB(k, n).some((v) => v)).map((k) => [k, [...offB(k, n)]])) };
  const rec = { id, charts, sources: [], blend: { films, weights, project }, copyright: IDX.credit,
    attribution: `Blend made in Analog Medium Creator from ${recipe}; source curves ${IDX.credit} (${IDX.licence}). Not a datasheet film.` };
  return { row, rec };
}
const blendProject = (row, rec) => ({ format: "analog-medium-creator/blend", version: 1, name: row.name, id: row.id, created: row.added, kind: row.category,
  films: rec.blend.films, borders: rec.blend.project?.all, offsets: rec.blend.project?.off || {}, weights: rec.blend.weights,
  note: "Weights: shares in %, per characteristic (all = every characteristic not listed). borders / offsets: the Blend tab's own state.",
  attribution: rec.attribution, charts: rec.charts });
function openBlendProject(text) {
  let P; try { P = JSON.parse(text); } catch { return showHelp("That file is not JSON."); }
  if (P?.format !== "analog-medium-creator/blend" || !Array.isArray(P.films)) return showHelp("Not a blend project file (.blend.json from Save as medium).");
  const ids = P.films.map((f) => f.id), miss = P.films.filter((f) => !BY[f.id]);
  if (miss.length) return showHelp(`This project needs films that are not in this dataset: ${miss.map((f) => f.name).join(", ")}.`);
  mixSet = ids.slice(0, MAXBLEND); const n = mixSet.length;
  if (okB(P.borders, n)) mixB = { all: P.borders, off: Object.fromEntries(Object.entries(P.offsets || {}).filter(([, v]) => okB(v, n))) };
  else mixFromWeights(P.weights, n);
  saveMix(); if (location.hash.startsWith("#/blend")) renderBlend(); else location.hash = "#/blend";
  setTimeout(() => showHelp(`Opened "${P.name}". Save as medium keeps a new copy.`), 300);
}
/** a small modal: title, html body, buttons [[action, label, class]] → cb(action) */
function sheet(title, body, buttons, cb) {
  const d = document.createElement("div"); d.className = "modal";
  d.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><div class="sbody">${body}</div>
    <div class="btns">${buttons.map(([a, l, c], k) => `${k === 1 && buttons.length === 2 ? '<span class="sp"></span>' : ""}<button data-a="${esc(a)}" class="${c || ""}">${l}</button>`).join("")}</div></div>`;
  document.body.append(d);
  const close = (a) => { d.remove(); document.removeEventListener("keydown", key); cb(a); };
  const key = (e) => { if (e.key === "Escape") close("cancel"); };
  document.addEventListener("keydown", key);
  d.addEventListener("click", (e) => { const a = e.target.closest("button")?.dataset.a || (e.target === d ? "cancel" : null); if (a) close(a); });
  (d.querySelector("button.primary") || d.querySelector("button"))?.focus();
}
/** Use compare set: films of different kinds cannot be blended — offer each kind present as its own blend */
function useCompareSet(apply) {
  const rows = compare.map((id) => BY[id]).filter(Boolean), groups = {};
  for (const r of rows) (groups[natureOf(r)] ||= []).push(r);
  const G = Object.values(groups);
  if (G.length <= 1) return apply(rows.slice(0, MAXBLEND));
  const body = `<p>The compare set mixes kinds that cannot be blended together (colour with B&amp;W, film with paper, negative with positive…). Blend which ones?</p>
    <ul class="kinds">${G.map((g) => `<li><b>${esc(natureLabel(g[0]))}</b> — ${g.map((r) => esc(r.name)).join(", ")}${g.length < 2 ? ' <span class="muted">(only one: add more in the Blend tab)</span>' : ""}</li>`).join("")}</ul>`;
  sheet("Different kinds in the compare set", body, [["cancel", "Cancel"], ...G.map((g, k) => [`k${k}`, `${esc(natureLabel(g[0]))} (${g.length})`, k === 0 ? "primary" : ""])],
    (a) => { if (a.startsWith("k")) apply(G[+a.slice(1)].slice(0, MAXBLEND)); });
}
function addBlend(row, rec) { ROWS.push(row); BY[row.id] = row; FAM[row.id] = [row]; putMedium(row.id, rec); }
function saveBlendSheet(rows, lists) {
  const d = document.createElement("div"); d.className = "modal";
  const def = rows.map((r) => r.name).join(" + ").slice(0, 60);
  d.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><h3>Save blend as a medium</h3>
    <p>Kept in this browser (list group "My blends"). The project file (.blend.json) holds the films, the weights and the curves: keep it to reopen or share the blend. A blend is a mix of traced curves, not a datasheet film.</p>
    <input id="bname" type="text" value="${esc(def)}" style="width:100%" maxlength="80">
    <label class="muted" style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="bside" checked> Download the project file (.blend.json)</label>
    <div class="btns"><button data-a="cancel">Cancel</button><span class="sp"></span><button data-a="save" class="primary">Save</button></div></div>`;
  document.body.append(d);
  const inp = d.querySelector("#bname"); inp.focus(); inp.select();
  const go = (a) => {
    if (a === "save") { const name = inp.value.trim(); if (!name) return inp.focus();
      const { row, rec } = blendRecord(name, rows, lists); LS.set("blend:" + row.id, { row, rec }); LS.set("blends", [...LS.get("blends", []), row.id]);
      if (d.querySelector("#bside").checked) download(`${row.id}.blend.json`, blendProject(row, rec));
      addBlend(row, rec); d.remove(); refresh(); location.hash = `#/m/${encodeURIComponent(row.id)}`; return; }
    d.remove();
  };
  d.addEventListener("click", (e) => { const a = e.target.closest("button")?.dataset.a || (e.target === d ? "cancel" : null); if (a) go(a); });
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go("save"); if (e.key === "Escape") go("cancel"); });
}
function deleteBlend(id) {
  if (!confirm(`Delete the blend "${BY[id]?.name}" from this browser? This cannot be undone (export its project file first to keep a copy).`)) return;
  localStorage.removeItem("amc-web:blend:" + id); LS.set("blends", LS.get("blends", []).filter((x) => x !== id));
  ROWS = ROWS.filter((r) => r.id !== id); delete BY[id]; delete FAM[id]; compare = compare.filter((x) => x !== id); LS.set("compare", compare);
  if (LS.get("last", "") === id) LS.set("last", shown[0]?.id || ROWS[0]?.id || "");
  refresh(); location.hash = shown[0] ? `#/m/${encodeURIComponent(shown[0].id)}` : "#/";
}

// ---------- Edit tab (user 2026-12-04): one medium, one chart, a large Bézier editor; the list picks the medium
const EKIND = { characteristic: "Characteristic", spectral_sensitivity: "Sensitivity", spectral_density: "Dyes", mtf: "MTF", granularity: "Granularity" };
const ekinds = (rec) => ORDER.concat(Object.keys(rec?.charts || {}).filter((k) => !ORDER.includes(k))).filter((k) => editable(k, rec?.charts?.[k]));
const EDIT_GUIDE = `<div class="ph">Mouse</div><ul><li><b>Click</b> the curve: add an anchor (the shape does not change)</li><li><b>Drag</b> an anchor or a handle</li>
  <li><b>Right-click</b> an anchor (or select it and press <kbd>⌫</kbd>): delete it, the neighbours are refitted</li>
  <li><b>Alt-drag</b> a handle: corner · <b>double-click</b> an anchor: smooth again</li></ul>
  <div class="ph">Keys</div><ul><li><kbd>⌘Z</kbd> undo · <kbd>⇧⌘Z</kbd> (or <kbd>⌘Y</kbd>) redo · <kbd>⌘S</kbd> save</li><li><kbd>↑</kbd> / <kbd>↓</kbd>: previous / next medium in the list (asks first if unsaved)</li></ul>
  <div class="ph">Versions</div><ul><li><b>Original</b>: as traced · <b>Unsaved</b>: a temporary version, a reload drops it · <b>Saved</b>: kept in this browser</li>
  <li>The traced curve stays drawn thin under an edited one (Show traced).</li><li>In the project: <code>tools/import_web_review.py</code>, then <code>tools/apply_review.py</code>.</li></ul>`;
function myEditsHTML(cur) {
  const ids = [...new Set([...unsavedIds(), ...editedIds()])].filter((x) => BY[x]);
  ids.sort((a, b) => (editState(b) === "unsaved") - (editState(a) === "unsaved") || BY[a].name.localeCompare(BY[b].name));
  return `<h4>My edits <small>${ids.length} ${ids.length === 1 ? "medium" : "media"} · this browser</small></h4>${ids.length
    ? `<ul class="myed">${ids.map((x) => { const st = editState(x), k = Object.keys(getSession(x).charts || {})[0] || "";
      return `<li class="${x === cur ? "cur" : ""}"><a href="#/edit/${encodeURIComponent(x)}/${esc(k)}" title="Open ${esc(BY[x].name)} in the editor">${esc(BY[x].name)}</a><span class="badge ${st === "unsaved" ? "edit" : "ok"}">${st || "edited"}</span></li>`; }).join("")}</ul>`
    : `<p class="muted">No edits yet.</p>`}
    <div class="btns"><button id="expAll" ${ids.length ? "" : "disabled"} title="All your edits in one file, for tools/import_web_review.py">Export all edits</button></div>`;
}
let EDITOR = null;
const VLABEL = { unsaved: "Unsaved", saved: "Saved" };
/** Edit tab, first page (user 2026-12-04): every chart of the film with an Edit button; Edit opens the large editor */
async function renderEditOverview(id) {
  const main = $("#main"), row = BY[id];
  if (!row) { main.innerHTML = `<p>Unknown medium <code>${esc(id)}</code>.</p>`; return; }
  const rec = await loadMedium(id);
  if (currentId() !== id || !location.hash.startsWith("#/edit")) return;
  const list = rec ? chartsOf(rec, row) : [], st = editState(id), sess = getSession(id);
  const meta = [row.brand, row.group, row.iso && "ISO " + row.iso, row.year].filter(Boolean).join(" · ");
  const crow = (c) => `<a class="crow" href="#/edit/${encodeURIComponent(id)}/${c.kind}" title="Open the ${esc((KIND[c.kind]?.title || c.kind).toLowerCase())} in the editor"><span class="dot o-${esc(c.origin)}" title="${esc(ORIGIN[c.origin]?.long || c.origin)}"></span><span class="t">${esc(KIND[c.kind]?.title || c.kind)}</span><span class="sp"></span>${
    c.edited ? `<span class="badge edit">edited</span>` : ""}${c.status ? `<span class="badge ${c.status === "ok" ? "ok" : "warn"}">${esc(c.status.replace("_", " "))}</span>` : ""}<span class="go">›</span></a>`;
  main.innerHTML = `<div class="dview eview eover nostats"><div class="dhead"><div class="hl">
      <div class="row"><h1>Edit</h1><h1 class="ename"><a href="#/m/${encodeURIComponent(id)}" title="Open ${esc(row.name)} in Browse">${esc(row.name)}</a></h1><span id="vstate" class="vstate ${st || ""}">${VLABEL[st] || "Original"}</span>
        <span class="acts"><button id="ovDiscard" class="tint-red" ${st === "unsaved" ? "" : "disabled"} title="Drop the unsaved changes">Discard</button><button id="ovSave" class="primary" ${st === "unsaved" ? "" : "disabled"} title="Keep this version in this browser">Save</button></span></div>
      <div class="meta">${esc(meta)}</div>
      <div class="etools"><span class="muted">Every chart of this film. <b>Edit</b> on a chart opens it in the large editor; pick another film in the list.</span></div>
    </div><div class="aux" title="What the pointer is over"><h4>Help <small>hover anything</small><span class="sp"></span><button class="tourbtn hq" title="Guide to this tab: what it does and where everything is">?</button></h4><div class="hnow"></div></div></div>
    <div class="charts" id="charts"></div>
    <div class="grip vgrip" id="rgrip" title="Drag to resize the charts against the side panels"></div>
    <div class="rarea"><section class="pane props" title="The charts of this film"><h4>Charts <small>${list.filter((c) => !c.noEdit).length} editable</small></h4><div class="crows">${list.filter((c) => !c.noEdit).map(crow).join("") || `<p class="muted">No curves to edit.</p>`}</div></section>
      <section class="pane docs"><h4>Version</h4><p class="note">${st === "unsaved" ? "Your changes are temporary: a reload drops them. Save keeps them in this browser." : st === "saved" ? "This browser holds a saved version of this film. Export it to apply it in the project." : "No edits yet: the curves as traced."}</p>
        <div class="btns"><button id="ovExport" ${Object.keys(sess.charts || {}).length ? "" : "disabled"} title="Download this film's review file for the project">Export review JSON</button>
        <label class="btnlike" title="Load a review file exported earlier">Import…<input type="file" id="ovImp" accept=".json" hidden></label></div>
        ${LOCAL.on ? `<div class="btns"><button id="ovProj" ${Object.keys(sess.charts || {}).length ? "" : "disabled"} title="Write this film's edits into analysis/reviews/${esc(id)}.json (tools/import_web_review.py: backup first; verified media are refused)">Save to project</button>
          <button id="ovRebuild" class="primary" ${Object.keys(sess.charts || {}).length ? "" : "disabled"} title="Save to the project, then rebuild the profile and plugin package (tools/apply_review.py), as the Mac app's Save &amp; Rebuild">Save &amp; Rebuild</button></div>
          <pre id="ovLog" class="joblog" hidden></pre>` : ""}</section>
      <div class="hgrip" id="hgrip" title="Drag to share the height between the upper and lower panels (double-click: reset)"></div>
      <section class="pane provp" id="myed">${myEditsHTML(id)}</section>
      <section class="pane helpc" id="helpc"><h4>Guide <small>mouse and keys</small></h4><div class="hguide">${EDIT_GUIDE}</div></section></div></div>`;
  const view = main.querySelector(".dview");
  view.style.setProperty("--rw", LS.get("rightW", 660) + "px"); bindRightGrip(view); showHelp(null);
  const again = () => { renderList(); renderEditOverview(id); };
  $("#ovSave").addEventListener("click", () => { saveSession(id); again(); });
  $("#ovDiscard").addEventListener("click", () => { discardTemp(id); again(); });
  $("#ovExport").addEventListener("click", () => download(`${id}.json`, buildReview(rec, getSession(id), row.colour === "bw")));
  for (const [bid, rebuild] of [["ovProj", false], ["ovRebuild", true]]) $("#" + bid)?.addEventListener("click", async () => {
    if (editState(id) === "unsaved") saveSession(id);
    const review = buildReview(rec, getSession(id), row.colour === "bw");
    if (!Object.keys(review.charts).length) return alert("No edits to save.");
    const log = $("#ovLog"); log.hidden = false; $("#ovProj").disabled = $("#ovRebuild").disabled = true;
    try {
      const ok = await saveToProject(review, rebuild, (t) => { log.textContent = t; log.scrollTop = log.scrollHeight; });
      if (ok && confirm("Saved in the project. Drop this browser's copy of the edits and reload the film from the project?")) { deleteSaved(id); location.reload(); }
      else if (!ok) alert("Not done: see the log.");
    } catch (err) { alert("Not saved: " + err.message); }
    finally { $("#ovProj") && ($("#ovProj").disabled = $("#ovRebuild").disabled = false); }
  });
  $("#ovImp").addEventListener("change", async (e) => { const f = e.target.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (j.stock && j.stock !== id && !confirm(`This file is for ${j.stock}, not ${id}. Load anyway?`)) return;
      putSession(id, sessionFromReview(rec, j)); again(); } catch (err) { alert("Not a review JSON: " + err.message); } });
  $("#expAll")?.addEventListener("click", async () => download(`amc-web-edits-${new Date().toISOString().slice(0, 10)}.json`, await allEdits()));
  const host = $("#charts");
  for (const k of SLOTS) { const c = slotChart(list, k), card = chartCard(id, k, c, true); host.append(card);
    if (c && !c.noEdit) { card.classList.add("eopen"); card.addEventListener("click", (e) => { if (!e.target.closest("a, button")) location.hash = `#/edit/${encodeURIComponent(id)}/${c.kind}`; }); } }
  fitCharts();
}
async function renderEdit(id, kind) {
  if (!kind) return renderEditOverview(id);
  const main = $("#main"), row = BY[id];
  if (!row) { main.innerHTML = `<p>Unknown medium <code>${esc(id)}</code>.</p>`; return; }
  const rec = await loadMedium(id);
  if (currentId() !== id || !location.hash.startsWith("#/edit")) return;
  const ks = ekinds(rec);
  if (!ks.length) { main.innerHTML = `<p>${esc(row.name)} has no curves to edit.</p>`; return; }
  if (!ks.includes(kind)) { kind = ks[0]; history.replaceState(null, "", `#/edit/${encodeURIComponent(id)}/${kind}`); lastHash = location.hash; }
  LS.set("editLast", { id, kind });
  const ch = rec.charts[kind], origin = ch.origin || "sheet";
  const kbtn = (k) => `<button data-k="${esc(k)}" class="${k === kind ? "on" : ""}" ${ks.includes(k) ? "" : "disabled"} title="${ks.includes(k) ? "Edit the " + esc((KIND[k]?.title || k).toLowerCase()) : "No " + esc((KIND[k]?.title || k).toLowerCase()) + " for this medium"}">${esc(EKIND[k] || KIND[k]?.title || k)}</button>`;
  const kinds = [...SLOTS.filter((k) => k !== "other"), ...ks.filter((k) => !SLOTS.includes(k))];
  main.innerHTML = `<div class="dview eview nostats"><div class="dhead"><div class="hl">
      <div class="row"><a class="btnlike back" href="#/edit/${encodeURIComponent(id)}" title="Back to all the charts of this film">‹ All charts</a><h1 class="ename"><a href="#/m/${encodeURIComponent(id)}" title="Open ${esc(row.name)} in Browse">${esc(row.name)}</a></h1><span id="vstate" class="vstate"></span>
        <span class="acts"><button id="discard" class="tint-red" title="Drop the unsaved changes (back to the saved version or the trace)">Discard</button><button id="save" class="primary" title="Keep this version in this browser (⌘S)">Save</button></span></div>
      <div class="ekinds"><span class="seg" id="ekinds">${kinds.map(kbtn).join("")}</span></div>
      <div class="etools"><button id="undo" title="Undo the last change (⌘Z)">↶ Undo</button><button id="redo" title="Redo what you undid (⇧⌘Z)">↷ Redo</button><span class="vsep"></span>${sw("lockx", false, "Lock x: vertical moves only", "Lock x off", "When on, dragging an anchor moves it up and down only (x stays where it was traced)")}
        ${sw("showorig", true, "Show traced", "Traced hidden", "Draw the traced curve thin under the curve you edited")}
        <span class="vsep"></span><span class="seg" id="tool" title="What a drag on the chart moves (Scale / Image need the sheet crop: Sheet crops on)"><button data-t="curves" title="Edit the curves (anchors and handles)">Curves</button><button data-t="scale" title="Move the scale: drag it onto the sheet's printed gridlines (its origin corner is orange); the sliders stretch it">Scale</button><button data-t="image" title="Move the sheet image: drag; Alt-drag scales it. The curves do not move">Image</button></span>
        <span id="scaleTools" class="stools" hidden><label title="Stretch the x scale about its origin corner">X <input type="range" id="kx" min="0.8" max="1.25" step="0.0005"><span id="kxv"></span></label><label title="Stretch the y scale about its origin corner">Y <input type="range" id="ky" min="0.8" max="1.25" step="0.0005"><span id="kyv"></span></label><button id="rscale" title="Back to the extraction's own scale">Reset scale</button></span>
        <span id="imgTools" class="stools" hidden><button id="rimg" title="Back to the crop's own position">Reset image</button></span>
        <span class="vsep"></span><button id="reset" title="Back to the traced curve (drops this curve's edits)">Reset curve</button><button id="del" title="Remove this curve from the chart (restorable in Curves)">Delete curve</button>
        ${origin !== "sheet" ? `<span class="badge warn" title="These curves were not traced from this medium's datasheet${(ch.from || []).length ? " (" + esc(names(ch.from)) + ")" : ""}; an edit makes them your own estimate">not from the sheet: ${esc(ORIGIN[origin]?.label || origin)}</span>` : ""}</div>
    </div><div class="aux" title="What the pointer is over"><h4>Help <small>hover anything</small><span class="sp"></span><button class="tourbtn hq" title="Guide to this tab: what it does and where everything is">?</button></h4><div class="hnow"></div></div></div>
    <div class="charts" id="charts"><div class="chart ecell"><h3><span class="t">${esc(KIND[kind]?.title || kind)}</span>${pill(origin, names(ch.from))}<span class="sp"></span><span class="muted" style="font-size:12.5px">${esc(ch.document ? ch.document + (ch.page ? ", p. " + ch.page : "") : "")}</span></h3><div class="pw"><div id="ed"></div></div></div></div>
    <div class="grip vgrip" id="rgrip" title="Drag to resize the editor against the side panels"></div>
    <div class="rarea"><section class="pane props" title="The curves of this chart"><h4>Curves <small>pick the curve to edit</small></h4><div id="curves" class="curvelist"></div><div id="deleted"></div></section>
      <section class="pane docs"><h4>Review &amp; version</h4>
        <div class="seg wide" id="status" title="Your verdict on this chart's trace">${[["unreviewed", "Unreviewed"], ["ok", "OK"], ["needs_revision", "Needs revision"]].map(([v, l]) => `<button data-v="${v}">${l}</button>`).join("")}</div>
        <textarea id="note" placeholder="What you checked or changed" title="Saved with the review"></textarea>
        <p id="vtext" class="note"></p>
        <div class="btns"><button id="export" title="Download this medium's review file (analysis/reviews/&lt;id&gt;.json format) for the project">Export review JSON</button>
        <label class="btnlike" title="Load a review file exported earlier">Import…<input type="file" id="imp" accept=".json" hidden></label>
        <button id="delsaved" class="link" title="Remove the saved version of this medium from this browser">Delete saved version</button></div></section>
      <div class="hgrip" id="hgrip" title="Drag to share the height between the upper and lower panels (double-click: reset)"></div>
      <section class="pane provp" id="myed">${myEditsHTML(id)}</section>
      <section class="pane helpc" id="helpc"><h4>Guide <small>mouse and keys</small></h4><div class="hguide">${EDIT_GUIDE}</div></section></div></div>`;
  const view = main.querySelector(".dview");
  view.style.setProperty("--rw", LS.get("rightW", 660) + "px"); bindRightGrip(view); bindViewSwitches(() => {}); showHelp(null);
  view.querySelectorAll("#ekinds button").forEach((b) => b.addEventListener("click", () => { location.hash = `#/edit/${encodeURIComponent(id)}/${b.dataset.k}`; }));
  const bindMy = () => $("#expAll")?.addEventListener("click", async () => download(`amc-web-edits-${new Date().toISOString().slice(0, 10)}.json`, await allEdits()));
  bindMy();
  let myT = 0;
  EDITOR = renderEditor(view, rec, row, kind, { shell: true, onState: () => { clearTimeout(myT); myT = setTimeout(() => { const m = $("#myed"); if (m) { m.innerHTML = myEditsHTML(id); bindMy(); } renderList(); }, 150); } });
  view.querySelector(".ecell")._draw = () => EDITOR?.resize();
}
const editHash = (id) => { const k = location.hash.match(/^#\/edit\/[^/]+\/([^/?]+)/)?.[1]; return `#/edit/${encodeURIComponent(id)}${k ? "/" + k : ""}`; };

function renderAbout() {
  $("#main").innerHTML = `<div class="about"><h1>About</h1>
  <p><b>This is above all a tracing project.</b> Every curve here is a trace of a chart printed in a manufacturer's datasheet:
  read off the page path by path (vector PDFs) or traced on the scan (raster), then checked on the sheet. Nothing was measured,
  nothing was tuned to taste, and nothing new about the films is claimed: the published datasheets are the authority, and
  where a trace and its sheet disagree, the sheet is right. Where a sheet prints no chart of a kind, the gap is filled from
  similar films or from the profile's template and marked as such (dashed curves, Borrowed / Template / Modelled tags).
  CineStill 50D, 400D and 800T come from the author's own chart shoots instead of a datasheet (Measured tag). Key figures say
  whether the sheet prints them (Datasheet) or they were computed from our trace of a sheet chart (Computed).</p>
  <p>The web version of <b>Analog Medium Creator</b>: ${ROWS.length} film, paper and instant media traced from manufacturer
  datasheets for the <a href="https://github.com/andreavolpato/spektrafilm">spektrafilm</a> simulation. Dataset ${esc(IDX.generated)}.</p>
  <p>${IDX.public || IDX.crops === false ? "Each chart is drawn on our own axes over the sheet's printed ranges; the source documents are linked, not included."
    : "Each chart shows the datasheet's chart (crop, 25 % by default: slider beside Sheet crops) with our extracted curves on top."}
  Solid curves are read off the film's own datasheet; <b>dashed</b> ones are not (borrowed from similar films, the profile's template,
  modelled, or the built profile) — every chart says which. Inferred figures are estimates, never measurements. The interlayer value is
  a render setting of the model (interlayer rule against Portra 400), not datasheet data.</p>
  <p>Keys: ↑ / ↓ (or k / j) step through the list. Hover a chart to read every curve's value at the cursor; drag across it to
  measure an interval (<kbd>I</kbd> / <kbd>O</kbd> / <kbd>X</kbd>). <b>Edit</b> opens a Bézier editor: click the curve to add an anchor,
  right-click an anchor to delete it, drag anchors and handles. Edits make a <b>temporary version</b> (lost on reload) until you
  <b>Save</b> it; saved versions stay in this browser only, and edited curves get an orange outline. Export a review JSON to apply
  it in the project (<code>tools/import_web_review.py</code>, then <code>tools/apply_review.py</code>).</p>
  <p><b>${esc(IDX.credit)}</b></p>
  <h2>Licence</h2><p>${esc(IDX.licence)}</p>
  <ul><li>Data: <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, derived from spektrafilm by <b>Andrea Volpato</b>
  (<a href="SPEKTRAFILM_LICENSE.txt">licence and preamble</a>, changes in <a href="CHANGELOG.txt">CHANGELOG.txt</a>).</li>
  <li>Code: <a href="LICENSE">GPL-3.0-or-later</a>.</li>
  <li>${IDX.public || IDX.crops === false ? "Datasheets are © their makers and are not included; each medium links to its sources" : "Datasheets and their chart crops are © their makers, shown for reference in this private repository"}; see <a href="SOURCES.md">SOURCES.md</a>.
  Some documents were found via the <i>Timeline of Historical Film Colors</i> (Flueckiger, filmcolors.org); none of its content is reproduced, only values read from the makers' charts.</li></ul>
  <p>Credits: <a href="CREDITS.md">CREDITS.md</a>.</p>
  ${NOEXPORT ? `<h2>Export: coming soon</h2>${NOEXPORT_HTML}` : ""}
  <h2>Accuracy</h2><p>The curves are traces of printed charts, not measurements: vector charts read path by path from the PDF, scanned charts traced and snapped to the ink, every curve checked by script for shape and overlaid on its sheet. Media verified by hand against their sheet are marked "verified". Tracing, scanning, axis
  calibration and the sheets' own printing all add error; some sheets are old, low-resolution or describe discontinued
  products, and film batches vary. Gap fills (borrowed, template, modelled) and inferred figures are estimates. Nothing
  here is warranted to be accurate, complete or current: check the original datasheet before relying on any value, and
  report errors. The data is provided "as is", without warranty of any kind (see the licences).</p>
  <h2>Research and education</h2><p>The material is presented for research, education and reference: the study, comparison
  and simulation of photographic media. It is not a manufacturer publication, not a substitute for the datasheets, and not
  advice for production, processing or purchase decisions.</p>
  <h2>No affiliation</h2><p>This is an independent project. It is not affiliated with, sponsored or endorsed by Eastman Kodak,
  Kodak Alaris, Fujifilm, Agfa, Ilford / Harman, Konica Minolta, Polaroid, Foma, Adox, Rollei, ORWO, Lomography, CineStill
  or any other maker, nor by the sites the documents were found on. Brand and product names are trademarks of their owners
  and are used only to identify the products described.</p>
  <h2>Copyright</h2><p>The datasheets are © their makers. They publish measured characteristics of each film. This project records those characteristics as values, from its own traces, on its own axes. None of the sheets' text, layout or graphics is reproduced (no documents, page images or chart crops: only citations and links to public copies), and the traces are no substitute for the sheets: check the original before relying on a value. The makers' descriptions shown
  in quotation marks are short attributed quotations. If you hold rights in any material here and object to its use, please
  get in touch through <a href="https://alchemycolor.com" target="_blank" rel="noopener">alchemycolor.com</a> and it will be
  reviewed promptly.</p>
  <h2>Privacy</h2><p>No accounts, no analytics, no cookies set by this site. Settings and your edits stay in your browser's
  local storage. No third-party scripts: the "Buy me a coffee" link only contacts buymeacoffee.com if you click it.</p>
  <h2>Also by Alchemy Color</h2><p><a href="https://github.com/alchemy-color/athanor" target="_blank" rel="noopener">Athanor</a> — spectral upsampling tables for spektrafilm ·
  <a href="https://alchemycolor.com" target="_blank" rel="noopener">alchemycolor.com</a></p></div>`;
}

// ---------- quick guide (user 2026-12-04, like Lightroom's first launch): the page dims, each step lights one area and
// points at it; first visit, or the ? button in the title bar
const WELCOME = { t: "Welcome to Analog Medium Creator", x: `Film, paper and instant media, <b>traced from the manufacturers' datasheets</b>. A quick tour of where things are.
    <p class="muted">Research reference: traces can contain errors, and the datasheets remain the authority. Not affiliated with or endorsed by any maker.</p>` };
// one guide per tab, shown the first time the tab is visited (user 2026-12-04); the ? button replays the current tab's
const TOURS = {
  browse: [
    { splash: true, t: "Browse", sub: "one film at a time", x: `<ul><li>Every film shows the <b>same six charts</b>, traced from its own datasheet, always in the same place.</li><li>Beside them: its properties, the source documents and where each curve comes from.</li><li>Find films in the <b>film list</b>: search, filter, sort; tick films to compare them.</li></ul>` },
    { s: ".side", ps: "#filmsBtn", px: "Tap <b>Films</b> for the list: search, filter by category or brand, sort. Tap a film to open it; <b>tick</b> films to compare them.", t: "The film list", x: "Search, filter by category or brand, and sort. Click a film to open it; <b>tick</b> films to compare them. <kbd>↑</kbd> <kbd>↓</kbd> step through the list." },
    { s: "#views", t: "Five tabs", x: "<b>Browse</b> one film · <b>Compare</b> up to six · <b>Blend</b> them into a new medium · <b>Edit</b> the curves · <b>About</b> the data and licences. Each has its own short guide the first time you open it." },
    { s: ".dhead > .hl", t: "The film", x: "Its name, the maker's own description, and the view options: <b>common axes</b> (films compare at a glance) or each sheet's own axes." },
    { s: "#charts", t: "Six charts, always in the same place", px: "Characteristic curves, spectral sensitivity, dye density, MTF, granularity and one more. Touch a chart to read values. Solid curves are traced from this film's sheet; <b>dashed</b> ones are not.", x: "Characteristic curves, spectral sensitivity, dye density, MTF, granularity and one more. <b>Hover</b> for every curve's value, <b>drag across</b> to measure an interval. Solid curves are traced from this film's sheet; <b>dashed</b> ones are not." },
    { s: ".dhead > .aux", t: "Help", x: "Hover anything on the page and this cell says what it is." },
    { s: ".rarea", t: "Side panels", px: "Below the charts: properties, the source documents (with links to the PDFs) and where each chart comes from.", x: "Properties, the source documents (with links to the PDFs), where each chart comes from, and a guide to the view. Drag the dividers to resize." },
    { s: ".ptog.r", t: "Hide the panels", x: "These blue tabs fold the film list and the side panels away for a bigger view, like Lightroom." },
    { s: ".dhead .hq", ps: ".top .phq", px: "The <b>?</b> replays the guide of the tab you are on.", t: "That's it", x: "The <b>?</b> in the Help cell replays the guide of the tab you are on." },
  ],
  compare: [
    { splash: true, t: "Compare", sub: "up to six films together", x: `<ul><li><b>Side by side</b>, <b>overlaid</b>, or <b>morphing</b> from one film to the next.</li><li>Always on common axes, with figures measured on the traces in columns A–F.</li><li>Share any comparison as a link.</li></ul>` },
    { s: "#modeSeg", t: "Three ways to compare", x: "<b>Side by side</b>: each film in its own small chart · <b>Overlay</b>: all in one, the dash style tells them apart · <b>Morph</b>: the curves flow from film to film." },
    { s: ".cmembers", t: "The films, A to F", x: "Tick films in the list, or <b>+ Add a film</b>; × takes one out. <b>Drag</b> the pills to reorder: the letters follow everywhere." },
    { s: ".bctl", t: "Morph", x: "Play / Pause, or <b>drag the dot</b> to scrub; the shares show under it. <b>Blend here</b> opens the mix at the dot in the Blend tab." },
    { s: "#charts", t: "The same six cells", x: "Every film on <b>common axes</b>, so shapes and levels compare directly." },
    { s: ".rarea .props", t: "Figures side by side", x: "D-min, D-max, contrast, range in stops, sensitivity and dye peaks: <b>measured on the traced curves</b>, one column per film." },
    { s: ".rarea .provp", t: "Where each chart comes from", x: "One dot per film and chart: traced from the sheet, borrowed, template or modelled." },
    { s: "#share", t: "Share it", x: "<b>Copy link</b> gives a link to this exact comparison: the films, their order and the mode." },
  ],
  blend: [
    { splash: true, t: "Blend", sub: "a new medium from films of one kind", x: `<ul><li>Mix up to six films chart by chart, with your own <b>weights</b> per characteristic.</li><li>See the blended curves over the films they come from.</li><li><b>Save as medium</b>: it joins the list in this browser, with a project file to reopen or share.</li></ul>` },
    { s: ".cmembers", t: "The films in the blend", x: "Up to six films <b>of one kind</b> (colour negatives with colour negatives…). Add them here or with <b>Use compare set</b>; drag to reorder." },
    { s: ".rarea .wts", t: "Weights", x: "<b>Drag a border</b> to share a characteristic between the films. The <b>All</b> row moves every row; a single row moves only itself. Double-click a share to type it." },
    { s: "#charts", t: "The blended curves", x: "The mix is drawn in colour, the films themselves faint behind it." },
    { s: "#mUndo", t: "Undo / redo", x: "Every change can be undone: <kbd>⌘Z</kbd>, redo <kbd>⇧⌘Z</kbd>." },
    { s: "#mSave", t: "Keep it", x: "<b>Save as medium</b> adds the blend to the list (My blends, this browser) and downloads a project file; <b>Open project…</b> reopens it. Copy link shares it." },
  ],
  edit: [
    { splash: true, t: "Edit", sub: "correct the traced curves", x: `<ul><li>Start from every chart of the film; <b>Edit</b> opens one in a large Bézier editor.</li><li>Your edits stay <b>in this browser</b>: temporary until you save them.</li><li>Export them as review files for the project's tools.</li></ul>` },
    { s: ".eview .dhead .row", t: "The film you edit", x: "Pick another one in the list (or <kbd>↑</kbd> <kbd>↓</kbd>). The tag says <b>Original</b>, <b>Unsaved</b> (a reload drops it) or <b>Saved</b> (kept in this browser)." },
    { s: "#charts", t: "All its charts", x: "The same six cells as Browse. <b>Edit</b> in a chart's corner (or a click on the chart) opens it in the large editor." },
    { s: ".rarea .props", t: "Charts", x: "The editable charts, with what you edited and your review verdicts. Click one to edit it." },
    { s: ".rarea .docs", t: "Version", x: "Save or discard your changes, export the review file for the project, or import one." },
    { s: "#myed", t: "My edits", x: "Every film you edited, unsaved first. <b>Export all edits</b> makes one file for the project's tools." },
  ],
  editor: [
    { splash: true, t: "The editor", sub: "one chart, large", x: `<ul><li>Each curve becomes a few <b>Bézier anchors</b> fitted to the trace: move them, add or remove them.</li><li>The traced curve stays drawn thin beneath your edit.</li><li>Undo, redo and save as you go.</li></ul>` },
    { s: ".eview .back", t: "Back to all charts", x: "Returns to every chart of this film." },
    { s: ".eview .dhead .row", t: "The film you edit", x: "Pick another one in the list (or <kbd>↑</kbd> <kbd>↓</kbd>). The tag says <b>Original</b>, <b>Unsaved</b> (a reload drops it) or <b>Saved</b> (kept in this browser)." },
    { s: "#ekinds", t: "Pick the chart", x: "Every chart of the medium can be edited; greyed ones are not on its sheet." },
    { s: ".ecell", t: "The editor", x: "Each curve is a few Bézier anchors fitted to the trace. <b>Click</b> the curve to add an anchor, <b>drag</b> anchors and handles, <b>right-click</b> an anchor to delete it, <b>Alt-drag</b> a handle for a corner." },
    { s: ".etools", t: "Tools", x: "<b>Lock x</b>: anchors move up and down only · <b>Show traced</b>: the original under your edit · Reset or delete a curve." },
    { s: ".rarea .props", t: "Curves", x: "Pick the curve to edit; deleted curves can be restored here." },
    { s: "#save", t: "Save, undo, redo", x: "<kbd>⌘Z</kbd> undo · <kbd>⇧⌘Z</kbd> redo · <kbd>⌘S</kbd> save. Leaving with unsaved changes asks first." },
    { s: "#myed", t: "My edits", x: "Every medium you edited, unsaved first. <b>Export all edits</b> makes one file for the project's tools." },
  ],
};
const tourKey = (v) => (v === "browse" ? "tourDone" : "tour:" + v);
function maybeTour(tries = 0) {   // first visit of a tab: its guide (once the view has rendered)
  clearTimeout(maybeTour.t);
  maybeTour.t = setTimeout(() => { const v = location.hash.startsWith("#/about") ? null : viewOf();
    if (!v || LS.get(tourKey(v), false) || document.querySelector(".tour, .modal")) return;
    if (!document.querySelector("#main .dview #charts > *") && tries < 10) return maybeTour(tries + 1);
    startTour(v); }, tries ? 400 : 900);
}
/** the area a step lights: the element's box, or the union of its children's (#charts is display: contents) */
function tourRect(sel) {
  const e = document.querySelector(sel); if (!e) return null;
  if (e.getClientRects().length) return e.getBoundingClientRect();
  const rs = [...e.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width && r.height); if (!rs.length) return null;
  const l = Math.min(...rs.map((r) => r.left)), t = Math.min(...rs.map((r) => r.top)), r = Math.max(...rs.map((r) => r.right)), b = Math.max(...rs.map((r) => r.bottom));
  return { left: l, top: t, right: r, bottom: b, width: r - l, height: b - t };
}
function startTour(view) {
  document.querySelector(".tour")?.remove(); document.querySelector(".notice")?.remove();
  if (!TOURS[view]) { view = "browse"; if (!/^#\/m\//.test(location.hash) && shown[0]) location.hash = `#/m/${encodeURIComponent(LS.get("last", shown[0].id))}`; }
  // first visit ever: the tab's splash card also welcomes and carries the research notice
  const T0 = TOURS[view], TOUR = LS.get("noticeOK", false) ? T0 : [{ ...T0[0], kick: "Welcome to Analog Medium Creator", x: T0[0].x + `<p class="muted">Curves traced from the manufacturers' datasheets, for research and reference: traces can contain errors, and the datasheets remain the authority. Not affiliated with or endorsed by any maker.</p>` }, ...T0.slice(1)];
  const L = document.querySelector(".layout"), hid = ["noside", "norp"].filter((c) => L.classList.contains(c));
  L.classList.remove(...hid); fitCharts();   // everything visible during the tour, folded back afterwards
  const d = document.createElement("div"); d.className = "tour";
  d.innerHTML = `<div class="tspot"></div><div class="tbox" role="dialog" aria-modal="true"><div class="tt"></div><div class="tx"></div>
    <div class="tnav"><span class="tdots"></span><span class="sp"></span><button data-a="skip" class="link">Skip</button><button data-a="back">‹ Back</button><button data-a="next" class="primary">Next ›</button></div><div class="tkeys">Tip: use the <kbd>←</kbd> <kbd>→</kbd> arrow keys · <kbd>Esc</kbd> to close</div></div>`;
  document.body.append(d);
  const ph = matchMedia("(max-width: 760px)").matches;
  const sel = (st) => (ph && st.ps) || st.s;
  const steps = () => TOUR.filter((st) => !st.s || tourRect(sel(st)));
  let i = 0;
  const show = () => {
    const S = steps(); i = Math.max(0, Math.min(S.length - 1, i)); let st = S[i];
    if (ph && st.px) st = { ...st, x: st.px };
    d.querySelector(".tt").innerHTML = (st.kick ? `<span class="kick">${esc(st.kick)}</span>` : "") + esc(st.t) + (st.sub ? ` <small>${esc(st.sub)}</small>` : ""); d.querySelector(".tx").innerHTML = st.x + (NOEXPORT && /export|download/i.test(st.x) ? `<p class="noexpnote">${NOEXPORT_MSG}</p>` : "");
    d.querySelector(".tdots").innerHTML = S.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("");
    d.querySelector("[data-a=back]").disabled = !i; d.querySelector("[data-a=next]").textContent = i === S.length - 1 ? "Done" : "Next ›";
    const sp = d.querySelector(".tspot"), bx = d.querySelector(".tbox"), vw = innerWidth, vh = innerHeight, pad = 6, gap = 16;
    bx.className = "tbox"; const bw = bx.offsetWidth, bh = bx.offsetHeight;
    if (!st.s) { Object.assign(sp.style, { left: vw / 2 + "px", top: vh / 2 + "px", width: "0px", height: "0px" });
      bx.classList.add("mid"); if (st.splash) bx.classList.add("splash"); const w2 = bx.offsetWidth, h2 = bx.offsetHeight;
      Object.assign(bx.style, { left: (vw - w2) / 2 + "px", top: (vh - h2) / 2 + "px" }); d.querySelector("[data-a=next]").focus({ preventScroll: true }); return; }
    const tg = document.querySelector(sel(st)); let r = tourRect(sel(st));
    if (r && (r.top < 0 || r.bottom > innerHeight) && tg?.getClientRects().length) { tg.scrollIntoView({ block: ph && r.height > innerHeight * 0.6 ? "start" : "center", behavior: "instant" }); r = tourRect(sel(st)); }
    const R = { l: Math.max(4, r.left - pad), t: Math.max(4, r.top - pad), r: Math.min(vw - 4, r.right + pad), b: Math.min(vh - 4, r.bottom + pad) };
    Object.assign(sp.style, { left: R.l + "px", top: R.t + "px", width: R.r - R.l + "px", height: R.b - R.t + "px" });
    const room = { right: vw - R.r, left: R.l, bottom: vh - R.b, top: R.t };
    const side = ["right", "left", "bottom", "top"].find((k) => room[k] >= ((k === "right" || k === "left") ? bw : bh) + gap + 8) || "mid";
    const cx = (R.l + R.r) / 2, cy = (R.t + R.b) / 2, clx = (v) => Math.max(10, Math.min(vw - bw - 10, v)), cly = (v) => Math.max(10, Math.min(vh - bh - 10, v));
    const pos = side === "right" ? [R.r + gap, cly(cy - bh / 2)] : side === "left" ? [R.l - gap - bw, cly(cy - bh / 2)]
      : side === "bottom" ? [clx(cx - bw / 2), R.b + gap] : side === "top" ? [clx(cx - bw / 2), R.t - gap - bh] : [(vw - bw) / 2, ph ? vh - bh - 12 : (vh - bh) / 2];
    Object.assign(bx.style, { left: pos[0] + "px", top: pos[1] + "px" }); bx.classList.add(side); d.querySelector("[data-a=next]").focus({ preventScroll: true });
    // the arrow points at the middle of the lit area, wherever the box was clamped to
    bx.style.setProperty("--ay", Math.max(16, Math.min(bh - 16, cy - pos[1])) + "px"); bx.style.setProperty("--ax", Math.max(16, Math.min(bw - 16, cx - pos[0])) + "px");
  };
  const close = () => { d.remove(); L.classList.add(...hid); fitCharts(); removeEventListener("resize", show); document.removeEventListener("keydown", key, true); LS.set(tourKey(view), true); LS.set("noticeOK", true); };
  const go = (a) => { if (a === "skip") return close(); if (a === "back") i--; if (a === "next") { if (i >= steps().length - 1) return close(); i++; } show(); };
  const key = (e) => { const a = { Escape: "skip", ArrowRight: "next", Enter: "next", " ": "next", ArrowLeft: "back" }[e.key]; if (a) { e.preventDefault(); e.stopPropagation(); go(a); } };
  d.addEventListener("click", (e) => { const a = e.target.closest("button")?.dataset.a; if (a) go(a); });
  document.addEventListener("keydown", key, true); addEventListener("resize", show);
  setTimeout(show, 50); setTimeout(show, 700);   // again once the medium has rendered
}

// Leaving the editor with an unsaved temporary version asks first (Save / Discard / Keep editing).
let lastHash = "";
const editOf = (h) => { const m = (h || "").match(/^#\/edit\/([^/?]+)/); return m ? decodeURIComponent(m[1]) : null; };
function leaveSheet(id, go) {
  const d = document.createElement("div"); d.className = "modal";
  d.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><h3>Unsaved edits</h3>
    <p>${esc(BY[id]?.name || id)} has a temporary version that is not saved. Save it in this browser, or discard the changes?</p>
    <div class="btns"><button data-a="keep">Keep editing</button><span class="sp"></span><button data-a="discard" class="danger">Discard</button><button data-a="save" class="primary">Save</button></div></div>`;
  document.body.append(d);
  const close = () => d.remove();
  d.addEventListener("click", (e) => {
    const a = e.target.closest("button")?.dataset.a || (e.target === d ? "keep" : null); if (!a) return;
    close(); if (a === "save") saveSession(id); if (a === "discard") discardTemp(id);
    if (a !== "keep") location.hash = go;
  });
  d.querySelector("[data-a=save]").focus();
}
function route() {
  let h = location.hash, m;
  if ((m = h.match(/^#\/m\/([^/]+)\/edit\/([^/]+)/))) { h = `#/edit/${m[1]}/${m[2]}`; history.replaceState(null, "", h); }   // old editor links
  if (h === "#/edit" || h === "#/edit/") { const L0 = LS.get("editLast", null), l0 = LS.get("last", ""), id0 = BY[l0] ? l0 : L0?.id && BY[L0.id] ? L0.id : shown[0]?.id;   // the medium being browsed
    h = `#/edit/${encodeURIComponent(id0 || "")}`; history.replaceState(null, "", h); }
  const was = editOf(lastHash);
  if (was && editOf(h) !== was && editState(was) === "unsaved") { const go = h; history.replaceState(null, "", lastHash); leaveSheet(was, go); return; }
  lastHash = h;
  $("#main").classList.toggle("fit", /^#\/(m\/[^/]+|edit\/.*|(compare|blend)(\?.*)?)$/.test(h));
  if (blendAnim) { cancelAnimationFrame(blendAnim); blendAnim = null; }
  if ((m = h.match(/^#\/edit\/([^/?]+)\/?([^/?]*)/))) renderEdit(decodeURIComponent(m[1]), m[2]);
  else if ((m = h.match(/^#\/m\/([^/]+)/))) renderDetail(decodeURIComponent(m[1]));
  else if (h.startsWith("#/compare")) { cmpFromHash(h); renderCompare(); }
  else if (h.startsWith("#/blend")) { mixFromHash(h); renderBlend(); }
  else if (h.startsWith("#/about")) renderAbout();
  else if (shown[0]) location.hash = `#/m/${encodeURIComponent(LS.get("last", shown[0].id))}`;
  const cur = currentId(); if (cur) LS.set("last", cur);
  renderVariantMenu();
  const rep = cur && BY[cur] ? repOf(cur).id : null;
  document.querySelectorAll("#list li").forEach((li) => { const on = li.dataset.id === rep; li.classList.toggle("sel", on); if (on) li.scrollIntoView({ block: "nearest" }); });
  const v = h.startsWith("#/compare") ? "#/compare" : h.startsWith("#/blend") ? "#/blend" : h.startsWith("#/edit") ? "#/edit" : h.startsWith("#/about") ? "#/about" : "#/";
  document.querySelectorAll("#views button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  maybeTour();
}

// Up / Down (or k / j) step through the list while a medium is shown; typing in a field is left alone.
function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input:not([type=checkbox]), textarea, select, [contenteditable]")) return;
  const d = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[e.key]; if (!d || !shown.length) return;
  const inEdit = location.hash.startsWith("#/edit/");
  if (!inEdit && !/^#\/m\/[^/]+$/.test(location.hash) && location.hash && location.hash !== "#/") return;
  e.preventDefault();
  const c = currentId(), i = c && BY[c] ? shown.indexOf(repOf(c)) : -1;
  const n = shown[Math.max(0, Math.min(shown.length - 1, i < 0 ? 0 : i + d))];
  if (n) location.hash = inEdit ? editHash(n.id) : `#/m/${encodeURIComponent(n.id)}`;
}

async function init() {
  if (NOEXPORT) { new MutationObserver(lockExports).observe(document.body, { childList: true, subtree: true });
    document.addEventListener("click", (e) => { if (e.target.closest?.("button.noexp")) { e.preventDefault(); e.stopImmediatePropagation(); soonSheet(); } }, true); }
  IDX = await loadIndex(); ROWS = IDX.media; for (const r of ROWS) BY[r.id] = r;
  if (IDX.local && await initLocal()) for (const r of ROWS) applyFlags(r);   // local server: live flags (tools/amc_local_server.py)
  if (IDX.local) {   // the private local database (crops, roll photos, ratings): never published (user 2026-12-07)
    document.title = "Analog Medium Creator (local, private)";
    (document.querySelector(".top .rgt") || document.querySelector(".top"))?.insertAdjacentHTML("afterbegin", `<span class="localtag" title="${LOCAL.on
      ? "Your private local database on this Mac: sheet crops, roll photos, ratings. Saves go to the project. Never published"
      : "Your private local database on this Mac (read only: start tools/amc_local_server.py to save). Never published"}">Local<span class="lp"> · private${LOCAL.on ? "" : " · read only"}</span></span>`);
  }
  for (const r of ROWS) (FAM[baseId(r.id)] ||= []).push(r);
  for (const f of Object.values(FAM)) f.sort((a, b) => isVariant(a) - isVariant(b) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  for (const id of LS.get("blends", [])) { const b = LS.get("blend:" + id, null); if (b?.row && b?.rec) addBlend(b.row, b.rec); }   // this browser's saved blends
  if (!GROUPS.includes(group)) group = "";
  $("#sort").value = sortKey;
  const hasCrops = !IDX.public && IDX.crops !== false;   // no datasheet crops in either build since 2026-12-04 (user)
  settings.crops = hasCrops && LS.get("crops", true); $("#crops").checked = settings.crops;
  $("#cropsLbl").hidden = !hasCrops;
  const cropOp = (v) => { document.documentElement.style.setProperty("--crop-op", v / 100); $("#cropOp").value = v; $("#cropOpV").textContent = v + " %"; };
  cropOp(LS.get("cropOp2", 25));   // opacity of the sheet crops (user 2026-12-07: slider, 25 % by default)
  $("#cropOp").addEventListener("input", (e) => { cropOp(+e.target.value); LS.set("cropOp2", +e.target.value); });
  settings.ink = LS.get("cropMode", "paper") === "ink"; $("#cropMode").value = settings.ink ? "ink" : "paper";   // Paper / Ink (user 2026-12-07)
  $("#cropMode").addEventListener("change", (e) => { settings.ink = e.target.value === "ink"; LS.set("cropMode", e.target.value); route(); });
  $("#views").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) location.hash = b.dataset.v === "#/" && location.hash.startsWith("#/edit/") ? `#/m/${encodeURIComponent(currentId())}` : b.dataset.v === "#/" ? `#/m/${encodeURIComponent(LS.get("last", shown[0]?.id || ""))}` : b.dataset.v; });
  document.addEventListener("keydown", onKey);
  document.addEventListener("keydown", (e) => {   // Blend: ⌘Z undo, ⇧⌘Z / ⌘Y redo
    if (!location.hash.startsWith("#/blend") || !(e.metaKey || e.ctrlKey) || e.target.closest?.("input, textarea, select") || document.querySelector(".modal, .tour")) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) { e.preventDefault(); mixStep(mixUndo, mixRedo); }
    else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); mixStep(mixRedo, mixUndo); }
  });
  document.addEventListener("mouseover", onHelpOver);
  VIEW.axes = LS.get("axes2", "common"); VIEW.stats = LS.get("stats2", false);
  if (settings.crops) VIEW.axes = "sheet";   // Sheet crops on = the sheet's axes (the two switches never contradict, user 2026-12-07)
  new ResizeObserver(() => { clearTimeout(fitT); fitT = setTimeout(() => { if (/^#\/(m\/[^/]+|edit\/.*|(compare|blend)(\?.*)?)$/.test(location.hash)) fitCharts(); }, 120); }).observe($("#main"));
  // resizable list: drag the sidebar's edge (width kept)
  const L = document.querySelector(".layout"), setW = (w) => L.style.setProperty("--side-w", Math.max(200, Math.min(560, w)) + "px");
  setW(LS.get("sideW", 270));
  L.append($("#grip"));   // the list handle sits on the split itself, not inside the list (user 2026-12-04)
  $("#grip").addEventListener("pointerdown", (e) => {
    e.preventDefault(); const g = e.currentTarget; try { g.setPointerCapture(e.pointerId); } catch {} g.classList.add("on");
    const mv = (ev) => setW(ev.clientX - 11), up = (ev) => { g.classList.remove("on"); LS.set("sideW", Math.max(200, Math.min(560, ev.clientX - 11))); g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); };
    g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up);
  });
  // collapse chevrons (user 2026-12-04, like Lightroom): the list on the left, the side panels on the right; state kept
  const tog = (cls, key, side, label) => {
    const b = document.createElement("button"); b.className = "ptog " + side; L.append(b);
    const set = (on) => { L.classList.toggle(cls, on); LS.set(key, on);
      b.textContent = (side === "l") === on ? "▸" : "◂"; b.title = (on ? "Show " : "Hide ") + label;
      fitCharts(); setTimeout(fitCharts, 60); };
    set(LS.get(key, false)); b.addEventListener("click", () => set(!L.classList.contains(cls)));
  };
  tog("noside", "hideList", "l", "the film list"); tog("norp", "hidePanels", "r", "the side panels (properties, provenance, help)");
  // phones (user 2026-12-04): the list is a drawer behind the Films button; picking a film closes it
  const phone = () => matchMedia("(max-width: 760px)").matches, drawer = (on) => document.body.classList.toggle("drawer", on);
  $("#filmsBtn").addEventListener("click", () => drawer(!document.body.classList.contains("drawer")));
  $("#scrim").addEventListener("click", () => drawer(false));
  $("#list").addEventListener("click", (e) => { if (phone() && e.target.closest("li") && !e.target.matches("input")) drawer(false); });
  addEventListener("hashchange", () => phone() && drawer(false));
  $("#crops").addEventListener("change", (e) => {
    settings.crops = e.target.checked; LS.set("crops", settings.crops);
    if (settings.crops) { VIEW.axes = "sheet"; LS.set("axes2", "sheet"); }
    route();
  });
  $("#sort").addEventListener("change", (e) => { sortKey = e.target.value; LS.set("sort", sortKey); renderList(); });
  $("#dir").addEventListener("click", () => { dir = -dir; LS.set("dir", dir); refresh(); });
  $("#selClear").addEventListener("click", () => { compare = []; LS.set("compare", compare); renderList(); if (location.hash.startsWith("#/compare")) renderCompare(); else route(); });
  $("#clear").addEventListener("click", () => { group = brand = ""; $("#q").value = ""; LS.set("group", ""); LS.set("brand", ""); for (const k in xf) delete xf[k]; LS.set("xf", xf); refresh(); });
  document.querySelectorAll("select.xf").forEach((el) => el.addEventListener("change", (e) => { xf[el.dataset.k] = e.target.value; LS.set("xf", xf); refresh(); }));
  $("#brand").addEventListener("change", (e) => { brand = e.target.value; LS.set("brand", brand); refresh(); });
  $("#groups").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    group = b.dataset.g; LS.set("group", group);
    if (brand && !ROWS.some((r) => r.brand === brand && inGroup(r, group))) { brand = ""; LS.set("brand", brand); }
    refresh();
  });
  let t; $("#q").addEventListener("input", () => { clearTimeout(t); t = setTimeout(refresh, 120); });
  $("#list").addEventListener("click", (e) => {
    const li = e.target.closest("li"); if (!li) return;
    if (e.target.matches("input[type=checkbox]")) { toggleCompare(li.dataset.id); if (location.hash.startsWith("#/compare")) renderCompare(); return; }
    location.hash = location.hash.startsWith("#/edit") ? editHash(li.dataset.id) : `#/m/${encodeURIComponent(li.dataset.id)}`;
  });
  window.addEventListener("hashchange", route);
  window.addEventListener("beforeunload", (e) => { if (unsavedIds().length) { e.preventDefault(); e.returnValue = ""; } });
  document.addEventListener("click", (e) => { if (e.target.closest(".hq")) { e.stopPropagation(); startTour(viewOf()); } });
  if (false) {   // the first-visit notice now opens every tab's first guide (WELCOME)   // first visit: what this site is (and is not)
    const n = document.createElement("div"); n.className = "notice";
    n.innerHTML = `<b>Research reference.</b> Curves traced from manufacturers' datasheets by an independent project: traces can contain errors,
      and the datasheets remain the authority. Not affiliated with or endorsed by any manufacturer. <a href="#/about">More</a> <button>OK</button>`;
    n.querySelector("button").addEventListener("click", () => { LS.set("noticeOK", true); n.remove(); });
    document.body.append(n);
  }
  refresh(); route();
}
init().catch((e) => { $("#main").innerHTML = `<p>Could not load the dataset (data/index.json): ${esc(e.message)}. Serve this folder over HTTP, e.g. <code>python3 -m http.server</code>.</p>`; });
