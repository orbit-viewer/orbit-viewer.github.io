// src/counts.js — signal summed over genes: whole gene, exons of the main transcript, or a window at the start.
import { withExons } from './exons.js'

// [start, end) pieces of a gene to count, 0-based. `tss` is `up` bp before the start to `down` bp after it.
export function regionsOf(f, mode, { up = 0, down = 0 } = {}) {
  if (mode === 'exons') return withExons([f], 'main')[0].exons ?? [[f.start, f.end]]
  if (mode === 'tss') return f.strand === '+' ? [[f.start - up, f.start + down]] : [[f.end - down, f.end + up]]
  return [[f.start, f.end]]
}

// One row per stranded gene: signal summed over the bases of its regions, as in the file (OrbiT does not
// normalise). Sense is the gene's own strand, as magnitudes. sample is { single } or { plus, minus }.
export async function countRegions(list, mode, opt, sample, bins, onProgress = () => true, resolve = (sizes, c) => (c in sizes ? c : null)) {
  const rows = []
  for (const [done, f] of list.entries()) {
    if (done % 25 === 0 && !(await onProgress(done))) return null
    if (f.strand !== '+' && f.strand !== '-') continue
    const regions = regionsOf(f, mode, opt)
    const sides = sample.single ? [sample.single] : f.strand === '+' ? [sample.plus, sample.minus] : [sample.minus, sample.plus]
    const sums = []
    let ok = true
    for (const file of sides) {
      const chrom = resolve(file.chromSizes, f.chrom)
      let sum = 0
      for (const [s, e] of regions) {
        if (!chrom || s < 0 || e > file.chromSizes[chrom]) { ok = false; break }
        const [bin] = await bins(file.handle, chrom, s, e, 1, file.chromSizes[chrom], true)
        sum += Math.abs(bin.value) * (e - s)
      }
      if (!ok) break
      sums.push(sum)
    }
    if (!ok) continue
    rows.push({ f, bp: regions.reduce((n, [s, e]) => n + e - s, 0), sense: sums[0], antisense: sums[1] ?? null })
  }
  return rows
}

// series: [{ name, rows }], one per sample.
export function toCsv(series) {
  const q = (s) => `"${String(s).replace(/"/g, '""')}"`
  const plain = (s) => (/[",\n]/.test(s) ? q(s) : s)
  const stranded = (s) => s.rows.some((r) => r.antisense !== null)
  const head = ['gene', 'chrom', 'start', 'end', 'strand', 'bp', ...series.flatMap((s) => [q(`${s.name} sense`), ...(stranded(s) ? [q(`${s.name} antisense`)] : []), q(`${s.name} sense per kb`)])]
  const lines = [head.join(',')]
  const by = series.map((s) => new Map(s.rows.map((r) => [r.f, r]))) // a gene a sample could not count is left out of all
  series[0].rows.filter((r) => by.every((m) => m.has(r.f))).forEach((r) => {
    lines.push([plain(r.f.name), plain(r.f.chrom), r.f.start + 1, r.f.end, r.f.strand, r.bp,
      ...series.flatMap((s, k) => { const x = by[k].get(r.f); return [+x.sense.toPrecision(7), ...(stranded(s) ? [+x.antisense.toPrecision(7)] : []), +((x.sense / x.bp) * 1000).toPrecision(7)] })].join(','))
  })
  return lines.join('\n') + '\n'
}
