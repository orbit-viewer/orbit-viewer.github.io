import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeTrackBands } from '../src/render.js'

const radii = { minRadius: 100, maxRadius: 400, bandGap: 0 }
const widths = (bands) => bands.map((b) => b.outerRadius - b.innerRadius)

test('capped rings give their spare room to the others', () => {
  const bands = computeTrackBands([{ maxHeight: 30 }, {}, {}], radii)
  assert.deepEqual(widths(bands), [30, 135, 135])
  assert.equal(bands[0].innerRadius, 100)
  assert.equal(bands[2].outerRadius, 400)
})

test('when every ring is capped they sit at the outer edge', () => {
  const bands = computeTrackBands([{ maxHeight: 30 }, { maxHeight: 20 }], radii)
  assert.deepEqual(widths(bands), [30, 20])
  assert.equal(bands[0].innerRadius, 350)
  assert.equal(bands[1].outerRadius, 400)
})

test('a cap larger than the share changes nothing', () => {
  assert.deepEqual(widths(computeTrackBands([{ maxHeight: 500 }, {}], radii)), [150, 150])
})
