// Local build only (tools/amc_local_server.py, 2026-12-07): writes your flags and chart reviews back to the project,
// the same files the Mac app writes (analysis/user_flags.json, analysis/reviews/<id>.json), and opens the source PDFs.
// Off everywhere else: the published site has no server and no IDX.local.
export const LOCAL = { on: false, flags: {}, reviews: {}, public: null };

export async function initLocal() {
  try {
    const r = await fetch("api/state", { cache: "no-store" });
    if (r.ok) Object.assign(LOCAL, await r.json(), { on: true });
  } catch {}
  return LOCAL.on;
}

async function post(url, body) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

/** One flag on one or more media; value null removes it. */
export async function setFlag(ids, key, value) {
  const j = await post("api/flag", { ids, key, value });
  for (const [id, f] of Object.entries(j.flags)) { if (Object.keys(f).length) LOCAL.flags[id] = f; else delete LOCAL.flags[id]; }
  return j;
}

/** A chart's review status (unreviewed | ok | needs_revision) and note. */
export async function setReview(id, kind, status, note) {
  const j = await post("api/review", { id, kind, status, note });
  (LOCAL.reviews[id] ||= {})[kind] = j.chart.status;
  return j;
}

/** The row's flag fields from the live file (the index is a snapshot). */
export function applyFlags(row) {
  const f = LOCAL.flags[row.id] || {};
  row.rating = f.rating ? +f.rating : undefined; row.verified = f.verified || undefined; row.hidden = f.hidden === "yes" || undefined;
}

/** The chart statuses from the live review files. */
export function applyReviews(rec) {
  const r = LOCAL.reviews[rec?.id];
  if (!r) return rec;
  rec.review ||= {}; rec.review.charts ||= {};
  for (const [k, s] of Object.entries(r)) rec.review.charts[k] = { ...(rec.review.charts[k] || {}), status: s };
  return rec;
}

export const pdfURL = (id, doc, page) => `pdf/${encodeURIComponent(id)}/${encodeURIComponent(doc)}${page ? "#page=" + page : ""}`;

/** Save this film's review into the project (tools/import_web_review.py), optionally rebuild (tools/apply_review.py);
 *  onLog gets the job's log while it runs; resolves true when it finished well. */
export async function saveToProject(review, rebuild, onLog) {
  await post("api/save-review", { review, rebuild });
  return waitJob(onLog);
}

/** Copy media into the PUBLIC database (scripts/promote_public.py; not pushed); no ids = only compare.
 *  The public database changes only this way (local and public split, user 2026-12-07). */
export async function promote(ids, onLog) {
  await post("api/promote", { ids });
  const ok = await waitJob(onLog);
  await initLocal();
  return ok;
}

async function waitJob(onLog) {
  for (;;) {
    await new Promise((r) => setTimeout(r, 700));
    const j = await (await fetch("api/job", { cache: "no-store" })).json();
    onLog?.(j.log);
    if (!j.running) return !!j.ok;
  }
}
