// src/demo.js — the demo data: files fetched from demo/ and handed to the app as if the user had opened them.
// The default is a 5 Mb stretch of human chr12 (K562, hs1 coordinates); `chrM` is the circular mitochondrial genome.
export const DEMOS = {
  locus: {
    dir: '',
    start: 'CDK4', // gene the view opens on
    colors: [['HSF1', '#2E8B57'], ['ATAC', '#D9A21B'], ['PROseq', '#d62728', '#1f77b4'], ['mRNAseq', '#d62728', '#1f77b4']], // name contains, plus colour, minus colour
    files: [
      'K562_PROseq_NHS.plus.bw', 'K562_PROseq_NHS.minus.bw', 'K562_PROseq_HS30.plus.bw', 'K562_PROseq_HS30.minus.bw',
      'K562_HSF1_NHS.bw', 'K562_HSF1_HS30.bw', 'K562_ATAC-seq.bw', 'K562_mRNAseq.plus.bw', 'K562_mRNAseq.minus.bw',
      'hs1_chr12_genes.gtf',
    ],
  },
  chrM: {
    dir: 'chrM/',
    start: null,
    files: [
      'hs1_chrM.fa',
      'K562_control.plus.bedGraph', 'K562_control.minus.bedGraph', 'K562_heatshock_30min.plus.bedGraph', 'K562_heatshock_30min.minus.bedGraph',
      'hs1_chrM_genes.bed',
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
