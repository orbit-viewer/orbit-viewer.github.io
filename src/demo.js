// src/demo.js — the demo data: files fetched from demo/ and handed to the app as if the user had opened them.
// The default is a 5 Mb stretch of human chr12 (K562, hs1 coordinates); `chrM` is the circular mitochondrial genome.
export const DEMOS = {
  locus: {
    dir: '',
    start: 'CDK4', // gene the view opens on
    colors: [['HSF1', '#2E8B57'], ['ATAC', '#D9A21B'], ['PRO-seq', '#d62728', '#1f77b4'], ['mRNA-seq', '#d62728', '#1f77b4']], // name contains, plus colour, minus colour
    files: [
      'K562_PRO-seq_untreated.plus.bw', 'K562_PRO-seq_untreated.minus.bw', 'K562_PRO-seq_heatshock.plus.bw', 'K562_PRO-seq_heatshock.minus.bw',
      'K562_HSF1_untreated.bw', 'K562_HSF1_heatshock.bw', 'K562_ATAC-seq.bw', 'K562_mRNA-seq.plus.bw', 'K562_mRNA-seq.minus.bw',
      'RefSeq_genes_chr12.gtf',
    ],
  },
  chrM: {
    dir: 'chrM/',
    start: null,
    files: [
      'chrM.fa',
      'K562_PRO-seq_untreated.plus.bedGraph', 'K562_PRO-seq_untreated.minus.bedGraph', 'K562_PRO-seq_heatshock.plus.bedGraph', 'K562_PRO-seq_heatshock.minus.bedGraph',
      'chrM_genes.bed',
    ],
  },
}
export const DEMO_FILES = DEMOS.chrM.files.map((f) => DEMOS.chrM.dir + f) // kept for the offline cache list
export const ALL_DEMO_FILES = Object.values(DEMOS).flatMap((d) => d.files.map((f) => d.dir + f))

export async function fetchDemoFiles(set = 'locus') {
  const { dir, files } = DEMOS[set] ?? DEMOS.locus
  return Promise.all(files.map(async (name) => {
    const res = await fetch(`demo/${dir}${name}`)
    if (!res.ok) throw new Error(`${name}: ${res.status}`)
    return new File([await res.blob()], name)
  }))
}
