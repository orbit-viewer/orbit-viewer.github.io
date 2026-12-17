import { test } from 'node:test'
import assert from 'node:assert/strict'
import { squash } from '../src/signal.js'
import { applyYMode } from '../src/draw.js'
import { captureSession, parseSession } from '../src/session.js'

test('linear leaves values alone', () => {
  assert.equal(squash(3, 10, 'linear'), 3)
})
test('zero and the top of the axis stay put in every mode', () => {
  for (const mode of ['sqrt', 'log']) {
    assert.equal(squash(0, 10, mode), 0)
    assert.ok(Math.abs(squash(10, 10, mode) - 10) < 1e-9)
  }
})
test('sqrt: a quarter of the maximum draws at half height', () => {
  assert.equal(squash(25, 100, 'sqrt'), 50)
})
test('log lifts small values more than sqrt, and keeps their order', () => {
  assert.ok(squash(1, 100, 'log') > squash(1, 100, 'sqrt'))
  assert.ok(squash(2, 100, 'log') > squash(1, 100, 'log'))
})
test('the minus strand is the mirror image', () => {
  assert.equal(squash(-25, 100, 'sqrt'), -50)
})
test('applyYMode changes drawn layers and member data, and keeps the raw values for the tooltip', () => {
  const bins = [{ start: 0, end: 1, value: 25 }]
  const data = { bins }
  const band = { layers: [[bins, 'red']], members: [{ track: {}, data }] }
  applyYMode(band, { lo: 0, hi: 100 }, 'sqrt')
  assert.equal(band.layers[0][0][0].value, 50)
  assert.equal(band.members[0].data.bins[0].value, 50)
  assert.equal(band.members[0].raw.bins[0].value, 25)
  assert.equal(bins[0].value, 25)
})
test('the Y mode is saved in a session', () => {
  const s = parseSession(JSON.stringify(captureSession(null, [], 'linear', null, { yMode: 'log' })))
  assert.equal(s.yMode, 'log')
})
