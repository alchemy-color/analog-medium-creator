<h1 align="center">Analog Medium Creator</h1>

<p align="center">
  <b>573 film, paper and instant media, extracted chart by chart from the manufacturers' datasheets.</b><br>
  Browse, compare, blend and edit them in your browser. Built as data for
  <a href="https://github.com/andreavolpato/spektrafilm">spektrafilm</a> by Andrea Volpato.
</p>

<p align="center">
  <a href="https://alchemy-color.github.io/analog-medium-creator/"><img alt="Open the app" src="https://img.shields.io/badge/Open%20the%20app-%E2%86%92-0a84ff?style=for-the-badge"></a>
  &nbsp;
  <img alt="Data CC BY-SA 4.0" src="https://img.shields.io/badge/data-CC%20BY--SA%204.0-34c759?style=for-the-badge">
  <img alt="Code GPL-3.0" src="https://img.shields.io/badge/code-GPL--3.0-8e8e93?style=for-the-badge">
</p>

<p align="center">
  <a href="https://alchemy-color.github.io/analog-medium-creator/"><img src="docs/img/browse.jpg" alt="Browse: Kodak Portra 400, six charts on common axes" width="100%"></a>
</p>

<p align="center"><sub>By <b>Paulo Cunha Martins · <a href="https://alchemycolor.com">Alchemy Color</a></b> · No accounts, no analytics, no cookies · Runs entirely in your browser</sub></p>

---

## What it is

Every curve here is a **trace of a chart printed in a manufacturer's datasheet**: read path by path from vector PDFs, or
traced on scans, then checked on the sheet. Nothing is measured or tuned to taste, and nothing new about the films is
claimed: the datasheets are the authority. Kodak, Fujifilm, Agfa, Ilford / Harman, Konica, Polaroid, Foma, Adox, ORWO,
CineStill and more: about 390 films, papers and instant materials, with their variants (development, push / pull,
paper grade…).

Every chart says where it comes from: **solid** curves are traced from the film's own sheet; **dashed** ones are
filled in from similar films (inferred), the profile's template or a model, and are labelled as such.

## Four tabs

**Browse** (above): one entry per film, the same six charts every time (characteristic, spectral sensitivity, dye
density, MTF, granularity, one more) on common axes, a readout of every curve under the cursor, an in / out interval
with stats, and the source documents with links to public copies. Filter by category and brand, search, sort.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/img/compare.jpg" alt="Compare, overlaid"><br>
      <b>Compare</b>: up to six films side by side, overlaid, or as a <b>Morph</b> that moves the curves from film to
      film, always on common axes, with figures measured on the traces (D-min, D-max, mid gradient, range in stops,
      sensitivity and dye peaks). <b>Copy link</b> shares the comparison.
    </td>
    <td width="50%" valign="top">
      <img src="docs/img/blend.jpg" alt="Blend three colour negatives"><br>
      <b>Blend</b>: mix up to six films of the same kind into a new medium, with a weight per characteristic and the
      mix drawn live over the source films. Saved in your browser ("My blends", always labelled Blend, never
      Datasheet) and shareable by link.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/img/editov.jpg" alt="Edit: every chart of a film"><br>
      <b>Edit</b>: every chart of a film, each with an <b>Edit</b> button, and the list of everything you edited.
    </td>
    <td width="50%" valign="top">
      <img src="docs/img/editor.jpg" alt="Bézier curve editor"><br>
      A large Bézier editor: add, move and delete points and handles, undo / redo, the original trace shown underneath.
      Edits stay temporary until you save; saved versions stay in your browser.
    </td>
  </tr>
</table>

Each tab has a short guide the first time you open it; the <kbd>?</kbd> in the Help cell replays it, and
<kbd>←</kbd> <kbd>→</kbd> step through it.

## On your phone too

<p align="center">
  <img src="docs/img/phone_browse.jpg" alt="Phone: Browse" width="30%">&nbsp;
  <img src="docs/img/phone_drawer.jpg" alt="Phone: the film list drawer" width="30%">&nbsp;
  <img src="docs/img/phone_compare.jpg" alt="Phone: Compare" width="30%">
</p>

> [!NOTE]
> **Export is coming soon.** First, the traces get a round of checks by the community: if a curve looks off against
> its datasheet, please [report a bad trace](../../issues/new?template=1-bad-trace.yml). Until then you can browse,
> compare, blend and edit freely, and everything you make stays saved in your browser. To hear when export opens,
> **Watch** this repo (Watch › Custom › Releases).

## Run it locally

No server, no build step, no dependencies:

```bash
python3 -m http.server 8765
```

then open http://localhost:8765.

## Licence and attribution

- **Data** (`data/`): [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), see `LICENSE-DATA.md`.
  Copyright (c) 2026 Paulo Cunha Martins - Alchemy Color: the traces, gap fills and profile builds, built on the
  profile structure and template data of spektrafilm, Copyright (c) 2026 Andrea Volpato, licensed under CC BY-SA 4.0. The
  values themselves are the manufacturers' published data. Changes
  to spektrafilm data: `CHANGELOG.txt`; spektrafilm's licence: `SPEKTRAFILM_LICENSE.txt`.
- **Code** (`js/`, `css/`, `index.html`): GPL-3.0-or-later (`LICENSE`).
- **Sources**: the datasheets are (c) their makers and are **not included**, not even crops of their charts; each
  medium cites its documents and links to public copies where known (`SOURCES.md`). Some documents were found via the *Timeline of Historical Film Colors* (Flueckiger, filmcolors.org); none of its content is reproduced, only values read from the makers' charts. Full credits: `CREDITS.md`.
- Citing this work: `CITATION.cff`. Also by Alchemy Color: [Athanor](https://github.com/alchemy-color/athanor),
  spectral upsampling tables for spektrafilm.

## Disclaimer

For research and reference only. The curves are traces of printed charts (read by script, checked by script and on the sheet; media verified by hand are marked), not measurements, and can contain errors: the datasheets remain the authority. The datasheets publish measured characteristics of each film. This project records those characteristics as values, from its own traces, on its own axes. None of the sheets' text, layout or graphics is reproduced, and the traces are no substitute for the sheets: check the original before relying on a value. Independent project, not affiliated with or endorsed by any
manufacturer; brand names are trademarks of their owners. Full text: `DISCLAIMER.md`.

---

<p align="center">
  If this is useful to you, you can support the work:<br><br>
  <a href="https://buymeacoffee.com/alchemycolor"><img alt="Buy me a coffee" src="https://img.shields.io/badge/Buy%20me%20a%20coffee-ffdd00?style=for-the-badge&logo=buymeacoffee&logoColor=000000"></a>
</p>
