// src/draw-linear.js — linear (straight) SVG scene from already-fetched data.
// Same inputs and hit-test shape as drawScene: bands carry top/bottom (y) instead of radii.
import { el, text, textScale, onColor, EXON_MIN_PX, haloLabel, fmtVal, prepareSignalBands, resolveScale, applyYMode, Y_MODE_LABELS, Y_HEADROOM } from './draw.js'
import { ringOwners, splitMarks, markStyle } from './tracks.js'
import { rulerTicks, niceStep, visibleSegments, signalMarkPoints } from './render.js'
import { BASE_VAR } from './signal.js'
import { xOf, yOf, computeLinearBands, signalPathLinear, zeroLineY, featurePath, wrapName } from './linear.js'

export const LEFT = 150 // gutter for track names
const RIGHT = 20
const STACK_BELOW = 600 // narrower figures put each name above its track
const stacked = (width) => width < STACK_BELOW
// Space left and right of the plot.
export const margins = (width) => (stacked(width) ? { left: 12, right: 12 } : { left: LEFT, right: RIGHT })
const RULER_Y = 56
const TOP = 84 // room under the ruler for the grid-distance bracket
const END_LABEL_PAD = 70 // tick labels keep this far from the window-end labels

// "50 bp", "2 kb", "1.5 Mb": distance between two grid lines.
const formatDist = (bp) => (bp >= 1e6 ? `${+(bp / 1e6).toFixed(2)} Mb` : bp >= 1e3 ? `${+(bp / 1e3).toFixed(2)} kb` : `${+bp.toFixed(2)} bp`)
const BOTTOM = 16
const READ_PT = 7.9 // one read = 8 pt high; 7.9 matches the reference per-read pixel heights (measured)


export function drawLinear(root, { width, height, genome, tracks, data, theme, ySettings }) {
  root.replaceChildren()
  const { length, view } = genome
  const { start: vs, span } = view
  const full = span >= length
  const narrow = stacked(width)
  const { left: x0, right } = margins(width)
  const w = Math.max(50, width - x0 - right)
  const scene = { mode: 'linear', plot: { x0, w, top: TOP, bottom: height - BOTTOM }, bands: [], height }

  const background = el('rect', { x: 0, y: 0, width, height, fill: theme.bg }, root)
  const g = el('g', {}, root)
  if (height < TOP + BOTTOM + 60 || width < x0 + 120) return scene

  // Header: kept in its own group, added last, so it can stay on top while the tracks scroll.
  const head = el('g', { 'data-sticky': '' })
  el('rect', { x: 0, y: 0, width, height: TOP - 2, fill: theme.bg }, head)

  // Gutter header: the chromosome (the window ends are printed on the ruler, in full).
  const size = full ? `${length.toLocaleString('en-US')} bp` : `${Math.round(span).toLocaleString('en-US')} bp window`
  if (narrow) {
    text(head, `${genome.name} · ${size}`, x0 + w / 2, 30, { 'font-size': 12, 'font-weight': 600, fill: theme.fg, 'text-anchor': 'middle' }) // between minimap and ruler
  } else {
    text(head, genome.name, 12, 22, { 'font-size': 15, 'font-weight': 600, fill: theme.fg })
    text(head, size, 12, 40, { 'font-size': 11, fill: theme.muted })
  }

  // Minimap strip: whole genome with the window as a box (zoomed only).
  if (!full) {
    const my = 10
    const mh = 8
    scene.minimap = { x: x0, y: my, w, h: mh }
    el('rect', { x: x0, y: my, width: w, height: mh, fill: theme.bg, stroke: theme.muted, 'stroke-width': 1 }, head)
    const a = (vs / length) * w
    const b = ((vs + span) / length) * w
    const box = (from, to) => el('rect', { x: x0 + from, y: my, width: Math.max(2, to - from), height: mh, fill: theme.accent, 'fill-opacity': 0.6 }, head)
    if (vs + span <= length) box(a, b)
    else { box(a, w); box(0, ((vs + span - length) / length) * w) }
  }

  // Ruler.
  el('line', { x1: x0, y1: RULER_Y, x2: x0 + w, y2: RULER_Y, stroke: theme.fg, 'stroke-width': 1 }, head)
  const step = niceStep(span)
  const num = (n) => Math.round(n).toLocaleString('en-US')
  // Window ends in full, so the coordinates are always exact, however far you zoom.
  text(head, num(vs + 1), x0, RULER_Y - 14, { 'font-size': 10, 'font-weight': 600, fill: theme.fg, 'text-anchor': 'start' })
  text(head, num(((vs + span - 1) % length) + 1), x0 + w, RULER_Y - 14, { 'font-size': 10, 'font-weight': 600, fill: theme.fg, 'text-anchor': 'end' })
  // Label every `stride`-th major tick, so labels never touch and keep an even rhythm.
  const labelPx = num(Math.min(length, vs + span)).length * 6 * textScale + 14
  const stride = Math.max(1, Math.ceil(labelPx / ((step / span) * w)))
  const majors = []
  for (const t of rulerTicks(length, vs, span)) {
    const x = xOf(t.rel, span, x0, w)
    if (x < x0 - 0.5 || x > x0 + w + 0.5) continue
    el('line', { x1: x, y1: RULER_Y, x2: x, y2: RULER_Y - (t.major ? 8 : 4), stroke: theme.fg, 'stroke-width': t.major ? 1 : 0.6 }, head)
    if (!t.major) continue
    majors.push(x)
    if (Math.round((vs + t.rel) / step) % stride !== 0 || x < x0 + END_LABEL_PAD || x > x0 + w - END_LABEL_PAD) continue
    text(head, num(t.bp), x, RULER_Y - 14, { 'font-size': 10, fill: theme.muted, 'text-anchor': 'middle' })
  }
  // Distance between two neighbouring (major) grid lines, so the grid has a scale.
  if (majors.length >= 2) {
    const [xa, xb] = majors
    const y = RULER_Y + 6
    el('path', { d: `M${xa},${y - 3}V${y + 3}M${xa},${y}H${xb}M${xb},${y - 3}V${y + 3}`, fill: 'none', stroke: theme.muted, 'stroke-width': 1 }, head)
    text(head, formatDist(step), (xa + xb) / 2, y + 12, { 'font-size': 10, fill: theme.muted, 'text-anchor': 'middle' })
  }

  // Bands.
  const { own, marks } = splitMarks(tracks)
  const owners = ringOwners(own)
  const membersOf = (t) => (t.type === 'signal' && t.group ? tracks.filter((m) => m.type === 'signal' && m.group === t.group) : [t])
  const marksOn = (t) => marks.filter((a) => membersOf(t).some((m) => m.id === a.over))
  // Full track names in the gutter, wrapped; a band is never shorter than its label.
  // Overlaid samples get a colour key: a swatch on the first line of each name (exported with the figure).
  const labelLines = (t) => {
    const members = [...membersOf(t), ...marksOn(t)]
    const keyed = members.length > 1
    return members.flatMap((m) => wrapName(m.name, Math.floor((narrow ? (w - 80) / 6.5 : keyed ? 18 : 20) / textScale))
      .map((name, i) => ({ name, keyed, colors: keyed && i === 0 ? (m.strand === 'paired' ? [m.color, m.colorMinus] : [m.color]) : [] })))
  }
  const labels = new Map(owners.map((t) => [t.id, labelLines(t)]))
  // Beside the plot a band must be as tall as its label; above it the label has its own row.
  const minHeights = narrow ? [] : owners.map((t) => (labels.get(t.id).length + (t.type === 'signal' ? 1 : 0)) * 13 * textScale + 4)
  const labelHeights = narrow ? owners.map((t) => labels.get(t.id).length * 13 * textScale + 3) : []
  scene.bands = computeLinearBands(owners, { top: TOP, bottom: height - BOTTOM, minHeights, labelHeights })
  // Bands share the window until they reach their minimum height; past that the
  // scene grows taller than the window and the view scrolls.
  const fullHeight = Math.max(height, Math.ceil((scene.bands.at(-1)?.bottom ?? 0) + BOTTOM))
  scene.height = fullHeight
  scene.plot.bottom = fullHeight - BOTTOM
  background.setAttribute('height', fullHeight)
  const { bandMax, sharedMax } = prepareSignalBands(scene.bands, tracks, data)
  scene.bandMax = bandMax
  const bars = !!ySettings?.bars
  let ys = ySettings || {}
  if (bars && !ys.shared) {
    // Each band is scaled to the window you are looking at, so it follows you along the genome
    // (with Y_HEADROOM to spare), unless the gain is held: `y` holds the fit of the current view,
    // `h` holds the fixed gain, where one read always draws READ_PT high (the file's
    // smallest non-zero score is one read).
    // g = pt of height per unit of density (signal summed per pt); density = value x bp per pt.
    const bpPerPt = span / w
    const locked = new Map()
    for (const b of scene.bands) {
      if (!b.rawScale || b.track.ratio) continue
      const id = b.track.id
      const halfH = (b.bottom - b.top) / (b.mirrored ? 2 : 1)
      const peak = bandMax.get(id) * bpPerPt
      let gain = ys.gain.get(id)
      if (ys.fit && peak > 0) {
        gain = halfH / (peak * Y_HEADROOM)
        if (!full) ys.gain.set(id, gain)
      }
      const unit = ys.unit.get(id)
      if (gain === undefined && ys.readGain && unit) gain = READ_PT * Math.sqrt(2 * Math.PI * BASE_VAR) / unit // peak density of one read = unit / (σ√2π)
      if (gain === undefined) continue // auto
      locked.set(id, halfH / gain / bpPerPt / Y_HEADROOM) // resolveScale puts the headroom back
    }
    ys.fit = false
    ys = { ...ys, locked }
  }

  for (const band of scene.bands) {
    const { track, top, bottom } = band
    const bandG = el('g', {}, g)
    el('rect', { x: x0, y: top, width: w, height: bottom - top, fill: theme.grid }, bandG)
    for (const t of rulerTicks(length, vs, span)) {
      const x = xOf(t.rel, span, x0, w)
      if (x >= x0 - 0.5 && x <= x0 + w + 0.5) el('line', { x1: x, y1: top, x2: x, y2: bottom, stroke: theme.muted, 'stroke-opacity': t.major ? 0.45 : 0.2, 'stroke-width': t.major ? 1.2 : 0.8 }, bandG)
    }
    let rangeLine = null
    if (track.type === 'annotation') {
      drawLinearAnnotation(bandG, band, genome, theme, x0, w)
    } else if (band.rawScale) {
      const scale = resolveScale(band, ys, sharedMax, bandMax)
      band.scale = scale
      applyYMode(band, scale, ys.mode)
      const over = marksOn(track)
      for (const a of over) if (a.marks === 'lines') drawMarks(bandG, a, band, genome, x0, w, 0, theme)
      if (scale.lo < 0) el('line', { x1: x0, y1: zeroLineY(band, scale), x2: x0 + w, y2: zeroLineY(band, scale), stroke: theme.muted, 'stroke-width': 0.5, 'stroke-dasharray': '2 2' }, bandG)
      const multi = band.members.length > 1
      for (const [bins, color] of band.layers) {
        if (bars) el('path', { d: signalPathLinear(bins, band, vs, span, scale, x0, w), fill: color, 'fill-opacity': multi ? 0.55 : 1 }, bandG) // 1 pt bars; overlaid samples stay see-through
        else el('path', { d: signalPathLinear(bins, band, vs, span, scale, x0, w), fill: color, 'fill-opacity': multi ? 0.5 : 0.75, stroke: color, 'stroke-width': 0.5, 'stroke-linejoin': 'round' }, bandG)
      }
      let offset = 1
      for (const a of over) if (a.marks === 'top') offset += drawMarks(bandG, a, band, genome, x0, w, offset, theme) + 1
      for (const a of over) if (a.marks === 'hover') drawHoverMarks(bandG, a, band, genome, x0, w, theme)
      for (const a of over) if (a.marks === 'signal') drawSignalMarks(bandG, a, band, genome, x0, w, theme)
      for (const a of over) if (a.marks === 'lines' && !a.motif) offset += drawLineNames(bandG, a, band, genome, theme, x0, w, offset)
      rangeLine = `${fmtVal(scale.lo)}…${fmtVal(scale.hi)}${Y_MODE_LABELS[ys.mode] && !track.ratio ? ` ${Y_MODE_LABELS[ys.mode]}` : ''}`
      if (track.ratio) {
        text(bandG, '▲', x0 + 5, top + 12, { 'font-size': 9, fill: track.color })
        text(bandG, '▼', x0 + 5, bottom - 5, { 'font-size': 9, fill: track.colorMinus })
      }
      const paired = band.members.find((m) => m.track.strand === 'paired')
      if (paired) {
        text(bandG, '+', x0 + 5, top + 12, { 'font-size': 12, 'font-weight': 700, fill: paired.track.color })
        text(bandG, '−', x0 + 5, bottom - 5, { 'font-size': 12, 'font-weight': 700, fill: paired.track.colorMinus })
      }
    }
    const names = labels.get(track.id)
    const label = ({ name, colors }, tx, sx, y, attrs) => {
      colors.forEach((fill, i) => el('rect', { x: sx + (i * 10) / colors.length, y: y - 9, width: 10 / colors.length, height: 10, fill, 'data-swatch': '' }, g))
      text(g, name, tx, y, { 'font-size': 11, fill: theme.fg, ...attrs })
    }
    if (narrow) {
      const first = top - 4 - (names.length - 1) * 13 * textScale
      names.forEach((n, i) => label(n, x0 + (n.keyed ? 14 : 0), x0, first + i * 13 * textScale, {}))
      if (rangeLine) text(g, rangeLine, x0 + w, top - 4, { 'font-size': 10, fill: theme.muted, 'text-anchor': 'end' })
    } else {
      names.forEach((n, i) => label(n, x0 - 8 - (n.keyed ? 14 : 0), x0 - 18, top + 12 + i * 13 * textScale, { 'text-anchor': 'end' }))
      if (rangeLine) text(g, rangeLine, x0 - 8, top + 12 + names.length * 13 * textScale, { 'font-size': 10, fill: theme.muted, 'text-anchor': 'end' })
    }
  }

  // bp 1 line across everything, drawn last so it stays visible.
  const originRel = (length - vs) % length
  if (originRel < span) {
    const x = xOf(originRel, span, x0, w)
    const line = (y1, y2, parent) => el('line', { x1: x, y1, x2: x, y2, stroke: theme.accent, 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }, parent)
    line(TOP - 2, fullHeight - BOTTOM, g)
    line(RULER_Y - 20, TOP - 2, head)
    text(head, 'bp 1', x + 4, RULER_Y - 24, { 'font-size': 10, 'font-weight': 600, fill: theme.accent })
  }
  g.appendChild(head)
  return scene
}

// Features of an annotation track drawn on a signal band: full-height lines, or marks in a row
// along the top (a triangle for a short feature such as a motif hit, a bar for a wide one).
// A feature's name, centred at y, if it fits within the feature.
function markName(parent, f, seg, span, theme, x0, w, y, band) {
  const xa = xOf(seg.rel0, span, x0, w)
  const xb = xOf(seg.rel1, span, x0, w)
  if (f.name.length * 10 * textScale * 0.58 + 6 > xb - xa || y + 6 * textScale > band.bottom) return
  text(parent, f.name, (xa + xb) / 2, y, { 'font-size': 10, ...haloLabel(theme), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'data-mark-name': '' })
}

// Names for features drawn as lines, one row per lane. Drawn after the signal, so they stay readable.
function drawLineNames(parent, track, band, genome, theme, x0, w, offset) {
  const { start: vs, span } = genome.view
  const rowH = 12 * textScale
  for (const f of track.features) {
    for (const seg of visibleSegments(f, genome.length, vs, span)) markName(parent, f, seg, span, theme, x0, w, band.top + offset + ((f.lane ?? 0) + 0.5) * rowH, band)
  }
  return (track.laneCount || 1) * rowH
}

// Returns the height it used, so the next track's marks go below it. Top marks of named
// features (not motif hits) get a row per lane, with the name under the bar.
function drawMarks(parent, track, band, genome, x0, w, offset, theme) {
  const { start: vs, span } = genome.view
  const lines = track.marks === 'lines'
  const style = markStyle(lines ? track.markIntensity : track.markSize)
  const lineW = track.motif ? track.markWidth ?? 1.2 : 1.2
  const y = band.top + offset
  const h = Math.min(6 * style.scale, band.bottom - band.top)
  const half = 3.5 * Math.sqrt(style.scale)
  const named = !lines && !track.motif
  const rowH = (h * 2) / 3 + 12 * textScale
  let thin = ''
  let wide = ''
  for (const f of track.features) {
    for (const seg of visibleSegments(f, genome.length, vs, span)) {
      const xa = xOf(seg.rel0, span, x0, w)
      const xb = xOf(seg.rel1, span, x0, w)
      const c = (xa + xb) / 2
      const fy = named ? y + (f.lane ?? 0) * rowH : y
      if (!lines && fy + h > band.bottom) continue
      if (xb - xa >= (lines ? Math.max(6, lineW) : 6)) wide += lines ? `M${xa},${band.top}H${xb}V${band.bottom}H${xa}Z` : `M${xa},${fy}H${xb}V${fy + (h * 2) / 3}H${xa}Z`
      else thin += lines ? `M${c - lineW / 2},${band.top}h${lineW}V${band.bottom}h${-lineW}Z` : `M${c - half},${fy}h${2 * half}L${c},${fy + h}Z`
      if (named) markName(parent, f, seg, span, theme, x0, w, fy + (h * 2) / 3 + 6 * textScale, band)
    }
  }
  const attrs = { fill: track.color, 'data-marks': track.marks }
  if (thin) el('path', { d: thin, ...attrs, 'fill-opacity': lines ? style.thin : 1 }, parent)
  if (wide) el('path', { d: wide, ...attrs, 'fill-opacity': lines ? style.wide : 1 }, parent)
  return named ? (track.laneCount || 1) * rowH : h
}

// Motif hits as triangles with their tip on the signal; kept inside the band at the peaks.
function drawHoverMarks(parent, track, band, genome, x0, w, theme) {
  const { scale } = markStyle(track.hoverSize)
  const h = Math.min(7 * scale, (band.bottom - band.top) / 2)
  const half = 4 * Math.sqrt(scale)
  let d = ''
  for (const { rel, value, dir } of signalMarkPoints(track, band, genome)) {
    const x = xOf(rel, genome.view.span, x0, w)
    let tip = yOf(band, band.scale, value) - dir
    tip = dir > 0 ? Math.max(tip, band.top + h) : Math.min(tip, band.bottom - h)
    d += `M${x - half},${tip - dir * h}h${2 * half}L${x},${tip}Z`
  }
  if (d) el('path', { d, fill: track.color, stroke: theme.bg, 'stroke-width': 0.6, 'stroke-linejoin': 'round', 'data-marks': 'hover' }, parent)
}

// Motif hits as triangles on a line through the middle of the signal band: down for the plus strand,
// up for the minus strand. At height 0 the tips touch the line; raising it moves plus up and minus down.
function drawSignalMarks(parent, track, band, genome, x0, w, theme) {
  const { start: vs, span } = genome.view
  const mid = (band.top + band.bottom) / 2
  const { scale } = markStyle(track.signalSize)
  const h = Math.min(7 * scale, (band.bottom - band.top) / 2)
  const half = 4 * Math.sqrt(scale)
  const offset = (track.signalHeight ?? 0) * ((band.bottom - band.top) / 2 - h)
  el('line', { x1: x0, y1: mid, x2: x0 + w, y2: mid, stroke: theme.fg, 'stroke-opacity': 0.6, 'stroke-width': 0.8 }, parent)
  let d = ''
  for (const f of track.features) {
    const dir = f.strand === '-' ? -1 : 1
    const c = mid - dir * (offset + h / 2)
    for (const seg of visibleSegments(f, genome.length, vs, span)) {
      const x = xOf((seg.rel0 + seg.rel1) / 2, span, x0, w)
      d += `M${x - half},${c - (dir * h) / 2}h${2 * half}L${x},${c + (dir * h) / 2}Z`
    }
  }
  if (d) el('path', { d, fill: track.color, stroke: theme.bg, 'stroke-width': 0.6, 'stroke-linejoin': 'round', 'data-marks': 'signal' }, parent)
}

function drawLinearAnnotation(parent, band, genome, theme, x0, w) {
  const { track } = band
  const { length, view } = genome
  const { start: vs, span } = view
  const laneH = (band.bottom - band.top) / (track.laneCount || 1)
  const pad = Math.min(1, laneH * 0.1) // thin lanes keep a positive feature height
  const outline = Math.min(0.6, laneH * 0.1)
  band.hits = []
  if (track.motif) el('line', { x1: x0, y1: (band.top + band.bottom) / 2, x2: x0 + w, y2: (band.top + band.bottom) / 2, stroke: theme.muted, 'stroke-width': 0.8 }, parent)
  for (const f of track.features) {
    const top = band.top + (f.lane ?? 0) * laneH + pad
    const bottom = top + laneH - 2 * pad
    for (const seg of visibleSegments(f, length, vs, span)) {
      const strand = f.strand === '+' && !seg.clippedEnd ? '+' : f.strand === '-' && !seg.clippedStart ? '-' : null
      let xa = xOf(seg.rel0, span, x0, w)
      let xb = xOf(seg.rel1, span, x0, w)
      if (track.motif && xb - xa < (track.width ?? 2)) { const c = (xa + xb) / 2; const half = (track.width ?? 2) / 2; xa = c - half; xb = c + half } // keep a few-bp hit visible
      const split = f.exons && xb - xa >= EXON_MIN_PX
      let d = ''
      if (split) {
        const mid = (top + bottom) / 2
        el('line', { x1: xa, y1: mid, x2: xb, y2: mid, stroke: track.color, 'stroke-width': 1 }, parent)
        for (const [start, end] of f.exons) {
          for (const x of visibleSegments({ start, end }, length, vs, span)) {
            const tip = (strand === '+' && end === f.end) || (strand === '-' && start === f.start) ? strand : null
            d += featurePath(xOf(x.rel0, span, x0, w), xOf(x.rel1, span, x0, w), top, bottom, tip)
          }
        }
      } else d = featurePath(xa, xb, top, bottom, strand)
      el('path', { d, fill: track.color, stroke: theme.bg, 'stroke-width': outline }, parent)
      band.hits.push({ feature: f, rel0: seg.rel0, rel1: seg.rel1, inner: top, outer: bottom })
      const fontSize = Math.min(11, (bottom - top) * 0.8)
      if (fontSize >= 6.5 && f.name.length * fontSize * textScale * 0.58 + 6 <= xb - xa && fontSize * textScale <= bottom - top) {
        text(parent, f.name, (xa + xb) / 2, (top + bottom) / 2, { 'font-size': fontSize, ...(split ? haloLabel(theme) : { fill: onColor(track.color) }), 'text-anchor': 'middle', 'dominant-baseline': 'central' })
      }
    }
  }
}
