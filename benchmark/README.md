# Benchmarks and figure scripts

Scripts and raw timings behind the speed numbers and the circular-map figure in the OrbiT paper. Run on an Apple M5 Pro (64 GB), macOS, headless Chromium 159, Firefox 159 and WebKit 27.2 through Playwright.

| File | What it does |
| --- | --- |
| `benchmark.mjs` | Load, zoom, pan, view switch and chromosome switch times for OrbiT in the three browsers. Output: `results.json` (median of 3). |
| `versus_jbrowse.mjs` | OrbiT against JBrowse 2 (4.3.0 and 5.0 beta 25) and, with `ONLY=igv`, igv.js 3.8.10, on the same files. Output: `versus_jbrowse.json`, `versus_igv.json` (median of 5). |
| `serve_range.mjs` | Static server with HTTP Range support, which genome viewers need (Python's `http.server` has none). `node serve_range.mjs <folder> <port>` |
| `make_figures.mjs` | Circular maps of viruses and plasmids from GenBank records, with motif rings; exports PNG and SVG. |
| `make_panel.py` | Puts the six maps into one preview figure (needs Pillow). |

## Run

1. Serve the app: `node benchmark/serve_range.mjs . 8878`
2. Install Playwright and its browsers (`npm i -D playwright`, `npx playwright install`), or point `PLAYWRIGHT` at an existing copy.
3. `APP_URL=http://127.0.0.1:8878/ node benchmark/benchmark.mjs <TrackTx GSE89230 results folder> <folder with subset files>`

## Data

- **bigWig:** K562 PRO-seq, GEO GSE89230, processed with TrackTx on hs1 (CPM, 3' ends).
- **Subset files:** the first N MB of a real bedGraph and a real GTF file, cut at a line end, for example `head -c 100000000 big.bedGraph | sed '$d' > s100MB.bedGraph`. Sizes: 10, 50, 100, 250, 500 and 900 MB (bedGraph); 50, 250, 500 and 790 MB (GTF).
- **GenBank records (figures):** NCBI nuccore NC_001526.4 (HPV16), NC_003977.2 (HBV), NC_001669.1 (SV40), NC_007605.1 (EBV), J01749.1 (pBR322), NC_002483.1 (F plasmid), saved as `<name>.gb`.

Times are the time from the action until the screen stops changing (screenshot comparison, resolution about 35 ms). Zoom is one step of each tool (25% in OrbiT, 2x in the others) and may include animation. igv.js zoom and pan are left out of the paper because repeated runs disagreed by up to 24-fold. Timings depend on the machine, so rerun before comparing.
