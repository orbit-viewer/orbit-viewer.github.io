# Demo data

Mitochondrial genome (hs1 `chrM`) from K562 PRO-seq, control and 30 min heat shock (42 °C), two replicates merged.

- **Signal:** GEO [GSE89230](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE89230) (SRR4454567–SRR4454570), Vihervaara et al. 2017. Reprocessed with TrackTx on hs1: 3′ ends, multi-mapping reads included, counts per million.
- **Sequence:** hs1 `chrM` from UCSC.
- **Genes:** NCBI `NC_012920.1`, converted to hs1 coordinates.

Rebuild with `node scripts/build-demo.js <TrackTx results folder>`.
