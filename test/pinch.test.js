import test from 'node:test'
import assert from 'node:assert/strict'
import { pinchStep } from '../src/pinch.js'

const p = (x, y) => ({ x, y })

test('fingers moving apart zoom in around their midpoint', () => {
  const s = pinchStep([p(100, 200), p(200, 200)], [p(50, 200), p(250, 200)])
  assert.equal(s.factor, 0.5)
  assert.deepEqual([s.x, s.y, s.dx], [150, 200, 0])
})

test('fingers moving together zoom out, and a shared move reports dx', () => {
  const s = pinchStep([p(0, 0), p(200, 0)], [p(60, 0), p(160, 0)])
  assert.equal(s.factor, 2)
  assert.equal(s.dx, 10)
})

test('fingers on the same spot do not zoom', () => {
  assert.equal(pinchStep([p(5, 5), p(5, 5)], [p(5, 5), p(9, 5)]).factor, 1)
})
