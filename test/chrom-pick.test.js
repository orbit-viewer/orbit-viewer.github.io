import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromFilter } from '../src/chrom-pick.js'

test('"this" keeps the shown chromosome, however it is spelled', () => {
  const f = chromFilter('this', '', 'chr12')
  assert.ok(f.test('chr12') && f.test('12') && !f.test('chr1'))
})
test('"all" keeps everything', () => assert.ok(chromFilter('all', '', 'chr12').test('chrZ')))
test('a typed list takes commas, spaces and either spelling, and M means MT', () => {
  const f = chromFilter('list', 'chr1, 12;X  M', 'chr5', ['chr1', 'chr12', 'chrX', 'chrM'])
  for (const c of ['chr1', 'chr12', 'chrX', 'chrM', 'MT']) assert.ok(f.test(c), c)
  assert.ok(!f.test('chr5') && !f.test('chr11'))
  assert.deepEqual(f.missing, [])
})
test('names that no annotated chromosome matches are reported', () => {
  assert.deepEqual(chromFilter('list', 'chr1, chr99', 'chr5', ['chr1']).missing, ['chr99'])
})
