# OrbiT user guide

The full manual. For a short introduction, see the [README](../README.md).

## Run locally

**You need**
- A modern browser (Chrome, Edge, Firefox or Safari).
- Python 3 (any recent version), only to serve the files locally. Check with `python3 --version`. On Windows the command is `python --version`; install from [python.org](https://www.python.org/downloads/) if it is missing.
- Git, only if you want to clone. Check with `git --version`. Otherwise use the ZIP download below.

**1. Get the code** (pick one)

With git:
```
git clone https://github.com/orbit-viewer/orbit-viewer.github.io.git OrbiT
cd OrbiT
```

Without git: on the [repo page](https://github.com/orbit-viewer/orbit-viewer.github.io) click **Code → Download ZIP**, unzip it, and open a terminal in the unzipped `orbit-viewer.github.io-main` folder.

**2. Start the server**
```
python3 scripts/serve.py        # Windows: python scripts/serve.py
```
This opens OrbiT in your default browser (<http://localhost:8765>). If it does not, open that address yourself. The terminal keeps running while the server is up; leave it open. `npm start` does the same. On macOS you can instead double-click `start_OrbiT.command` (first time: right-click, Open).

**3. Stop** with `Ctrl+C` in the terminal.

**Update later:** `git pull` in the `OrbiT` folder (or download the ZIP again), then restart the server.

`index.html` does not work if you double-click it (`file://`), because browsers block ES modules there. Always go through `http://localhost:8765`.

**Troubleshooting**
- *Port 8765 already in use* (`Address already in use`): an old server is still running. On macOS/Linux run `lsof -ti tcp:8765 | xargs kill`, or start on another port with `python3 scripts/serve.py 8800` and open `http://localhost:8800`.
- *Blank page or stale UI:* hard-reload (`Cmd+Shift+R` or `Ctrl+Shift+R`).
- *`python3: command not found`:* try `python` or `py`, or install Python.

## Load data

To try it first, click **Load demo data** on the start screen, or open <https://orbit-viewer.github.io/?demo>. It shows 5 Mb of human chr12 in K562 (PRO-seq, HSF1 ChIP-seq, ATAC-seq and mRNA-seq, before and after heat shock); <https://orbit-viewer.github.io/?demo=chrM> shows mitochondrial PRO-seq on a circular genome ([details](../demo/README.md)). Both demos are also under **Session → Demo**.

Drop files on the page, or click **Open files…**. You can mix types.

- **bigWig** (`.bw`, `.bigwig`). Name a strand pair `x.plus.bw` + `x.minus.bw` (also `pl/mn`, `pls/mns`, `pos/neg`, `positive/negative`, `fwd/rev`, `forward/reverse`, `forw/rev`, `fw/rv`, `watson/crick`, optionally with `strand` as in `plusStrand`; set off by `.`, `_` or `-`, any case; the rest of the two names must match) and they merge into one mirrored track: plus above the baseline, minus below, two colours. Opening the second strand file later pairs it with the first automatically. If two names do not auto-merge, use **merge as + with…** on the track that should be plus and pick the minus track. A merged track (manual or automatic) has **Swap +/−** and **Split** buttons. Saved sessions do not remember manual merges. A single signed bigWig (minus stored as negative values) also works, as one colour.
- **bedGraph** (`.bedGraph`, `.bdg`, `.bg`, also `.gz`). Same strand-pair naming as bigWig (a bedGraph can pair with a bigWig). Read whole into memory, so it suits small genomes; use bigWig for large ones. Negative values draw below the baseline.
- **Annotation** (`.bed`, `.gtf`, `.gff`, `.gff3`, `.gb`/`.gbk`/`.gbff`). GenBank joins that cross the origin stay one feature. Overlaps get separate lanes, arrows show strand, names appear when they fit. Genes from GTF and GFF3 files show their exons joined by a thin intron line once they are wide enough; the track card chooses between all transcripts merged (default), the main transcript, every transcript (windows up to 2 Mb) or no exons.

Chromosome names `chrM`, `MT` and `M` count as the same. If a signal file has several chromosomes, a selector appears in the header.

BAM, CRAM and wig are not read; convert to bigWig or bedGraph first (for example with `bamCoverage`). OrbiT does no normalisation, so scale samples (CPM, spike-ins) before loading if you compare them.

Small test files (`chrM.plus.bw`, `chrM.minus.bw`, `sample.bed`) are in [`test/fixtures/`](../test/fixtures).

## Motif finder

**Tools → Motif finder…** adds one track per motif, with forward-strand hits above the line and reverse-strand hits below (outside and inside in the circular view). Pick a common motif or type your own; IUPAC ambiguity letters work. The chromosome on screen is searched, and searched again when you switch.

The DNA comes from the assembly you loaded with **Fetch annotation…** (downloaded from UCSC), from a GenBank record, or from a FASTA file (`.fa`, `.fasta`, `.fna`, also `.gz`). You can also choose an assembly in the popup. FASTA files are read into memory, so use an assembly name for large genomes.

## Compare two samples

**Tools → Compare two samples…** adds a track with log2(treatment / control) for the plus strand, the minus strand or both added up. Both samples are read on the same bins, with one read per bin as pseudocount. They must already be on the same scale.

## Metagene plot

**Tools → Metagene plot…** averages signal around the gene starts (TSS) or ends (TES) of an annotation track, oriented 5′→3′. Choose the chromosomes (this one, all, or type which, for example `chr1, 12, X`) and tick the tracks to include; the visible ones start ticked. Stranded samples show sense signal above the axis and antisense below. Each distinct TSS or TES counts once, and genes whose window runs off the chromosome are left out. Save the plot as SVG or PNG, or the values as CSV.

## Signal per gene

**Tools → Signal per gene…** adds up each ticked track over every gene and saves a CSV, one row per gene: the whole gene, the exons of its main transcript (GTF or GFF3 annotation), or a window around the gene start (for example −50 to +250 bp for promoter-proximal pausing). Stranded samples give sense and antisense columns, and a sense signal per kb. The sums are exact and in the file's own units, so use files that are already scaled (for example CPM) when comparing samples. Chromosomes and the shortest gene to include are set as in the metagene plot. Genes without a strand are left out.

## Find your way around

Type a gene name in the search box, or coordinates such as `chr6:31,827,000-31,831,000` (1-based; without a chromosome the one on screen is used).


- **Circular view**. **View → Gene rings** sets how wide gene and motif rings are (normal, slim, or fill to use all the room). A legend at the top right gives each ring's colour and name, outermost first. bp 1 is marked, at 12 o'clock in the full view, and bp increases clockwise (hint in the centre). A live readout shows the position under the cursor, with the gene name when over one. When zoomed, a minimap at top left shows the current window as a highlighted arc; click it to jump.
- **Linear view** (default). Switch with the circle/line button left of **View**, with `v`, or from the **View** menu. Ruler on top, tracks stacked below, strand pairs mirrored about a centre line. Panning and zooming stop at both sequence ends; to look across the join of a circular genome, use the circular view. Position is kept when you switch views (a window that crosses the join moves to fit inside the ends).

| Action | Effect |
| --- | --- |
| Scroll | zoom at cursor. If the tracks don't all fit, scroll over the track names (or use the scrollbar) to see the rest |
| Drag | rotate (circular) or pan (linear) |
| Shift + drag | highlight a region and zoom to it (`Esc` cancels) |
| Double-click (Shift) | zoom in (out) |
| Click a feature | zoom to it |
| Hover | position, feature, or signal value |
| `v` | switch circular / linear |
| `R` | reset view |
| `+` / `-` | zoom in / out 25% |
| `←` / `→` | pan 12% (`Shift`: 50%) |
| `?` | shortcuts and About (citation info) |

## Signal controls

The bar at the top of the side panel applies to all signal tracks:

| Control | Key | What it does |
| --- | --- | --- |
| smooth | `s` / `S` | bars: Gaussian smoothing level, in screen points so it looks the same at any zoom. Area: window in bp. Off by default. |
| sharpen | `k` / `K` | area style only: adds fine detail back on top of the smoothing |
| same Y axis | `p` | one Y range for all signal tracks, in both styles |
| style | `t` | bars (default) or curve |
| lock | `y` / `Y` | freeze Y while you move around |
| Y scale | `l` | linear, square root or log (three decades). Axis labels stay in the original units. |
| Y− / Y+ | `↓` `↑` or `[` `]` | shrink / grow the Y range |
| bins | `b` / `B` | fewer / more bins. Default is automatic: one bin per screen point in linear bars, otherwise about one per 2 screen pixels (area style: one per nucleotide at 4 kb or less). |

Signal is drawn as one flat bar per bin, with no interpolation between bins. Strand pairs use a symmetric Y range by default.

**Same colours** (side panel) gives every signal track one plus and one minus colour; untick it to get each track's own colours back.

Each track card has visibility, colour, order (drag the `⠿` handle or use ↑/↓) and thickness. Per-track Y min/max, bin count and smoothing are under **Advanced**.

## Export and sessions

- **Dark mode / Light mode** (under **View**) follows the system setting until clicked, then remembers your choice. Exports use the current mode.
- **Font** and **Text size** (under **View**) set the text in the figure. **Other…** takes any font installed on your computer. SVG and HTML exports store only the font name; PNG keeps the look everywhere.
- **SVG**, **PNG** (3x), or **HTML**: a single self-contained file with the current view inlined, easy to share.
- **Export → Several regions…** takes a list of genes or coordinates and saves one PNG or SVG per line, with the current tracks and settings, in a zip.
- **Save session / Load session** (under **Session**) stores the view, track settings, motifs and fetched annotation names as JSON, not the data. Loading it fetches the annotation and adds the motifs, then lists the files to open. Select them all at once; they are matched by file name.

## Known limits

- Plus/minus is taken from the filename. Stranded RNA-seq (dUTP) puts reads on the opposite strand to the gene, so name files by transcript strand.
- Checked in desktop Chromium only. Other browsers should work but are untested.
- The auto Y range follows the tallest bin, so one spike can flatten the rest. Use Y−/Y+, a fixed range, or the √ / log scale.

## Development

The app has no build step. Node.js is needed only for the tests and for rebuilding the bundled bigWig reader:

```
npm ci
npm test          # unit tests
npm run vendor    # rebuilds vendor/bbi.bundle.js and its license notices
```

## Feedback

To request a feature, use the **Request a feature** header button or email <orbitgenomeviewer@gmail.com>. The form sends only what you type, through a Google Apps Script (`scripts/feature-request.gs`), deployed at the `FEEDBACK_URL` in `src/feedback.js`.

When something looks wrong, a screenshot plus the file type and approximate window (for example `chrM 7,900–8,100`) helps most.
