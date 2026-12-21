// src/metagene-ui.js — the metagene dialog: options, progress, chart, downloads.
import { anchors, profile, toCsv } from './metagene.js'
import { getBinnedValues } from './parse-bigwig.js'
import { normChrom } from './parse-annotation.js'
import { el, text, fmtVal } from './draw.js'
import { svgBlob, pngBlob, download } from './export.js'
import { PALETTE } from './tracks.js'
import { wireChromPick } from './chrom-pick.js'

const $ = (id) => document.getElementById(id)
const resolve = (sizes, name) => (name in sizes ? name : Object.keys(sizes).find((c) => normChrom(c) === normChrom(name)) ?? null)

const distance = (bp, kind) => (bp === 0 ? kind.toUpperCase() : `${bp > 0 ? '+' : '−'}${Math.abs(bp) >= 1000 ? `${+(Math.abs(bp) / 1000).toFixed(2)} kb` : `${Math.round(Math.abs(bp))} bp`}`)

// X labels for an axis `w` px wide. The anchor and the two ends come first, then round
// distances wherever there is room; a label that would touch a placed one is left out.
// box = [left, right] of the text in px from the start of the axis.
export function axisTicks(up, down, w, kind) {
  const range = up + down
  const raw = range / 6
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw)
  const round = []
  for (let bp = Math.ceil(-up / step) * step; bp <= down; bp += step) round.push(bp || 0)
  const out = []
  for (const bp of new Set([0, -up || 0, down, ...round])) {
    const label = distance(bp, kind)
    const width = label.length * 6.5
    const x = ((bp + up) / range) * w
    const left = Math.min(w - width, Math.max(0, x - width / 2))
    const box = [left, left + width]
    if (out.every((t) => box[1] + 10 <= t.box[0] || box[0] >= t.box[1] + 10)) out.push({ bp, label, x, box })
  }
  return out
}

// The samples to plot. `choices` maps a track id to what was ticked by hand; a track
// that was never touched is plotted if it is visible.
export const tickedSamples = (samples, choices) => samples.filter((s) => choices.get(s.id) ?? s.visible)

export function drawProfile(svg, series, opt, { kind, theme }) {
  svg.replaceChildren()
  const W = 760
  const left = 74
  const right = 18
  const top = 30 + series.length * 16
  const H = top + 330
  const w = W - left - right
  const h = 270
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
  svg.style.aspectRatio = `${W} / ${H}`
  el('rect', { x: 0, y: 0, width: W, height: H, fill: theme.bg }, svg)
  const stranded = series.some((s) => s.antisense)
  let max = 0
  for (const s of series) for (const v of [s.sense, s.antisense]) for (const x of v ?? []) if (x > max) max = x
  max = max * 1.08 || 1
  const lo = stranded ? -max : 0
  const x = (bp) => left + ((bp + opt.up) / (opt.up + opt.down)) * w
  const y = (v) => top + ((max - v) / (max - lo)) * h
  const small = { 'font-size': 11, fill: theme.muted }

  for (const v of stranded ? [-max / 1.08, 0, max / 1.08] : [0, max / 2.16, max / 1.08]) {
    el('line', { x1: left, x2: left + w, y1: y(v), y2: y(v), stroke: theme.muted, 'stroke-opacity': v === 0 ? 0.6 : 0.2 }, svg)
    text(svg, v === 0 ? '0' : fmtVal(Math.abs(v)), left - 6, y(v) + 4, { ...small, 'text-anchor': 'end' })
  }
  for (const { bp, label, box } of axisTicks(opt.up, opt.down, w, kind)) {
    el('line', { x1: x(bp), x2: x(bp), y1: top, y2: top + h, stroke: theme.muted, 'stroke-opacity': bp === 0 ? 0.6 : 0.2, ...(bp === 0 ? { 'stroke-dasharray': '4 3' } : {}) }, svg)
    text(svg, label, left + (box[0] + box[1]) / 2, top + h + 18, { ...small, 'text-anchor': 'middle' })
  }
  text(svg, `Distance from ${kind.toUpperCase()}`, left + w / 2, top + h + 42, { ...small, fill: theme.fg, 'text-anchor': 'middle' })
  text(svg, 'Mean signal per bp', 16, top + h / 2, { ...small, fill: theme.fg, 'text-anchor': 'middle', transform: `rotate(-90 16 ${top + h / 2})` })
  if (stranded) {
    text(svg, 'sense', left + 6, top + 14, small)
    text(svg, 'antisense', left + 6, top + h - 7, small)
  }
  series.forEach((s, i) => {
    const color = PALETTE[(i + 2) % PALETTE.length] // not the plus/minus strand colours (red, blue)
    for (const [values, sign] of [[s.sense, 1], [s.antisense, -1]]) {
      if (!values) continue
      const points = Array.from(values, (v, k) => `${x(-opt.up + (k + 0.5) * opt.bin).toFixed(1)},${y(sign * v).toFixed(1)}`).join(' ')
      el('polyline', { points, fill: 'none', stroke: color, 'stroke-width': 1.4, 'stroke-linejoin': 'round' }, svg)
    }
    el('line', { x1: left, x2: left + 18, y1: 16 + i * 16, y2: 16 + i * 16, stroke: color, 'stroke-width': 2.5 }, svg)
    text(svg, `${s.name}  (n = ${s.n.toLocaleString('en-US')})`, left + 26, 20 + i * 16, { 'font-size': 11, fill: theme.fg })
  })
}

// ctx: { samples() -> [{ id, name, visible, handle }], annotations() -> [track], chromosome() -> name, theme(), notify(message) }
export function createMetagene(ctx) {
  const dialog = $('metagene-dialog')
  const chart = $('metagene-chart')
  const note = (msg) => { $('metagene-status').textContent = msg }
  let run = 0
  let result = null
  const choices = new Map()
  const picked = wireChromPick('metagene')
  let running = false

  const canPlot = () => { $('metagene-go').disabled = running || !tickedSamples(ctx.samples(), choices).length }
  function listSamples() {
    const samples = ctx.samples()
    const on = new Set(tickedSamples(samples, choices))
    $('metagene-samples').replaceChildren(...samples.map((s) => {
      const label = document.createElement('label')
      const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: on.has(s) })
      box.addEventListener('change', () => { choices.set(s.id, box.checked); canPlot() })
      label.append(box, s.name)
      return label
    }))
    canPlot()
  }

  function showResult(on) {
    chart.style.display = on ? 'block' : 'none'
    $('metagene-save').hidden = !on
  }

  async function compute() {
    const track = ctx.annotations().find((t) => t.id === Number($('metagene-genes').value))
    const samples = tickedSamples(ctx.samples(), choices)
    if (!track || !samples.length) return
    const num = (id) => Math.round(Number($(id).value))
    const [up, down, bin] = ['metagene-up', 'metagene-down', 'metagene-bin'].map(num)
    if (!(bin >= 1) || !(up >= 0) || !(down >= 0) || up + down < bin) return note('Check the distances and the bin size.')
    if (up % bin || down % bin) return note(`Both distances must be a multiple of the bin size (${bin} bp).`)
    if ((up + down) / bin > 5000) return note('That is more than 5,000 bins. Use a larger bin size.')
    const kind = $('metagene-anchor').value
    const minLength = num('metagene-min') || 0
    const chroms = picked(ctx.chromosome(), track.features.map((f) => f.chrom))
    if (chroms.missing.length) return note(`No genes on ${chroms.missing.join(', ')} in this annotation.`)
    const list = anchors(track.features.filter((f) => f.end - f.start >= minLength && chroms.test(f.chrom)), kind)
    if (!list.length) return note('No genes with a strand match these settings.')
    const id = ++run
    const opt = { up, down, bin }
    showResult(false)
    running = true
    canPlot()
    const series = []
    try {
      for (const [i, s] of samples.entries()) {
        const r = await profile(list, s.handle, opt, getBinnedValues, async (done) => {
          note(`${s.name}: ${done.toLocaleString('en-US')} of ${list.length.toLocaleString('en-US')} (sample ${i + 1} of ${samples.length})`)
          await new Promise((f) => setTimeout(f)) // let the message paint and Close work
          return id === run
        }, resolve)
        if (!r || id !== run) return
        series.push({ name: s.name, ...r })
      }
      if (!series.some((s) => s.n)) return note('No gene has its whole window inside the chromosome. Try shorter distances.')
      result = { series, opt, kind }
      showResult(true)
      drawProfile(chart, series, opt, { kind, theme: ctx.theme() })
      const skipped = Math.max(...series.map((s) => s.skipped))
      note(skipped ? `${skipped.toLocaleString('en-US')} left out: the window runs off the chromosome, or the sample has no data for it.` : '')
    } catch (err) {
      note(`Couldn't compute the profile: ${err.message}`)
    } finally {
      if (id === run) { running = false; canPlot() }
    }
  }

  $('metagene-go').addEventListener('click', compute)
  $('metagene-close').addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => { run++; running = false; canPlot() }) // closing cancels
  $('metagene-save').addEventListener('click', async (e) => {
    const kind = e.target.dataset.save
    if (!kind || !result) return
    const name = `metagene_${result.kind}`
    if (kind === 'csv') download(new Blob([toCsv(result.series, result.opt)], { type: 'text/csv' }), `${name}.csv`)
    else if (kind === 'svg') download(svgBlob(chart), `${name}.svg`)
    else download(await pngBlob(chart, 3), `${name}.png`)
  })

  return function open() {
    const tracks = ctx.annotations()
    if (!ctx.samples().length || !tracks.length) return ctx.notify('Open at least one signal sample and a gene annotation first.')
    $('metagene-genes').replaceChildren(...tracks.map((t) => new Option(t.name, t.id)))
    listSamples()
    note('')
    showResult(false)
    dialog.showModal()
  }
}
