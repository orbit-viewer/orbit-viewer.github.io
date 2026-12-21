<h1><img src="logo.svg" alt="OrbiT" height="56" /></h1>

[![DOI](https://img.shields.io/badge/DOI-10.5281%2Fzenodo.25092476-blue.svg)](https://doi.org/10.5281/zenodo.25092476)
[![Tests](https://github.com/orbit-viewer/orbit-viewer.github.io/actions/workflows/test.yml/badge.svg)](https://github.com/orbit-viewer/orbit-viewer.github.io/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

OrbiT is a free genome viewer and analysis tool for strand-specific signal such as PRO-seq, with circular and linear views of the same data, from mitochondrial genomes to human chromosomes. It runs in your browser: nothing to install, no account, and your files are never uploaded.

### [Open OrbiT](https://orbit-viewer.github.io/) · [Try it with demo data](https://orbit-viewer.github.io/?demo) (or the [circular mitochondrial genome](https://orbit-viewer.github.io/?demo=chrM)) · [User guide](docs/guide.md)

![OrbiT showing the demo data at CDK4 on human chromosome 12: HSF1 ChIP-seq, ATAC-seq, PRO-seq and mRNA-seq in K562 cells, untreated and after heat shock, with gene annotations](docs/img/orbit.png)

## Features

- **Circular and linear views** of the same tracks, one click apart
- **Strand-aware signal**: plus and minus files pair automatically and draw as one mirrored track
- **Compare samples** on a shared Y axis, overlaid, or as a log2 ratio track
- **Metagene plots** around gene starts or ends, with CSV export
- **Signal per gene**: signal summed over genes, exons or a window at the gene start, as a CSV table
- **Motif finder** with IUPAC codes, shown on their own track or on the signal
- **Gene annotations** from your files, UCSC, Ensembl or NCBI
- **Figures for papers**: SVG, PNG or HTML, one at a time or a whole gene list at once
- **Works offline** and installs as an app on Mac, Windows, iPhone and iPad

| Circular view | log2 ratio track | Metagene plot |
| :---: | :---: | :---: |
| <img src="docs/img/circular.png" width="270" alt="Circular view of the human mitochondrial genome (demo=chrM)" /> | <img src="docs/img/ratio.png" width="270" alt="Heat shock versus control as a log2 ratio track (demo=chrM)" /> | <img src="docs/img/metagene.png" width="270" alt="Sense and antisense signal averaged around transcription start sites" /> |

## Quick start

1. Open **[orbit-viewer.github.io](https://orbit-viewer.github.io/)**.
2. Drop your files on the page, or click **Load demo data** (5 Mb of K562 chr12; a circular mitochondrial demo is linked underneath).
3. Scroll to zoom, drag to move, and type a gene or `chr:start-end` in the search box.
4. Save your figure from the **Export** menu.

## Use it as an app

OrbiT can have its own icon and window, and opens without internet. Fetching genes or sequence still needs a connection.

| You use | Do this once |
| --- | --- |
| Safari on Mac | Open [OrbiT](https://orbit-viewer.github.io/), then **File → Add to Dock** |
| Chrome or Edge (Mac, Windows, Linux) | Open [OrbiT](https://orbit-viewer.github.io/), then click the install icon at the right of the address bar |
| iPhone or iPad | Open [OrbiT](https://orbit-viewer.github.io/), then **Share → Add to Home Screen** |

Updates arrive by themselves the next time you open it online.

## Supported files

| Data | Formats |
| --- | --- |
| Signal | bigWig (`.bw`, `.bigwig`), bedGraph (`.bedGraph`, `.bdg`, `.bg`, also `.gz`) |
| Annotation | BED, GTF, GFF3, GenBank |
| Sequence, for motif search | FASTA (also `.gz`), GenBank, or a UCSC assembly name |

Name strand files `sample.plus.bw` and `sample.minus.bw` and they pair automatically ([other naming schemes](docs/guide.md#load-data)). OrbiT does not normalise, so scale samples before comparing them.

## How to cite

A paper is in preparation. Until it is out, please cite the Zenodo archive:

> Aktay-Kiselman, S. OrbiT. Zenodo. https://doi.org/10.5281/zenodo.25092476

## Run it yourself

```sh
git clone https://github.com/orbit-viewer/orbit-viewer.github.io.git OrbiT
cd OrbiT
python3 scripts/serve.py
```

There is no build step. See the guide for [troubleshooting](docs/guide.md#run-locally), [known limits](docs/guide.md#known-limits) and [development](docs/guide.md#development).

## Contact and license

Bugs and ideas: [open an issue](https://github.com/orbit-viewer/orbit-viewer.github.io/issues) or email <orbitgenomeviewer@gmail.com>. Contributions are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).

Released under the [MIT License](LICENSE).
