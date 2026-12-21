// Exons of GTF / GFF3 genes: collecting them while parsing, and choosing what to draw. No DOM.

const GENE_ID = /gene_id "([^"]*)"/
const TX_ID = /transcript_id "([^"]*)"/
const GFF_ID = /(?:^|;)ID=([^;]+)/
const GFF_PARENT = /(?:^|;)Parent=([^;]+)/

// Feed every line to `add`, tag each gene feature with `id(line)`, then `attach` them.
export function exonCollector() {
  const transcripts = new Map() // `${chrom}\t${transcript}` -> { gene, canonical, ex: [start, end, …] }
  const parents = new Map() // GFF3: transcript -> gene
  const get = (key) => {
    let t = transcripts.get(key)
    if (!t) transcripts.set(key, (t = { gene: null, canonical: false, ex: [] }))
    return t
  }
  return {
    add(line) {
      const fields = line.split('\t')
      const [chrom, , type, start, end] = fields
      const attrs = fields[8] ?? ''
      const gtfTx = TX_ID.exec(attrs)?.[1]
      if (type !== 'exon') {
        const id = GFF_ID.exec(attrs)?.[1]
        const parent = GFF_PARENT.exec(attrs)?.[1]
        if (id && parent) parents.set(`${chrom}\t${id}`, parent)
        return
      }
      for (const tx of gtfTx ? [gtfTx] : (GFF_PARENT.exec(attrs)?.[1].split(',') ?? [])) {
        const t = get(`${chrom}\t${tx}`)
        t.gene = GENE_ID.exec(attrs)?.[1] ?? null
        if (attrs.includes('Ensembl_canonical')) t.canonical = true
        t.ex.push(Number(start) - 1, Number(end))
      }
    },
    id: (line) => {
      const attrs = line.split('\t')[8] ?? ''
      return GENE_ID.exec(attrs)?.[1] ?? GFF_ID.exec(attrs)?.[1]
    },
    // Moves the transcripts onto the features carrying their gene's `key`, and drops the keys.
    attach(features) {
      const byGene = new Map()
      for (const [key, t] of transcripts) {
        const [chrom, tx] = key.split('\t')
        const gene = `${chrom}\t${t.gene ?? parents.get(key) ?? tx}`
        if (!byGene.has(gene)) byGene.set(gene, [])
        byGene.get(gene).push({ canonical: t.canonical, id: tx, ex: t.ex })
      }
      for (const f of features) {
        const list = byGene.get(f.key)
        if (list) f.transcripts = list
        delete f.key
      }
      return features
    },
  }
}

// Overlapping or touching [start, end] pairs joined, in order.
function merge(flat) {
  const pairs = []
  for (let i = 0; i < flat.length; i += 2) pairs.push([flat[i], flat[i + 1]])
  pairs.sort((a, b) => a[0] - b[0])
  const out = [pairs[0]]
  for (const [s, e] of pairs.slice(1)) {
    const last = out[out.length - 1]
    if (s <= last[1]) last[1] = Math.max(last[1], e)
    else out.push([s, e])
  }
  return out
}

const length = (t) => merge(t.ex).reduce((n, [s, e]) => n + e - s, 0)
// The transcript Ensembl marks as canonical. Files without the mark: the longest one, but a curated RefSeq
// transcript (NM_, NR_) wins over a predicted one (XM_, XR_), whose start can sit kb upstream of the real one.
const curated = (t) => /^N[MR]_/.test(t.id ?? '')
const mainOf = (list) => {
  const pool = list.some(curated) ? list.filter(curated) : list
  return pool.find((t) => t.canonical) ?? pool.reduce((a, b) => (length(b) > length(a) ? b : a))
}

const shaped = (f, t) => {
  const exons = merge(t.ex)
  return { ...f, start: exons[0][0], end: exons[exons.length - 1][1], exons }
}

// mode: 'merged' (any transcript's exon), 'main', 'all' (one feature per transcript), 'off'.
export function withExons(features, mode) {
  if (mode === 'off') return features
  return features.flatMap((f) => {
    if (!f.transcripts) return [f]
    if (mode === 'all') return f.transcripts.map((t) => shaped(f, t))
    if (mode === 'main') return [shaped(f, mainOf(f.transcripts))]
    return [{ ...f, exons: merge(f.transcripts.flatMap((t) => t.ex)) }]
  })
}
