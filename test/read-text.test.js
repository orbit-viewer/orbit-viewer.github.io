import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { readText } from '../src/read-text.js'

test('reads plain and gzipped text, and an empty file', async () => {
  assert.equal(await readText(new Blob(['chrM\t0\t1\t2\n']), 'a.bedGraph'), 'chrM\t0\t1\t2\n')
  assert.equal(await readText(new Blob([gzipSync('hello')]), 'a.bedGraph.gz'), 'hello')
  assert.equal(await readText(new Blob([]), 'a.bed'), '')
  assert.equal(await readText(new Blob([gzipSync('')]), 'a.bed.gz'), '')
})

// Chromium returns "" (no exception) for text over about 512 MB; imitate that.
test('says the file is too large instead of returning nothing', async (t) => {
  const Real = globalThis.Response
  t.after(() => { globalThis.Response = Real })
  globalThis.Response = class {
    constructor(body) { this.body = body }
    async text() { await new Real(this.body).arrayBuffer(); return '' }
  }
  await assert.rejects(readText(new Blob(['chrM\t0\t1\t2\n']), 'big.bedGraph'), /too large.*bigWig/)
  await assert.rejects(readText(new Blob([gzipSync('x')]), 'big.gtf.gz'), /too large/)
})
