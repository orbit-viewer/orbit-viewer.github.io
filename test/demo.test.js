import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEMO_FILES } from '../src/demo.js'
import { parseAnnotation } from '../src/parse-annotation.js'
import { pairBigWigFiles, SIGNAL_EXT } from '../src/tracks.js'

const text = (name) => readFileSync(new URL(`../demo/${name}`, import.meta.url), 'utf8')

test('every demo file exists and stays on chrM', () => {
  for (const name of DEMO_FILES.filter((n) => /bedGraph|bed$/.test(n))) {
    for (const line of text(name).trim().split('\n')) {
      const [chrom, start, end] = line.split('\t')
      assert.equal(chrom, 'chrM', name)
      assert.ok(0 <= +start && +start < +end && +end <= 16569, `${name}: ${line}`)
    }
  }
  assert.equal(text('hs1_chrM.fa').replace(/^>.*\n|\n/g, '').length, 16569)
})

test('demo signal files pair into one stranded track per sample', () => {
  const files = DEMO_FILES.filter((n) => SIGNAL_EXT.test(n)).map((name) => ({ name }))
  const entries = pairBigWigFiles(files)
  assert.equal(entries.length, 2)
  assert.ok(entries.every((e) => e.plus && e.minus))
})

test('demo annotation has the 37 mitochondrial genes', () => {
  assert.equal(parseAnnotation(text('hs1_chrM_genes.bed'), 'hs1_chrM_genes.bed').length, 37)
})
