import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEMOS } from '../src/demo.js'
import { parseAnnotation } from '../src/parse-annotation.js'
import { pairBigWigFiles, SIGNAL_EXT } from '../src/tracks.js'

const DEMO_FILES = DEMOS.chrM.files
const text = (name) => readFileSync(new URL(`../demo/chrM/${name}`, import.meta.url), 'utf8')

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

test('the chr12 demo has every file, all on chr12 inside the window, and genes with exons', () => {
  const dir = new URL('../demo/', import.meta.url)
  for (const name of DEMOS.locus.files) assert.ok(readFileSync(new URL(name, dir)).length > 0, name)
  const genes = parseAnnotation(readFileSync(new URL('hs1_chr12_genes.gtf', dir), 'utf8'), 'hs1_chr12_genes.gtf')
  assert.ok(genes.length > 100)
  assert.ok(genes.every((g) => g.chrom === 'chr12' && g.end > 54e6 && g.start < 59e6))
  const cdk4 = genes.find((g) => g.name === 'CDK4')
  assert.ok(cdk4?.transcripts?.length >= 1)
  assert.equal(DEMOS.locus.start, 'CDK4')
})
test('chr12 demo signal pairs into stranded PRO-seq and mRNA-seq tracks plus three single tracks', () => {
  const entries = pairBigWigFiles(DEMOS.locus.files.filter((n) => SIGNAL_EXT.test(n)).map((name) => ({ name })))
  assert.equal(entries.filter((e) => e.plus && e.minus).length, 3)
  assert.equal(entries.filter((e) => e.single).length, 3)
})
