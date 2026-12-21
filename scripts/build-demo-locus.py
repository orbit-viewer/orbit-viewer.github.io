"""Builds the K562 locus demo: one 5 Mb window of chr12 (hs1 / CHM13v2), real coordinates.

PRO-seq (GSE89230) and HSF1 ChIP-seq (GSE43579) are already hs1. ATAC-seq (GSE154744, hg19) and mRNA-seq (ENCODE, hg38)
are lifted to hs1 with UCSC chains. Genes come from the NCBI RefSeq hs1 GTF, cut to the window.

  python scripts/build-demo-locus.py --src DIR --gtf hs1.gtf --chains DIR --out demo/locus
DIR holds: proseq/{no_heat_shock_0,heat_shock_30}_merged.3p.{pos,neg}.cpm.bw, hsf1/K562_chm13v2_{NHS,HS30}_HSF1.bigWig,
atac/GSE154744_Normalized_ATACseq_K562_HSS_uC0_BRs.bigWig, mrna/ENCFF132DVY.bigWig (+) and ENCFF936DWS.bigWig (-).
Needs pyBigWig and pyliftover.
"""
import argparse, os, re
import pyBigWig
from pyliftover import LiftOver

ap = argparse.ArgumentParser()
ap.add_argument('--src', required=True); ap.add_argument('--gtf', required=True); ap.add_argument('--chains', required=True)
ap.add_argument('--out', required=True); ap.add_argument('--chrom', default='chr12')
ap.add_argument('--start', type=int, default=54_000_000); ap.add_argument('--end', type=int, default=59_000_000)
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)
S, E, C = a.start, a.end, a.chrom
size = int(pyBigWig.open(f'{a.src}/hsf1/K562_chm13v2_NHS_HSF1.bigWig').chroms(C))
chain = lambda n: LiftOver(f'{a.chains}/{n}.over.chain.gz')
sig = lambda v: float(f'{v:.4g}')

def write(rows, name):
    rows = [r for r in rows if r[1] > r[0]]
    bw = pyBigWig.open(f'{a.out}/{name}', 'w'); bw.addHeader([(C, size)])
    bw.addEntries([C] * len(rows), [r[0] for r in rows], ends=[r[1] for r in rows], values=[sig(r[2]) for r in rows]); bw.close()
    print(name, len(rows), 'intervals,', os.path.getsize(f'{a.out}/{name}') // 1024, 'kB')

def crop(path, name, sign=1):
    rows = [(x, y, sign * v) for x, y, v in pyBigWig.open(path).intervals(C, S, E) or []]
    write(rows, name)

def lift(path, name, to_src, from_src, sign=1):
    """Window and intervals move hs1 -> source with `to_src`, intervals source -> hs1 with `from_src`."""
    w = [to_src.convert_coordinate(C, p)[0][1] for p in (S, E - 1)]
    rows, last = [], 0
    for x, y, v in pyBigWig.open(path).intervals(C, min(w) - 1500, max(w) + 1500) or []:
        p, q = from_src.convert_coordinate(C, x), from_src.convert_coordinate(C, y - 1)
        if not p or not q or p[0][0] != C or p[0][2] != '+' or q[0][0] != C: continue
        x2, y2 = p[0][1], q[0][1] + 1
        if x2 < max(S, last) or y2 > E or y2 <= x2: continue
        rows.append((x2, y2, sign * v)); last = y2
    write(rows, name)

for tag, sample, hsf in (('untreated', 'no_heat_shock_0', 'NHS'), ('heatshock', 'heat_shock_30', 'HS30')):
    for side in ('pos', 'neg'):
        crop(f'{a.src}/proseq/{sample}_merged.3p.{side}.cpm.bw', f'K562_PRO-seq_{tag}.{"plus" if side == "pos" else "minus"}.bw')
    crop(f'{a.src}/hsf1/K562_chm13v2_{hsf}_HSF1.bigWig', f'K562_HSF1_{tag}.bw')
h38, h19, to38, to19 = chain('hs1ToHg38'), chain('hs1ToHg19'), chain('hg38ToHs1'), chain('hg19ToHs1')
lift(f'{a.src}/atac/GSE154744_Normalized_ATACseq_K562_HSS_uC0_BRs.bigWig', 'K562_ATAC-seq.bw', h19, to19)
lift(f'{a.src}/mrna/ENCFF132DVY.bigWig', 'K562_mRNA-seq.plus.bw', h38, to38)
lift(f'{a.src}/mrna/ENCFF936DWS.bigWig', 'K562_mRNA-seq.minus.bw', h38, to38, sign=-1)

n = 0
with open(f'{a.out}/RefSeq_genes_chr12.gtf', 'w') as out:
    for line in open(a.gtf):
        f = line.split('\t', 8)
        if f[0] == C and int(f[4]) > S and int(f[3]) <= E and f[2] in ('transcript', 'exon'):
            keep = ' '.join(m.group(0) + ';' for m in re.finditer(r'(?:gene_id|transcript_id|gene_name) "[^"]*"', f[8]))
            out.write('\t'.join(f[:8]) + '\t' + keep + '\n'); n += 1
print('genes.gtf', n, 'lines')
