// Motif search: IUPAC matching on both strands, sequence parsing, and hit layout. No DOM.

const IUPAC = { A: 'A', C: 'C', G: 'G', T: 'T', R: '[AG]', Y: '[CT]', S: '[CG]', W: '[AT]', K: '[GT]', M: '[AC]', B: '[CGT]', D: '[AGT]', H: '[ACT]', V: '[ACG]', N: '[ACGT]' }
const PAIR = { A: 'T', C: 'G', G: 'C', T: 'A', R: 'Y', Y: 'R', S: 'S', W: 'W', K: 'M', M: 'K', B: 'V', D: 'H', H: 'D', V: 'B', N: 'N' }

export const PRESETS = [
  ['TATA box', 'TATAWAWR'],
  ['CAAT box', 'GGCCAATCT'],
  ['GC box', 'GGGCGG'],
  ['E-box', 'CANNTG'],
  ['PolyA signal', 'AATAAA'],
  ['Heat shock element', 'NGAANNTTCNNGAAN'],
  ['Antioxidant response element', 'TGACNNNGC'],
]

export const cleanMotif = (s) => [...s.toUpperCase().replace(/U/g, 'T')].filter((c) => c in IUPAC).join('')
// Base-by-base partner, not reversed: the other strand as drawn under the motif (3'→5').
export const complement = (s) => [...s].map((c) => PAIR[c]).join('')

// Sorted 0-based starts of each strand's hits, in forward coordinates. The lookahead
// keeps overlapping hits. N in the motif never matches N in the genome (assembly gaps).
export function findHits(seq, motif, circular = false) {
  const text = circular ? seq + seq.slice(0, motif.length - 1) : seq
  const scan = (m) => {
    const re = new RegExp(`(?=${[...m].map((c) => IUPAC[c]).join('')})`, 'gi')
    const out = []
    for (let hit = re.exec(text); hit; hit = re.exec(text)) {
      out.push(hit.index)
      re.lastIndex = hit.index + 1
    }
    return Int32Array.from(out)
  }
  return { plus: scan(motif), minus: scan([...complement(motif)].reverse().join('')) }
}

const firstAtLeast = (arr, x) => {
  let lo = 0
  let hi = arr.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (arr[mid] < x) lo = mid + 1
    else hi = mid
  }
  return lo
}

const num = (n) => n.toLocaleString('en-US')

// The visible hits as a two-lane annotation track: forward in `plusLane`, reverse in the other.
// Hits closer than 1.5 px merge into one block, so a whole chromosome stays drawable.
export function layoutHits(track, hits, chrom, { start, span, length, plotPx, plusLane = 0 }) {
  const len = track.motif.length
  const minBp = (1.5 * span) / plotPx
  const windows = start + span > length ? [[start, length], [0, start + span - length]] : [[start, start + span]]
  const features = []
  for (const [strand, lane] of [['+', plusLane], ['-', 1 - plusLane]]) {
    const arr = strand === '+' ? hits.plus : hits.minus
    for (const [from, to] of windows) {
      let block = null
      const flush = () => {
        if (!block) return
        const { first, last, count } = block
        const tip = count === 1
          ? `${track.motif} (${strand})\n${chrom}:${num(first + 1)}–${num(first + len)}`
          : `${num(count)} ${track.motif} hits (${strand})\n${chrom}:${num(first + 1)}–${num(last + len)}`
        const end = Math.max(last + len, first + Math.ceil(minBp))
        features.push({ chrom, name: count === 1 ? track.motif : `${count}×`, start: first, end: Math.min(end, length), strand, type: 'motif', lane, tip })
      }
      for (let i = firstAtLeast(arr, from - len + 1); i < arr.length && arr[i] < to; i++) {
        const s = arr[i]
        // Merge into the open block while it is narrower than the minimum drawn width.
        if (block && s - block.first < minBp) {
          block.last = s
          block.count++
        } else {
          flush()
          block = { first: s, last: s, count: 1 }
        }
      }
      flush()
    }
  }
  return { ...track, laneCount: 2, features }
}

// Map(record name -> sequence).
export function parseFasta(text) {
  const out = new Map()
  for (const record of text.split(/^>/m).slice(1)) {
    const nl = record.indexOf('\n')
    const name = record.slice(0, nl).trim().split(/\s+/)[0]
    if (name) out.set(name, record.slice(nl + 1).replace(/\s+/g, ''))
  }
  return out
}

export function genbankSequence(text) {
  const origin = text.split(/^ORIGIN.*$/m)[1]?.split(/^\/\//m)[0]
  return origin ? origin.replace(/[^a-z]/gi, '') : ''
}
