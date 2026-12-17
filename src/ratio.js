// src/ratio.js — a derived track: log2(treatment / control), bin by bin.
import { createSignalTrack } from './tracks.js'

export function createRatioTrack({ a, b, side, name }) {
  const strand = { plus: ', + strand', minus: ', − strand', both: '' }[side]
  return {
    ...createSignalTrack({ name: name ?? `log2 ${a.name} / ${b.name}${strand}`, files: { single: 'ratio' }, color: '#d95f02', colorMinus: '#7570b3' }),
    files: null,
    ratio: { a: a.id, b: b.id, side },
  }
}

// Unsigned bins of one strand, or of both strands added up.
export function sideBins(data, side) {
  const abs = (bins) => bins.map((b) => ({ ...b, value: Math.abs(b.value) }))
  if (data.bins) return abs(data.bins)
  if (side === 'plus') return abs(data.plusBins)
  if (side === 'minus') return abs(data.minusBins)
  return data.plusBins.map((b, i) => ({ ...b, value: Math.abs(b.value) + Math.abs(data.minusBins[i].value) }))
}

// One read (the smallest score in the files) spread over a bin, so empty bins give 0
// and a single stray read cannot give a huge ratio.
export function pseudocount(units, binSize, a, b) {
  const known = units.filter((u) => u > 0)
  if (known.length) return Math.max(...known) / binSize
  let max = 0
  for (const bins of [a, b]) for (const x of bins) if (x.value > max) max = x.value
  return max / 100 || 1e-9
}

export function ratioBins(a, b, pc) {
  return a.map((x, i) => ({ start: x.start, end: x.end, value: Math.log2((x.value + pc) / (b[i].value + pc)) }))
}
