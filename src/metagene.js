// src/metagene.js — average signal around gene starts or ends.

// One anchor per distinct TSS (or TES), 0-based, with the gene's strand.
export function anchors(features, kind) {
  const seen = new Map()
  for (const f of features) {
    if (f.strand !== '+' && f.strand !== '-') continue
    const pos = (kind === 'tss') === (f.strand === '+') ? f.start : f.end - 1
    seen.set(`${f.chrom}\t${pos}\t${f.strand}`, { chrom: f.chrom, pos, strand: f.strand })
  }
  return [...seen.values()]
}

// Mean signal per bin over all anchors, oriented 5'→3' of the gene. `sample` is a reader
// handle from tracks.js ({ single } or { plus, minus }); `bins` is getBinnedValues.
// onProgress(done) may return false to cancel, which gives null.
export async function profile(list, sample, { up, down, bin }, bins, onProgress = () => true, resolve = (sizes, c) => (c in sizes ? c : null)) {
  const count = (up + down) / bin
  const sense = new Float64Array(count)
  const antisense = sample.single ? null : new Float64Array(count)
  let n = 0
  let skipped = 0
  for (const [done, a] of list.entries()) {
    if (done % 25 === 0 && !(await onProgress(done))) return null
    const minus = a.strand === '-'
    const from = minus ? a.pos - down + 1 : a.pos - up
    const to = from + up + down
    const sides = sample.single ? [[sense, sample.single]] : [[sense, minus ? sample.minus : sample.plus], [antisense, minus ? sample.plus : sample.minus]]
    const chroms = sides.map(([, file]) => resolve(file.chromSizes, a.chrom))
    if (chroms.some((c, i) => !c || from < 0 || to > sides[i][1].chromSizes[c])) { skipped++; continue }
    const read = await Promise.all(sides.map(([, file], i) => bins(file.handle, chroms[i], from, to, count, file.chromSizes[chroms[i]], true)))
    sides.forEach(([sum], i) => {
      for (let k = 0; k < count; k++) sum[k] += Math.abs(read[i][minus ? count - 1 - k : k].value)
    })
    n++
  }
  for (const sum of [sense, antisense]) if (sum && n) for (let k = 0; k < count; k++) sum[k] /= n
  return { sense, antisense, n, skipped }
}

export function toCsv(series, { up, bin }) {
  const q = (s) => `"${s.replace(/"/g, '""')}"`
  const cols = series.flatMap((s) => (s.antisense ? [[`${s.name} sense`, s.sense], [`${s.name} antisense`, s.antisense]] : [[s.name, s.sense]]))
  let out = ['position', ...cols.map(([name]) => q(name))].join(',') + '\n'
  for (let k = 0; k < cols[0][1].length; k++) out += [-up + (k + 0.5) * bin, ...cols.map(([, v]) => v[k])].join(',') + '\n'
  return out
}
