# Credits

**Paulo Cunha Martins - Alchemy Color**: curve tracing from the datasheets, profile builds and this site. The work is
chiefly tracing: the curves are traces of the makers' published charts, which remain the authority.

## Software and data this builds on

- **spektrafilm** by **Andrea Volpato**, <https://github.com/andreavolpato/spektrafilm>: the simulation, the profile
  format and the template data every profile here is built on. Profiles: CC BY-SA 4.0 (`SPEKTRAFILM_LICENSE.txt`);
  code: GPL-3.0.

## Source documents

Manufacturer datasheets — Eastman Kodak / Kodak Alaris, Fujifilm, Agfa / AgfaPhoto / Agfa-Gevaert, Ilford Photo /
Harman Technology, Konica / Konica Minolta, Polaroid, Foma Bohemia, Rollei / Maco, ORWO / FilmoTec, Adox, Lomography,
CineStill and others — are **(c) their makers**. They are cited on every medium and in `SOURCES.md` (one row per
document, with the media built from it). Neither the documents nor crops of their charts are included; our curves are drawn on our own axes.
Where a public copy is known, the citation links to it.

The documents were collected from:

- **125px.com** (415 cited documents); links point to 125px.com.
- **filmcolors.org** — Flueckiger, *Timeline of Historical Film Colors*, <https://filmcolors.org> (69 cited documents). None of the site's own content is reproduced, only values read from the makers' charts.
- **cinematography.net** (41 cited documents).
- **mips.di.unimi.it** — Photofire archive, Università degli Studi di Milano (37 cited documents).
- **The PIXLS.US thread** "Film and paper datasheet digitization" (<https://discuss.pixls.us/t/58032>): the Fujifilm
  motion-picture data sheets shared there as `fuji spectral.zip` (11 cited documents).
- **The Negs repository** (<https://github.com/noahhaasis/negs>, `data/profile-sources`): Fujifilm / Konica datasheets (5 cited documents).
- **Internet Archive** (archive.org, 4 cited documents) and the **US National Archives** (archives.gov, 3 cited documents).
- **Ilford Photo / Harman Technology** B&W technical data sheets (6 cited documents).
- Manufacturer and distributor websites: kodak.com, asset.fujifilm.com, filmotec.de, macodirect.de, freestylephoto.com,
  firstcall-photographic.co.uk, chrysis.net, mwa-nova.com and two shop sites (31 cited documents).
- The author's own collection or an origin not recorded (35 cited documents).

These sites were not contacted and are not involved in this project: they are listed as the public places the
documents were found, and listing them implies no endorsement.

## Data that does not come from the film's own sheet

Marked as such on every chart (dashed, with a label saying where it comes from):

- **Template** dye densities: where a film's sheet prints no dye curves, its profile keeps those of its spektrafilm
  template film (Andrea Volpato's profiles, CC BY-SA 4.0).
- **Borrowed** MTF / granularity curves and **inferred** figures: taken from similar films; `SOURCES.md` lists the
  documents of donor films that are not themselves in this dataset (some donors are spektrafilm's own profiles).
- **Modelled** curves: B&W silver density, and granularity shapes from spektrafilm's grain model.
- **Measured**: CineStill 50D, 400D and 800T come from the author's own chart shoots (scanned film), not from a datasheet;
  their curves are drawn solid and labelled "Measured".

Counts are from the current export (`data/index.json`, `sources`); a document found on several sites is counted for
each.

Brand and product names are trademarks of their owners; no affiliation or endorsement is implied.
