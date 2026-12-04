// SPDX-License-Identifier: GPL-3.0-or-later — Copyright (c) 2026 Paulo Cunha Martins - Alchemy Color
// Common axes: one fixed range per chart kind (per unit convention), so curves of different media can be compared at a
// glance; the datasheet axes (the sheet's printed ranges) stay the default. Display only: the data is never changed.
// Returns null when the chart's units fit no common range (then the datasheet axes are kept and the card says so).
const span = (curves) => {
  const P = Object.values(curves).flat().filter(([x, y]) => isFinite(x) && isFinite(y));
  return { P, x0: Math.min(...P.map((p) => p[0])), x1: Math.max(...P.map((p) => p[0])), y1: Math.max(...P.map((p) => p[1])) };
};
// log H axes come in three conventions (absolute lux·s, relative 0…, relative to grey −3…4): the one holding most points
const LOGH = [[-3, 4], [-4.75, 2.25], [-0.75, 6.25]];
const logHRange = (P, x0, x1) => ({ xr: x0 > -3.05 && x0 < -2.95 && x1 > 3.9 ? LOGH[0]
  : LOGH.map((r) => [r, P.filter(([x]) => x >= r[0] && x <= r[1]).length]).sort((a, b) => b[1] - a[1])[0][0] });

export function commonAxes(kind, curves) {
  const { P, x0, x1, y1 } = span(curves); if (!P.length) return null;
  let a = null;
  if (kind === "characteristic") a = { ...logHRange(P, x0, x1), yr: [0, 5], lowOK: true };
  else if (kind === "granularity") a = y1 > 1 ? null : { ...logHRange(P, x0, x1), yr: [0, 0.05] };
  else if (kind === "spectral_sensitivity") { const top = Math.ceil(y1 * 2) / 2 + 0.25; a = { xr: [340, 800], yr: [top - 4.5, top], lowOK: true }; }
  else if (kind === "spectral_density") a = { xr: [340, 800], yr: [-0.1, y1 <= 1.1 ? 1.1 : Math.ceil(y1 * 2) / 2] };
  else if (kind === "mtf") a = x1 < 6 ? null : { xr: [0.9, 250], yr: y1 <= 2 ? [0.05, 2] : [5, 200], xlog: true, ylog: true };
  if (!a) return null;
  a.xlog = !!a.xlog; a.ylog = !!a.ylog;
  const out = P.filter(([x, y]) => x < a.xr[0] || x > a.xr[1] || (!a.lowOK && y < a.yr[0] - 1e-9) || y > a.yr[1]).length;
  delete a.lowOK;   // sensitivity tails far below the peak (template extrapolation) may be cut
  return out / P.length > 0.05 ? null : a;
}
