# Analog Medium Creator (web)

**Open it: https://alchemy-color.github.io/analog-medium-creator/**

A light, browser-only viewer and curve editor for the film, paper and instant media that **Paulo Cunha Martins -
Alchemy Color** extracted from manufacturer datasheets for the [spektrafilm](https://github.com/andreavolpato/spektrafilm)
simulation by Andrea Volpato. No server, no build step, no dependencies.

By **Paulo Cunha Martins · [Alchemy Color](https://alchemycolor.com)**. Also by Alchemy Color:
[Athanor](https://github.com/alchemy-color/athanor), spectral upsampling tables for spektrafilm. Citing this work:
`CITATION.cff`.

**A tracing project.** Every curve is a trace of a chart printed in a manufacturer's datasheet (read path by path
from vector PDFs, or traced on scans) and checked on the sheet. Nothing is measured or tuned to taste and nothing new
about the films is claimed: the datasheets are the authority. Charts a sheet does not print are filled from similar
films or the profile's template and marked as such.

![Analog Medium Creator: Fujichrome Velvia 50](docs/screenshot.png)

- **Browse** our datasheet extractions: one entry per film, its variants (development, push / pull, grade…) in the
  **Variant** menu. Filter by type (Colour negative, Slide, B&W, **Print**, **Specialized**, paper, instant…), brand
  and search; sort by name, brand, date added, ISO or year; ↑ / ↓ (or k / j) step through the list.
- Every medium on one screen: six charts (characteristic, spectral sensitivity, dye density, MTF, granularity…) fitted
  to the window, **common axes** (the same scale for every film, so films compare at a glance) or the sheet's own
  axes, a mouse-over readout of every curve, an optional **in / out interval** with stats per curve, and a side panel
  with Properties, Documents, Provenance and a Help cell that explains whatever is under the cursor.
- Provenance on every chart: **Datasheet** (read off the film's own sheet, solid curves) or, dashed, **Borrowed**
  (from similar films, inferred), **Template**, **Modelled** or **Profile**. Inferred figures are labelled inferred.
- **Compare** up to six films side by side, overlaid or as a **Morph** (the curves move from film to film and back; drag the chips to reorder),
  always on common axes, with a table of figures measured on the traced curves (D-min, D-max, mid gradient, exposure
  range, sensitivity and dye peaks). **Copy link** shares the comparison.
- **Blend** up to six films of the same kind into a new medium: an All bar that moves every characteristic and one
  bar per characteristic of its own (shares always add up to 100 %; a characteristic pushed to the end by All gets its
  own ratio back when All returns), the mix drawn live over the faint source films, shareable by link. **Save as
  medium** keeps it in your browser ("My blends", labelled Blend, never Datasheet); **Open project…** reloads a
  `.blend.json` project file (downloading one is off for now, like every export). From Compare › Morph, **Blend here →** opens the mix at the dot.
- **Edit** tab: any chart of any medium in a large Bézier editor (add, move, delete points and handles; ⌘Z / ⌘S); edits stay temporary until you save, and My edits lists
  them, edited curves are outlined in orange, and everything stays in your browser.
- **Export** is switched off for the time being: the buttons are greyed out. Your edits and blends stay saved in your browser.

Every chart is drawn on our own axes over the printed ranges of the sheet it was read from. **No datasheets and no
crops of them are included**: each medium cites its documents and links to public copies where known (`SOURCES.md`).

## Run locally

```bash
python3 -m http.server 8765
```

then open http://localhost:8765.

## Licence and attribution

- **Data** (`data/`): [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) — see `LICENSE-DATA.md`.
  Copyright (c) 2026 Paulo Cunha Martins - Alchemy Color: datasheet extraction, curve data and profile build. Contains
  structure and template data from spektrafilm, Copyright (c) 2026 Andrea Volpato. Licensed under CC BY-SA 4.0. Source
  datasheets (c) their manufacturers, cited for provenance only. Changes to spektrafilm data: `CHANGELOG.txt`;
  spektrafilm's licence: `SPEKTRAFILM_LICENSE.txt`.
- **Code** (`js/`, `css/`, `index.html`): GPL-3.0-or-later (`LICENSE`).
- Datasheets are (c) their makers; documents found via filmcolors.org: Flueckiger, *Timeline of Historical Film
  Colors*, CC BY-NC-ND 4.0. Credits: `CREDITS.md`. Brand and product names belong to their owners; no affiliation or
  endorsement is implied.

## Disclaimer

For research and reference only; traced data may contain errors (the datasheets are the authority); independent
project, not affiliated with or endorsed by any manufacturer; brand names are trademarks of their owners. Full text:
`DISCLAIMER.md`.
