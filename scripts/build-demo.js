// Rebuilds demo/: chrM from public K562 PRO-seq (GSE89230, Vihervaara et al. 2017).
// Usage: node scripts/build-demo.js <folder with the TrackTx results for GSE89230>
import { writeFileSync } from 'node:fs'
import { BigWig } from '@gmod/bbi'
import { LocalFile } from 'generic-filehandle'
import { parseGenBank, rcrsGenesToHs1 } from '../src/parse-annotation.js'

const results = process.argv[2]
if (!results) throw new Error('usage: node scripts/build-demo.js <TrackTx results folder>')

const SAMPLES = { 'K562_PRO-seq_untreated': 'no_heat_shock_0_merged', 'K562_PRO-seq_heatshock': 'heat_shock_30_merged' }
for (const [name, sample] of Object.entries(SAMPLES)) {
  for (const [side, file] of [['plus', 'pos'], ['minus', 'neg']]) {
    const path = `${results}/05_normalized_tracks/${sample}/3p/${sample}.allMap.3p.${file}.cpm.bw`
    const features = await new BigWig({ filehandle: new LocalFile(path) }).getFeatures('chrM', 0, 16569, { scale: 1 })
    if (!features.length) throw new Error(`no chrM signal in ${path}`)
    writeFileSync(`demo/chrM/${name}.${side}.bedGraph`,
      features.map((f) => `chrM\t${f.start}\t${f.end}\t${Number(f.score.toPrecision(5))}\n`).join(''))
  }
}

const get = async (url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  return res
}

const { dna } = await (await get('https://api.genome.ucsc.edu/getData/sequence?genome=hs1;chrom=chrM')).json()
writeFileSync('demo/chrM/chrM.fa', `>chrM\n${dna.toUpperCase().match(/.{1,60}/g).join('\n')}\n`)

const genbank = await (await get('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=nuccore&id=NC_012920.1&rettype=gb&retmode=text')).text()
writeFileSync('demo/chrM/chrM_genes.bed', rcrsGenesToHs1(parseGenBank(genbank))
  .map((g) => `chrM\t${g.start}\t${g.end}\t${g.name}\t0\t${g.strand}\n`).join(''))
