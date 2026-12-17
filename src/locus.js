// src/locus.js — "chr6:31,827,000-31,831,000" typed by a person -> { chrom, start, end }
// (0-based, half-open). null when the text is not coordinates at all.
import { normChrom } from './parse-annotation.js'

const POINT_SPAN = 1000 // window shown around a single typed position

export function parseLocus(query, chroms, current) {
  const m = query.trim().match(/^(?:(\S+)\s*:\s*)?(\d[\d,]*)(?:\s*(?:-|–|\.\.)\s*(\d[\d,]*))?$/)
  if (!m || (!m[1] && !m[3])) return null
  let chrom = current
  if (m[1]) {
    const key = (c) => normChrom(c).toLowerCase()
    chrom = chroms.find((c) => c === m[1]) ?? chroms.find((c) => key(c) === key(m[1]))
    if (!chrom) throw new Error(`There is no chromosome "${m[1]}" in the loaded files.`)
  }
  const num = (s) => Number(s.replace(/,/g, ''))
  if (!m[3]) {
    const start = Math.max(0, num(m[2]) - 1 - POINT_SPAN / 2)
    return { chrom, start, end: start + POINT_SPAN }
  }
  const [a, b] = [num(m[2]), num(m[3])].sort((x, y) => x - y)
  return { chrom, start: Math.max(0, a - 1), end: b }
}
