import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zip, batchName } from '../src/zip.js'

test('the archive opens in a real unzip, with the right contents', async () => {
  const blob = zip([
    { name: '01_MT-ND5.svg', data: new TextEncoder().encode('<svg>one</svg>') },
    { name: '02_chrM_1-500.svg', data: new TextEncoder().encode('<svg>två</svg>') },
  ])
  const path = join(mkdtempSync(join(tmpdir(), 'orbit-zip-')), 'out.zip')
  writeFileSync(path, Buffer.from(await blob.arrayBuffer()))
  execFileSync('unzip', ['-t', path])
  assert.equal(execFileSync('unzip', ['-p', path, '02_chrM_1-500.svg']).toString(), '<svg>två</svg>')
})
test('file names are numbered in list order and safe', () => {
  assert.equal(batchName(0, 12, 'chrM:1-500', 'png'), '01_chrM_1-500.png')
  assert.equal(batchName(99, 120, 'a/b c', 'svg'), '100_a_b_c.svg')
})
