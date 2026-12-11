# Changelog

## Unreleased

### Added
- **View → Gene rings**: fill, normal or slim gene and motif rings in the circular view.
- License shown on the start screen.

### Fixed
- Very large bedGraph, annotation and FASTA files now say they are too large, instead of reporting no data.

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
