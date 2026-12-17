import { test } from 'node:test'
import assert from 'node:assert/strict'
import { anchors, profile, toCsv } from '../src/metagene.js'
import { getBinnedValues } from '../src/parse-bigwig.js'

const genes = [
  { chrom: 'c', start: 1000, end: 2000, strand: '+' },
  { chrom: 'c', start: 1000, end: 3000, strand: '+' }, // same TSS, other end
  { chrom: 'c', start: 5000, end: 6000, strand: '-' },
  { chrom: 'c', start: 7000, end: 8000, strand: null },
]
test('the TSS is the start of a plus gene and the last base of a minus gene, once each', () => {
  assert.deepEqual(anchors(genes, 'tss'), [{ chrom: 'c', pos: 1000, strand: '+' }, { chrom: 'c', pos: 5999, strand: '-' }])
})
test('the TES is the other end', () => {
  assert.deepEqual(anchors(genes, 'tes').map((a) => a.pos), [1999, 2999, 5000])
})
test('genes without a strand are left out', () => {
  assert.ok(!anchors(genes, 'tss').some((a) => a.pos === 7000))
})

// A sample with single reads at known places.
const file = (reads) => ({ handle: { getFeatures: async (c, from, to) => reads.filter((r) => r.start < to && r.end > from) }, chromSizes: { c: 10000 } })
const read = (pos, score = 10) => ({ start: pos, end: pos + 1, score })
const opt = { up: 100, down: 100, bin: 10 }

test('a read 25 bp downstream of a plus TSS lands in the third bin after it, on the sense strand', async () => {
  const s = { plus: file([read(1025)]), minus: file([]) }
  const r = await profile([{ chrom: 'c', pos: 1000, strand: '+' }], s, opt, getBinnedValues)
  assert.equal(r.n, 1)
  assert.equal(r.sense.length, 20)
  assert.deepEqual([...r.sense].flatMap((v, i) => (v ? [[i, v]] : [])), [[12, 1]])
  assert.ok(r.antisense.every((v) => v === 0))
})
test('for a minus gene, downstream is to the left and sense is the minus file', async () => {
  const s = { plus: file([]), minus: file([read(5999 - 25, -10)]) }
  const r = await profile([{ chrom: 'c', pos: 5999, strand: '-' }], s, opt, getBinnedValues)
  assert.deepEqual([...r.sense].flatMap((v, i) => (v ? [[i, v]] : [])), [[12, 1]])
})
test('the result is the mean over genes', async () => {
  const s = { plus: file([read(1025)]), minus: file([]) }
  const r = await profile([{ chrom: 'c', pos: 1000, strand: '+' }, { chrom: 'c', pos: 3000, strand: '+' }], s, opt, getBinnedValues)
  assert.equal(r.n, 2)
  assert.equal(r.sense[12], 0.5)
})
test('windows that run off the chromosome, or are on a chromosome not in the file, are skipped and counted', async () => {
  const s = { single: file([]) }
  const r = await profile([{ chrom: 'c', pos: 50, strand: '+' }, { chrom: 'zz', pos: 5000, strand: '+' }, { chrom: 'c', pos: 5000, strand: '+' }], s, opt, getBinnedValues)
  assert.equal(r.n, 1)
  assert.equal(r.skipped, 2)
  assert.equal(r.antisense, null)
})
test('it can be cancelled', async () => {
  const r = await profile([{ chrom: 'c', pos: 5000, strand: '+' }], { single: file([]) }, opt, getBinnedValues, () => false)
  assert.equal(r, null)
})
test('CSV has one row per bin, with the bin centre in bp from the anchor', () => {
  const csv = toCsv([{ name: 'ctrl, 1', sense: Float64Array.of(1, 2), antisense: Float64Array.of(3, 4) }], { up: 10, down: 10, bin: 10 })
  assert.equal(csv, 'position,"ctrl, 1 sense","ctrl, 1 antisense"\n-5,1,3\n5,2,4\n')
})
