import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ratioBins, sideBins, pseudocount, createRatioTrack } from '../src/ratio.js'
import { prepareSignalBands, resolveScale } from '../src/draw.js'
import { applyUniformColors } from '../src/tracks.js'
import { captureSession, sameTrack, neededFiles } from '../src/session.js'

const bins = (...v) => v.map((value, i) => ({ start: i * 10, end: i * 10 + 10, value }))

test('log2 of (treatment + pc) / (control + pc)', () => {
  assert.deepEqual(ratioBins(bins(7, 1, 0), bins(1, 7, 0), 1).map((b) => b.value), [2, -2, 0])
})
test('a strand is picked, or both are added up', () => {
  const d = { plusBins: bins(3), minusBins: bins(-2) }
  assert.equal(sideBins(d, 'plus')[0].value, 3)
  assert.equal(sideBins(d, 'minus')[0].value, 2)
  assert.equal(sideBins(d, 'both')[0].value, 5)
  assert.equal(sideBins({ bins: bins(-4) }, 'plus')[0].value, 4)
})
test('the pseudocount is one read spread over the bin', () => {
  assert.equal(pseudocount([0.5, 2], 10, bins(1), bins(1)), 0.2)
})
test('without a known read size it is 1% of the tallest bin', () => {
  assert.equal(pseudocount([null, null], 10, bins(5), bins(20)), 0.2)
  assert.ok(pseudocount([], 10, bins(0), bins(0)) > 0)
})
test('up is drawn in the first colour and down in the second', () => {
  const t = createRatioTrack({ a: { id: 1, name: 'HS' }, b: { id: 2, name: 'ctrl' }, side: 'plus' })
  const band = { track: t }
  prepareSignalBands([band], [t], new Map([[t.id, { bins: bins(2, -1) }]]))
  assert.deepEqual(band.layers.map(([b, c]) => [b.map((x) => x.value), c]), [[[2, 0], t.color], [[0, -1], t.colorMinus]])
})
test('a ratio keeps its own axis and does not set the shared one', () => {
  const t = createRatioTrack({ a: { id: 1, name: 'HS' }, b: { id: 2, name: 'ctrl' }, side: 'plus' })
  const s = { id: 99, type: 'signal', strand: 'unstranded', color: 'k', yScale: { mode: 'auto' } }
  const bands = [{ track: t }, { track: s }]
  const { bandMax, sharedMax } = prepareSignalBands(bands, [t, s], new Map([[t.id, { bins: bins(6) }], [99, { bins: bins(0.5) }]]))
  assert.equal(sharedMax, 0.5)
  const scale = resolveScale(bands[0], { shared: true }, sharedMax, bandMax)
  assert.ok(scale.hi > 6 && scale.lo === -scale.hi)
})
test('same-colours mode leaves a ratio track alone', () => {
  const t = createRatioTrack({ a: { id: 1, name: 'a' }, b: { id: 2, name: 'b' }, side: 'both' })
  assert.deepEqual(applyUniformColors([t], { on: true, plus: 'x', minus: 'y' }), [t])
})
test('a session stores the two samples by position and asks for no file', () => {
  const a = { id: 41, type: 'signal', name: 'HS', files: { single: 'hs.bw' }, order: 0 }
  const b = { id: 42, type: 'signal', name: 'ctrl', files: { single: 'c.bw' }, order: 1 }
  const t = { ...createRatioTrack({ a, b, side: 'minus' }), order: 2 }
  const s = captureSession(null, [a, b, t], 'linear')
  assert.deepEqual(s.tracks[2].ratio, { a: 0, b: 1, side: 'minus' })
  assert.deepEqual(neededFiles(s, [a, b], null).map((f) => f.label), ['hs.bw', 'c.bw'])
  assert.ok(sameTrack(s.tracks[2], t))
  assert.ok(!sameTrack(s.tracks[2], a))
})

import { applyYMode } from '../src/draw.js'
test('a ratio track follows the log and sqrt Y scale, in both directions', () => {
  const t = createRatioTrack({ a: { id: 1, name: 'HS' }, b: { id: 2, name: 'ctrl' }, side: 'plus' })
  const band = { track: t }
  prepareSignalBands([band], [t], new Map([[t.id, { bins: bins(1, -1) }]]))
  applyYMode(band, { lo: -4, hi: 4 }, 'sqrt')
  assert.deepEqual(band.layers.map(([b]) => b.map((x) => x.value)), [[2, 0], [0, -2]])
})
