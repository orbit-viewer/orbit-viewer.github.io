# Changelog

## Unreleased

- The search box takes coordinates: `chr6:31,827,000-31,831,000`.
- Linear, square-root and log Y scale (`l`).
- **Tools → Compare two samples…**: a log2(treatment / control) track.
- **Export → Several regions…**: one figure per gene or region, in a zip.
- **Tools → Metagene plot…**: average signal around gene starts or ends for the tracks you tick, with SVG, PNG and CSV export.
- **Tools → Signal per gene…**: signal summed over each gene, its exons or a window at its start, with CSV export.
- Metagene plot and Signal per gene: choose this chromosome, all, or type which (`chr1, 12, X`).
- Circular legend lists the rings outermost first.
- **Session → Demo** opens either demo at any time.
- Demo data is now 5 Mb of human chr12 (K562 PRO-seq, HSF1 ChIP-seq, ATAC-seq, mRNA-seq, before and after heat shock). The mitochondrial demo is at `?demo=chrM`.
- Installable as an app, and works offline.
- Export asks for a file name; leaving it empty keeps the default.
- Overlaid tracks show a colour key in the linear view and its exports.
- Select several signal tracks to smooth, sharpen or re-bin them together.
- Smoothing can be typed as a number.
- `z` and `x` zoom in and out.
- The "bar plot" checkbox is now a `Bars | Curve` style switch.
- Background grid lines are drawn in the curve style too.
- Motif and other annotation tracks can be drawn on a signal track, as marks along the top or as lines.
- Motif tracks have a width slider, so short hits can be drawn wider.
- Motif hits can be drawn on a signal track in two more ways: hovering on the trace, or as strand triangles on the track's centre line with a height slider.

### Fixed
- Adding a signal file while a chromosome other than the first is shown no longer warns about a different genome length.

## Unreleased

### Changed
- Default strand colours: plus strand red, minus strand blue (as in run-on sequencing papers). Saved sessions keep their own colours.

### Fixed
- Pinch to zoom in iOS Safari.
- Motif hits stay visible on large genomes (minimum drawn width in circular and linear view).

### Added
- Phone layout: full-width plot, track panel behind a **Tracks** button, a compact toolbar, track names above the tracks, and pinch to zoom.

### Project
- Contributing guide, code of conduct and issue templates.

## 1.2.0 (2026-12-11)

### Added
- **View → Gene rings**: normal (default), slim or fill. Gene and motif rings no longer stretch over the whole disk in the circular view, and the signal rings get the room.
- License shown on the start screen.

### Fixed
- Very large bedGraph, annotation and FASTA files now say they are too large, instead of reporting no data.

### Development
- `benchmark/`: speed benchmark and figure scripts with the raw timings.

## 1.1.0 (2026-12-11)

### Added
- Motif finder, with forward and reverse strand hits for IUPAC motifs.
- **Load demo data** button and `?demo` link: K562 mitochondrial PRO-seq, control and heat shock.
- One-click button to switch between linear and circular view.
- Exons for GTF and GFF3 genes, with a per-track choice of transcripts.
- Ring legend in the circular view.
- Same Y axis for all tracks in bar plot mode.
- Figure font and text size settings.
- canFam6 and other UCSC assemblies for annotation.
- Grouped header menus.
- Dark and light mode.
- Shift+drag to zoom to a region.
- Manual merging of strand pairs, and more strand words recognised in file names.
- Same colours for all signal tracks.
- Feature request form.

### Fixed
- Gene search failing with `this.ranges.map is not a function`, and on repeated searches.
- Missing mitochondrial genes on hs1.
- Annotation fetch failing in older Safari.
- Session restore.
- Long track names cut off.
- Track scrolling, reorder arrows and annotation track height.
- Linear view now stops at the sequence ends.

### Development
- Unit tests and the bigWig reader build restored; tests run on GitHub for every push.
- Third-party license notices added.

## 1.0.0 (2026-10-16)

First release.
