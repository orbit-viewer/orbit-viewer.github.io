import { test } from 'node:test'
import assert from 'node:assert/strict'
import { regionsOf, countRegions, toCsv } from '../src/counts.js'
import { getBinnedValues } from '../src/parse-bigwig.js'

const gene = { chrom: 'c', name: 'G', start: 1000, end: 2000, strand: '+' }
const minus = { chrom: 'c', name: 'M', start: 5000, end: 6000, strand: '-' }

test('gene body is the whole span', () => {
  assert.deepEqual(regionsOf(gene, 'gene'), [[1000, 2000]])
})
test('exons mode uses the main transcript, and falls back to the gene body without one', () => {
  const withTx = { ...gene, transcripts: [{ canonical: true, ex: [1000, 1100, 1500, 2000] }, { canonical: false, ex: [1000, 1900] }] }
  assert.deepEqual(regionsOf(withTx, 'exons'), [[1000, 1100], [1500, 2000]])
  assert.deepEqual(regionsOf(gene, 'exons'), [[1000, 2000]])
})
test('the TSS window runs from `up` before to `down` after the start, in the gene direction', () => {
  assert.deepEqual(regionsOf(gene, 'tss', { up: 50, down: 250 }), [[950, 1250]])
  assert.deepEqual(regionsOf(minus, 'tss', { up: 50, down: 250 }), [[5750, 6050]])
})

const file = (reads) => ({ handle: { getFeatures: async (c, from, to) => reads.filter((r) => r.start < to && r.end > from) }, chromSizes: { c: 10000 } })
const read = (pos, score = 2) => ({ start: pos, end: pos + 1, score })

test('sums are the signal summed over the bases, exact, and split into sense and antisense', async () => {
  const s = { plus: file([read(1010, 3), read(1500, 2), read(3000, 9)]), minus: file([read(1200, -4), read(5100, -7)]) }
  const [g, m] = await countRegions([gene, minus], 'gene', {}, s, getBinnedValues)
  assert.equal(g.sense, 5)
  assert.equal(g.antisense, 4)
  assert.equal(g.bp, 1000)
  assert.equal(m.sense, 7) // minus gene: sense is the minus file, magnitude
  assert.equal(m.antisense, 0)
})
test('exons mode only counts inside exons', async () => {
  const f = { ...gene, transcripts: [{ canonical: true, ex: [1000, 1100, 1500, 2000] }] }
  const s = { plus: file([read(1010, 3), read(1200, 100), read(1500, 2)]), minus: file([]) }
  const [r] = await countRegions([f], 'exons', {}, s, getBinnedValues)
  assert.equal(r.sense, 5)
  assert.equal(r.bp, 600)
})
test('unstranded samples give one column, and genes without a strand are left out', async () => {
  const s = { single: file([read(1010, 3)]) }
  const rows = await countRegions([gene, { ...gene, name: 'X', strand: null }], 'gene', {}, s, getBinnedValues)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].sense, 3)
  assert.equal(rows[0].antisense, null)
})
test('CSV has one row per gene and per-kb density for the sense signal', () => {
  const csv = toCsv([{ name: 'A', rows: [{ f: gene, bp: 1000, sense: 5, antisense: 4 }] }])
  const [head, row] = csv.trim().split('\n')
  assert.equal(head, 'gene,chrom,start,end,strand,bp,"A sense","A antisense","A sense per kb"')
  assert.equal(row, 'G,c,1001,2000,+,1000,5,4,5')
})
