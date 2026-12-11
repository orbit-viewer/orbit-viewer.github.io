// src/demo.js — the "Load demo data" files, fetched from demo/ and handed to the
// app as if the user had opened them.
export const DEMO_FILES = [
  'hs1_chrM.fa',
  'K562_control.plus.bedGraph',
  'K562_control.minus.bedGraph',
  'K562_heatshock_30min.plus.bedGraph',
  'K562_heatshock_30min.minus.bedGraph',
  'hs1_chrM_genes.bed',
]

export async function fetchDemoFiles() {
  return Promise.all(DEMO_FILES.map(async (name) => {
    const res = await fetch(`demo/${name}`)
    if (!res.ok) throw new Error(`${name}: ${res.status}`)
    return new File([await res.blob()], name)
  }))
}
