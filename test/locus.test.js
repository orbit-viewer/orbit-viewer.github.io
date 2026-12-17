import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseLocus } from '../src/locus.js'

const chroms = ['chr6', 'chrM', 'chrX']
const at = (q, current = 'chrM') => parseLocus(q, chroms, current)

test('chr:start-end is 1-based inclusive, commas allowed', () => {
  assert.deepEqual(at('chr6:31,827,000-31,831,000'), { chrom: 'chr6', start: 31826999, end: 31831000 })
})
test('.. and en dash work as separators', () => {
  assert.deepEqual(at('chr6:100..200'), { chrom: 'chr6', start: 99, end: 200 })
  assert.deepEqual(at('chr6:100–200'), { chrom: 'chr6', start: 99, end: 200 })
})
test('chromosome names match loosely: 6, MT, chrx', () => {
  assert.equal(at('6:1-10').chrom, 'chr6')
  assert.equal(at('MT:1-10').chrom, 'chrM')
  assert.equal(at('chrx:1-10').chrom, 'chrX')
})
test('no chromosome means the one on screen', () => {
  assert.deepEqual(at('5,000-6,000'), { chrom: 'chrM', start: 4999, end: 6000 })
})
test('one position gives a 1 kb window centred on it', () => {
  assert.deepEqual(at('chr6:10,000'), { chrom: 'chr6', start: 9499, end: 10499 })
})
test('a window never starts before bp 1', () => {
  assert.equal(at('chr6:100').start, 0)
})
test('reversed coordinates are put in order', () => {
  assert.deepEqual(at('chr6:200-100'), { chrom: 'chr6', start: 99, end: 200 })
})
test('gene names are not coordinates', () => {
  for (const q of ['MT-ND5', 'ACTB', 'HSPA1A', '', 'chr6']) assert.equal(at(q), null, q)
})
test('an unknown chromosome is an error that names it', () => {
  assert.throws(() => at('chr99:1-10'), /chr99/)
})
