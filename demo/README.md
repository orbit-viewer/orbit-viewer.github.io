# Demo data

**Default (`?demo`): 5 Mb of human chr12 in K562** (hs1 / CHM13v2, `chr12:54,000,000-59,000,000`, real coordinates), before and after 30 min heat shock (42 °C). The window holds about 220 genes, including CDK4, DDIT3 and PTGES3, and opens on CDK4.

| Files | Source |
|---|---|
| `K562_PRO-seq_{untreated,heatshock}.{plus,minus}.bw` | PRO-seq, GEO [GSE89230](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE89230), Vihervaara et al. 2017. Reprocessed with TrackTx on hs1: 3′ ends of primary alignments (TrackTx main tracks, not allMap; duplicates retained), counts per million over all mapped reads, replicates merged. |
| `K562_HSF1_{untreated,heatshock}.bw` | HSF1 ChIP-seq, GEO [GSE43579](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE43579), on hs1. |
| `K562_ATAC-seq.bw` | ATAC-seq, GEO [GSE154744](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE154744), lifted from hg19 to hs1. |
| `K562_mRNA-seq.{plus,minus}.bw` | ENCODE K562 total RNA-seq (ENCFF132DVY, ENCFF936DWS), lifted from hg38 to hs1. |
| `RefSeq_genes_chr12.gtf` | NCBI RefSeq genes from UCSC (`hs1.ncbiRefSeq.gtf.gz`, 2023-05-29), cut to the window. |

`heatshock` is 30 min at 42 °C. The signal files cover the window only; the rest of chr12 is empty. There is no sequence file: use **Fetch annotation** for hs1 to get the sequence for motif searches.

Rebuild with `python scripts/build-demo-locus.py` (see its header for the inputs).

**Circular genome (`?demo=chrM`, in `chrM/`: `K562_PRO-seq_{untreated,heatshock}.{plus,minus}.bedGraph`, `chrM.fa`, `chrM_genes.bed`):** hs1 `chrM` from K562 PRO-seq, control and 30 min heat shock, two replicates merged (GSE89230, SRR4454567–SRR4454570, 3′ ends, multi-mapping reads included (allMap), counts per million). Sequence: hs1 `chrM` from UCSC. Genes: NCBI `NC_012920.1`, converted to hs1 coordinates. Rebuild with `node scripts/build-demo.js <TrackTx results folder>`.
