// src/app.js — state, file loading, render loop, hover/click.
import { BlobFile } from '../vendor/bbi.bundle.js'
import { createGenome, resetView, setView, zoomToRange, bpAtRel, isFullView, zoomAt, panBy, setWrap } from './genome.js'
import {
  PALETTE,
  createSignalTrack,
  createAnnotationTrack,
  addTrack,
  removeTrack,
  setVisibility,
  reorderTrack,
  setColor,
  setYScale,
  setBinCount,
  setTrackProp,
  setOverlay,
  visibleTracksInOrder,
  checkGenomeLengthMismatch,
  fileChrom,
  pairBigWigFiles,
  strandInfo,
  SIGNAL_EXT,
  layoutAnnotation,
  applyUniformColors,
  makeHandle,
  mergeHandles,
  swapHandle,
  splitHandle,
  mergeStrands,
  swapStrands,
  splitStrands,
} from './tracks.js'
import { openBigWig, openBedGraph, getBinnedValues } from './parse-bigwig.js'
import { transformBins, gaussBins } from './signal.js'
import { parseAnnotation, parseGenBank, parseGtfLines, normChrom, compareChroms, rcrsGenesToHs1 } from './parse-annotation.js'
import { drawScene, fmtVal, setTextStyle, setRingWidth } from './draw.js'
import { drawLinear, margins } from './draw-linear.js'
import { TAU } from './render.js'
import { attachZoomPan, attachLinearZoomPan, fracOf, radiusOf } from './interaction.js'
import { attachPinch } from './pinch.js'
import { renderTrackPanel } from './ui.js'
import { withExons } from './exons.js'
import { attachFeedback } from './feedback.js'
import { fetchDemoFiles, DEMOS } from './demo.js'
import { parseLocus } from './locus.js'
import { createRatioTrack, sideBins, pseudocount, ratioBins } from './ratio.js'
import { readText } from './read-text.js'
import { layoutHits, genbankSequence } from './motif.js'
import { createMotifTools } from './motif-tools.js'
import { exportSvg, exportPng, exportHtml, exportName, svgBlob, pngBlob, download } from './export.js'
import { zip, batchName } from './zip.js'
import { createMetagene } from './metagene-ui.js'
import { createCounts } from './counts-ui.js'
import { captureSession, parseSession, applySessionTracks, applySessionView, neededFiles, sameTrack } from './session.js'

const $ = (id) => document.getElementById(id)
const canvasArea = $('canvas-area')
const scroller = $('scroller')
const svg = $('canvas')
const viewport = $('viewport')
const overlay = $('overlay')
const panel = $('track-list')
const errorBanner = $('error-banner')
const tooltip = $('tooltip')
const status = $('status')
const chromSelect = $('chrom')

const ANNOTATION_COLORS = ['#8da0cb', '#fc8d62', '#66c2a5', '#e78ac3', '#a6d854', '#ffd92f']

let genome = null
let genomeDerived = false // length guessed from annotations, replaced by the first bigWig
let trackList = []
let scene = null
let lastAutoBins = 600
let mode = 'linear' // or 'circular'
setWrap(false)
const uniform = { on: false, plus: PALETTE[0], minus: PALETTE[1] } // same colours for all signal tracks
const NT_MAX_SPAN = 4000 // area style: windows up to this many bp show every nucleotide by default
// Global Y controls: shared symmetric max, zoom factor, locked autoscale. `bars` is the default
// style (Gaussian bars); off = area outline. Bars, linear: unit = one read's score per track;
// gain = held pt-per-density (a = fit the current view, f = fixed read height); fit = refit on the next draw.
const ySettings = { mode: 'linear', shared: false, sharedOther: false, sharedLock: null, factor: 1, locked: null, bars: true, readGain: false, unit: new Map(), gain: new Map(), fit: false }
const loneStrand = new Map() // trackId -> { key, side, file } for unpaired strand files, so a later opposite file can join them
const bigWigHandles = new Map() // trackId -> makeHandle(): { chromSizes, single } | { chromSizes, plus, minus }, each side an opened file

// ---- helpers ---------------------------------------------------------------

let errorTimer
// `keep` leaves the message up until the next one (progress of a long job).
function showError(message, keep = false) {
  errorBanner.textContent = message
  errorBanner.style.display = 'block'
  clearTimeout(errorTimer)
  if (!keep) errorTimer = setTimeout(() => { errorBanner.style.display = 'none' }, 6000)
}

function theme() {
  const css = getComputedStyle(document.documentElement)
  const v = (n) => css.getPropertyValue(n).trim()
  return { bg: v('--bg'), fg: v('--fg'), muted: v('--muted'), grid: v('--grid'), accent: v('--accent') }
}

// Real chromosome name in a bigWig that matches the one on screen (chrM == MT == M).
function resolveChrom(chromSizes, name) {
  if (name in chromSizes) return name
  return Object.keys(chromSizes).find((c) => normChrom(c) === normChrom(name)) ?? null
}

const annotationCache = new WeakMap() // track -> { chrom, track }
// Keep features on the displayed chromosome. A single-record file whose name
// matches nothing (GenBank NC_012920 over a chrM bigWig) shows everything; a
// multi-chromosome annotation without this chromosome shows nothing.
const ALL_TRANSCRIPTS_MAX_SPAN = 2e6 // wider windows would need dozens of unreadable rows
function annotationForChrom(track) {
  const mode = track.exons === 'all' && genome.view.span > ALL_TRANSCRIPTS_MAX_SPAN ? 'merged' : track.exons
  const hit = annotationCache.get(track)
  if (hit && hit.chrom === genome.name && hit.mode === mode) return hit.track
  const mine = track.features.filter((f) => normChrom(f.chrom) === normChrom(genome.name))
  const features = mine.length || new Set(track.features.map((f) => f.chrom)).size > 1 ? mine : track.features
  const out = { ...track, features: mode ? withExons(features, mode) : features }
  annotationCache.set(track, { chrom: genome.name, mode, track: out })
  return out
}

function updateChromList() {
  const names = new Set()
  for (const h of bigWigHandles.values()) for (const c of Object.keys(h.chromSizes)) names.add(c)
  // Annotation chromosomes too (hg38 has hundreds of scaffolds: then keep only ones with >= 10 genes).
  const counts = new Map()
  for (const t of trackList) if (t.type === 'annotation') for (const f of t.features) counts.set(f.chrom, (counts.get(f.chrom) ?? 0) + 1)
  const known = new Set([...names].map(normChrom))
  for (const [c, n] of counts) if (!known.has(normChrom(c)) && (counts.size <= 30 || n >= 10)) { names.add(c); known.add(normChrom(c)) }
  chromSelect.replaceChildren(...[...names].sort(compareChroms).map((c) => Object.assign(document.createElement('option'), { value: c, textContent: c })))
  chromSelect.hidden = names.size < 2
  if (genome && names.has(genome.name)) chromSelect.value = genome.name
}

function chromLengthFor(name) {
  for (const h of bigWigHandles.values()) {
    const c = resolveChrom(h.chromSizes, name)
    if (c) return h.chromSizes[c]
  }
  let max = 0
  for (const t of trackList) if (t.type === 'annotation') for (const f of t.features) if (normChrom(f.chrom) === normChrom(name)) max = Math.max(max, f.start, f.end, f.chromLength ?? 0)
  return max
}

// ---- rendering -------------------------------------------------------------

let afterRender = null
let renderGeneration = 0
let pending = false
function requestRender() {
  if (pending) return
  pending = true
  requestAnimationFrame(() => { pending = false; render() })
}

// Length of the plot in pt: the linear width, or the outer ring.
const plotLength = () => (mode === 'linear'
  ? Math.max(50, svg.clientWidth - margins(svg.clientWidth).left - margins(svg.clientWidth).right)
  : TAU * (Math.min(svg.clientWidth, scroller.clientHeight) / 2 - 48))

async function fetchSignal(track, handle, autoBins) {
  const { start: viewStart, span: viewSpan } = genome.view
  // Short windows default to one bin per nucleotide on integer bp edges, so no bin
  // blends two neighbouring bases. A manual bin count (track.binCount) wins.
  const nt = !track.binCount && !ySettings.bars && viewSpan <= NT_MAX_SPAN
  const start = nt ? Math.floor(viewStart) : viewStart
  const span = nt ? Math.ceil(viewStart + viewSpan) - start : viewSpan
  const n = nt ? span : Math.max(1, Math.min(track.binCount || autoBins, Math.ceil(span)))
  const load = ({ handle: reader, chromSizes }) => {
    const chrom = resolveChrom(chromSizes, genome.name)
    if (!chrom) return Promise.resolve(Array.from({ length: n }, (_, i) => ({ start: start + (i * span) / n, end: start + ((i + 1) * span) / n, value: 0 })))
    return getBinnedValues(reader, chrom, start, start + span, n, genome.length, viewSpan <= 2e6)
  }
  const fx = { smoothBp: track.smooth || 0, sharpenUi: track.sharpen || 0, circular: viewSpan >= genome.length }
  // Bars: smoothing is a level (the slider value / 10) applied in screen pixels, not bp.
  const plotLen = plotLength()
  const tf = ySettings.bars
    ? (bins, abs) => gaussBins(bins, { level: Math.round((track.smooth || 0) / 10), ptPerBin: plotLen / bins.length, abs })
    : (bins, abs) => transformBins(bins, { ...fx, abs })
  if (track.strand === 'paired') {
    const [plusBins, minusBins] = await Promise.all([load(handle.plus), load(handle.minus)])
    return { plusBins: tf(plusBins, true), minusBins: tf(minusBins, true) }
  }
  return { bins: tf(await load(handle.single), false) }
}

// log2(treatment / control). Both samples are read on the same bins (a few points wide, or the
// ratio is all noise) and smoothed with the ratio track's own setting before dividing.
async function fetchRatio(track, autoBins) {
  const n = track.binCount || Math.max(50, Math.round(autoBins / (ySettings.bars ? 4 : 2)))
  const handles = [track.ratio.a, track.ratio.b].map((id) => bigWigHandles.get(id))
  const [a, b] = await Promise.all(handles.map(async (handle) => sideBins(
    await fetchSignal({ strand: handle.single ? 'unstranded' : 'paired', binCount: n, smooth: track.smooth, sharpen: 0 }, handle, n),
    track.ratio.side,
  )))
  const units = handles.map((h) => Math.min(...[h.single, h.plus, h.minus].map((o) => o?.unit).filter(Boolean))).filter(Number.isFinite)
  return { bins: ratioBins(a, b, pseudocount(units, a[0].end - a[0].start, a, b)) }
}

async function render() {
  if (!genome) return
  const gen = ++renderGeneration
  const width = svg.clientWidth
  const height = scroller.clientHeight // the window, not the svg: the svg grows when tracks don't fit
  // A ratio track goes when either of its samples does.
  if (trackList.some((t) => t.ratio && !(bigWigHandles.has(t.ratio.a) && bigWigHandles.has(t.ratio.b)))) {
    trackList = trackList.filter((t) => !t.ratio || (bigWigHandles.has(t.ratio.a) && bigWigHandles.has(t.ratio.b)))
    rebuildPanel()
  }
  const { start, span } = genome.view
  const visible = applyUniformColors(visibleTracksInOrder(trackList), uniform)
    .map((t) => {
      if (t.motif) return motifLayout(t)
      return t.type === 'annotation' ? layoutAnnotation(annotationForChrom(t), start, span, genome.length, plotLength()) : t
    })
  const autoBins = mode === 'linear'
    ? Math.max(180, Math.min(4000, Math.round((width - margins(width).left) / (ySettings.bars ? 1 : 2)))) // bars: one bin per pt, smoothed in pt
    : Math.max(180, Math.min(2000, Math.round((TAU * (Math.min(width, height) / 2 - 48)) / 2.5)))
  lastAutoBins = autoBins

  // Fetch everything first, then draw in one go: no half-drawn frames, and a
  // newer render (fast wheel zoom) can supersede this one before any DOM write.
  const data = new Map()
  try {
    await Promise.all(
      visible
        .filter((t) => t.type === 'signal' && (t.ratio || bigWigHandles.has(t.id)))
        .map(async (t) => data.set(t.id, await (t.ratio ? fetchRatio(t, autoBins) : fetchSignal(t, bigWigHandles.get(t.id), autoBins))))
    )
  } catch (err) {
    showError(`Couldn't read signal: ${err.message}`)
    return
  }
  if (gen !== renderGeneration) return

  scene = (mode === 'linear' ? drawLinear : drawScene)(viewport, { width, height, genome, tracks: visible, data, theme: theme(), ySettings })
  svg.style.height = scene.height > height ? `${scene.height}px` : ''
  stickHeader()
  overlay.replaceChildren()
  $('empty').style.display = trackList.length ? 'none' : 'flex'
  const flags = [ySettings.shared && 'same Y axis', (ySettings.locked || ySettings.sharedLock || (!ySettings.shared && ySettings.gain.size)) && 'Y held', ySettings.readGain && 'fixed read height', ySettings.factor !== 1 && `Y ×${ySettings.factor.toFixed(2)}`].filter(Boolean)
  status.textContent = [isFullView(genome) ? '' : `${Math.round(genome.view.span).toLocaleString('en-US')} bp window`, ...flags].filter(Boolean).join(' · ')
  syncGlobals()
  if (afterRender) { const f = afterRender; afterRender = null; f() }
}

// Smoothing as typed: a level in the bar style, bp in the area style. Stored as level x 10 or bp.
const smoothUnit = () => (ySettings.bars ? 'level' : 'bp')
const smoothToNum = (v) => (ySettings.bars ? Math.round(v / 10) : v)
const numToSmooth = (n) => clamp(Math.round(n) * (ySettings.bars ? 10 : 1), 0, 2000)

// Signal tracks ticked in the panel. The global smooth/sharpen controls and the s S k K b B keys
// change these; with none ticked they change every signal track.
const selected = new Set()
function targetSignals() {
  const sig = trackList.filter((t) => t.type === 'signal')
  const picked = sig.filter((t) => selected.has(t.id))
  return picked.length ? picked : sig
}

// Global bar mirrors the signal tracks (first track's value) and the Y settings.
function syncGlobals() {
  const sig = trackList.filter((t) => t.type === 'signal')
  $('globals').hidden = !sig.length
  if (!sig.length) return
  const targets = targetSignals()
  const picked = sig.filter((t) => selected.has(t.id)).length
  $('g-target').textContent = picked ? `${picked} selected` : 'All tracks'
  $('g-select-none').hidden = !picked
  $('g-select-all').hidden = picked === sig.length
  $('g-smooth').value = targets[0].smooth
  const mixed = targets.some((t) => t.smooth !== targets[0].smooth)
  const num = $('g-smooth-n')
  if (document.activeElement !== num) num.value = mixed ? '' : smoothToNum(targets[0].smooth)
  num.placeholder = mixed ? 'mixed' : ''
  $('g-smooth-u').textContent = smoothUnit()
  $('g-bars').setAttribute('aria-pressed', String(ySettings.bars))
  $('g-curve').setAttribute('aria-pressed', String(!ySettings.bars))
  $('g-sharpen').parentElement.hidden = ySettings.bars // sharpen only applies to the area style
  $('g-sharpen').value = targets[0].sharpen
  $('g-sharpen-v').textContent = targets[0].sharpen ? `${targets[0].sharpen}%` : 'off'
  $('g-shared').checked = ySettings.shared
  $('g-lock').checked = ySettings.shared ? !!ySettings.sharedLock : !!ySettings.locked || ySettings.gain.size > 0
  for (const b of $('g-ymode').children) b.setAttribute('aria-pressed', String(b.dataset.ymode === ySettings.mode))
  $('g-uniform').checked = uniform.on
  $('g-plus').value = uniform.plus
  $('g-minus').value = uniform.minus
}

// The linear ruler stays at the top of the window while the tracks scroll under it.
function stickHeader() {
  viewport.querySelector('[data-sticky]')?.setAttribute('transform', `translate(0,${scroller.scrollTop})`)
}
scroller.addEventListener('scroll', () => { stickHeader(); overlay.replaceChildren(); tooltip.style.display = 'none' })

// ---- file loading ----------------------------------------------------------

function addAnnotationTrack(name, features) {
  const count = trackList.filter((t) => t.type === 'annotation').length
  trackList = addTrack(trackList, createAnnotationTrack({ name, features, color: ANNOTATION_COLORS[count % ANNOTATION_COLORS.length] }))
  if (!genome) {
    const first = [...new Set(features.map((f) => f.chrom))].sort(compareChroms)[0] ?? 'genome'
    const len = features.reduce((m, f) => (normChrom(f.chrom) === normChrom(first) ? Math.max(m, f.start, f.end, f.chromLength ?? 0) : m), 1)
    genome = resetView(createGenome(len, first))
    genomeDerived = true
  }
}

// ---- motif finder ----

const MOTIF_COLORS = ['#7b3294', '#008837', '#d95f02', '#1b9e77', '#c51b7d']
const motifTools = createMotifTools({
  addMotif: (motif) => {
    if (!genome) return showError('Load a file or an annotation first.')
    if (trackList.some((t) => t.motif === motif)) return showError(`${motif} is already shown.`)
    addMotifTrack(motif)
    rebuildPanel()
    requestRender()
  },
  // A FASTA or GenBank file can be the first thing loaded: size the view from it.
  addSequences: (map) => {
    if (genome && !genomeDerived) return
    const [name, seq] = [...map][0]
    if (!genome) genome = resetView(createGenome(seq.length, name))
  },
  redraw: () => requestRender(),
  notify: showError,
})

function addMotifTrack(motif) {
  const color = MOTIF_COLORS[trackList.filter((t) => t.motif).length % MOTIF_COLORS.length]
  trackList = addTrack(trackList, { ...createAnnotationTrack({ name: motif, features: [], color }), motif })
}

// Remember how the newest track was made, so a session can ask for it again.
function tagLastTrack(origin) {
  trackList = trackList.map((t, i) => (i === trackList.length - 1 ? { ...t, ...origin } : t))
}

function motifLayout(track) {
  const hits = motifTools.hitsFor(track.motif, genome.name, genomeDerived ? null : genome.length)
  if (!hits) return { ...track, laneCount: 2, features: [] }
  // Forward strand on top in the linear view, outside in the circular one.
  return layoutHits(track, hits, genome.name, { ...genome.view, length: genome.length, plotPx: plotLength(), plusLane: mode === 'linear' ? 0 : 1 })
}

// Keep the DNA of a GenBank record for the motif finder.
function useGenBankSequence(text, features) {
  const seq = genbankSequence(text)
  const name = features[0]?.chrom
  if (seq && name) motifTools.setRecords(new Map([[name, seq]]), { circular: /^LOCUS.*\bcircular\b/m.test(text), label: `${name} (GenBank)` })
}

async function openEntry(entry) {
  const signals = entry.single ? { single: entry.single } : { plus: entry.plus, minus: entry.minus }
  const opened = {}
  for (const [key, file] of Object.entries(signals)) opened[key] = /\.(bedgraph|bdg|bg)(\.gz)?$/i.test(file.name) ? await openBedGraph(file) : await openBigWig(new BlobFile(file))
  // bedGraph has no header sizes: when a genome is already loaded, trust its length over the largest end seen.
  if (genome && !genomeDerived) {
    for (const o of Object.values(opened)) if (o.approxSizes) for (const c of Object.keys(o.chromSizes)) if (normChrom(c) === normChrom(genome.name)) o.chromSizes[c] = Math.max(o.chromSizes[c], genome.length)
  }
  const first = Object.values(opened)[0]
  // Stay on the chromosome on screen if the file has it, and compare lengths on that one.
  const match = fileChrom(first.chromSizes, genome?.name ?? null)
  const chromName = match ?? Object.keys(first.chromSizes)[0]
  const length = first.chromSizes[chromName]
  const absent = match === null && genome && !genomeDerived

  if (!genome || genomeDerived) {
    genome = resetView(createGenome(length, chromName))
    genomeDerived = false
  }
  const count = trackList.filter((t) => t.type === 'signal').length
  const paired = !entry.single
  const track = createSignalTrack({
    name: entry.name,
    files: paired ? { plus: entry.plus.name, minus: entry.minus.name } : { single: entry.single.name },
    strand: paired ? 'paired' : 'unstranded',
    color: PALETTE[count % PALETTE.length],
    colorMinus: PALETTE[(count + 1) % PALETTE.length],
    genomeLength: first.approxSizes || absent ? null : length,
  })
  if (absent) showError(`"${entry.name}" has no data for ${genome.name}; pick another chromosome to see it.`)
  else if (checkGenomeLengthMismatch(track, genome.length)) {
    showError(`"${entry.name}" chromosome length (${length.toLocaleString('en-US')}) differs from the loaded genome (${genome.length.toLocaleString('en-US')}); the tail is clipped or empty.`)
  }
  setHandle(track.id, makeHandle(opened))
  if (paired) shareYForFirstPair()
  trackList = addTrack(trackList, track)
}

function setHandle(id, handle) {
  bigWigHandles.set(id, handle)
  const units = [handle.single, handle.plus, handle.minus].map((o) => o?.unit).filter(Boolean)
  if (units.length) ySettings.unit.set(id, Math.min(...units))
  else ySettings.unit.delete(id)
}

// PRO-seq default: first stranded pair turns on one shared Y range across samples (area style).
// `shared` is the current style's choice, `sharedOther` the other style's.
function shareYForFirstPair() {
  if (!trackList.some((t) => t.strand === 'paired')) ySettings[ySettings.bars ? 'sharedOther' : 'shared'] = true
}

// ---- manual strand merge ----

function mergeAsStrands(plusId, minusId) {
  const [plus, minus] = [plusId, minusId].map((id) => bigWigHandles.get(id))
  const next = plus && minus ? mergeStrands(trackList, plusId, minusId) : trackList
  if (next === trackList) return
  shareYForFirstPair()
  setHandle(plusId, mergeHandles(plus, minus))
  bigWigHandles.delete(minusId)
  loneStrand.delete(plusId) // a later opposite-strand file must not break up a manual merge
  loneStrand.delete(minusId)
  ySettings.gain.clear()
  update(next, { rebuild: true })
}

function swapPair(id) {
  setHandle(id, swapHandle(bigWigHandles.get(id)))
  update(swapStrands(trackList, id), { rebuild: true })
}

function splitPair(id) {
  const [plus, minus] = splitHandle(bigWigHandles.get(id))
  const { trackList: next, minusId } = splitStrands(trackList, id)
  if (minusId == null) return
  setHandle(id, plus)
  setHandle(minusId, minus)
  ySettings.gain.clear()
  update(next, { rebuild: true })
}

async function handleFiles(files) {
  const bigwigs = files.filter((f) => SIGNAL_EXT.test(f.name))
  const annotations = files.filter((f) => /\.(bed|gtf|gff3?|gbk?|gbff|genbank)$/i.test(f.name))
  const known = new Set([...bigwigs, ...annotations])
  const fastas = files.filter((f) => /\.(fa|fasta|fna)(\.gz)?$/i.test(f.name))
  for (const f of fastas) await motifTools.loadFasta(f)
  for (const f of fastas) known.add(f)
  for (const f of files) if (!known.has(f)) showError(`"${f.name}" isn't a signal (.bw/.bedGraph) or annotation (.bed/.gtf/.gff) file.`)

  // An opposite-strand file opened earlier pairs with a new one: pull the old file back in and drop its track.
  for (const f of [...bigwigs]) {
    const info = strandInfo(f)
    if (!info) continue
    for (const [id, p] of loneStrand) {
      if (p.key !== info.key || p.side === info.side || !trackList.some((t) => t.id === id)) continue
      bigwigs.push(p.file)
      bigWigHandles.delete(id)
      trackList = removeTrack(trackList, id)
      loneStrand.delete(id)
    }
  }
  for (const entry of pairBigWigFiles(bigwigs)) {
    try {
      await openEntry(entry)
      const info = entry.single && strandInfo(entry.single)
      if (info) loneStrand.set(trackList[trackList.length - 1].id, { ...info, file: entry.single })
    } catch (err) {
      showError(`Couldn't read "${entry.name}": ${err.message}`)
    }
  }
  for (const file of annotations) {
    try {
      const text = await readText(file, file.name)
      const features = parseAnnotation(text, file.name)
      if (!features.length) throw new Error('no features found')
      addAnnotationTrack(file.name, features)
      tagLastTrack({ file: file.name })
      if (/\.(gb|gbk|gbff|genbank)$/i.test(file.name)) useGenBankSequence(text, features)
    } catch (err) {
      showError(`Couldn't parse "${file.name}": ${err.message}`)
    }
  }
  updateChromList()
  applyPendingSession()
  rebuildPanel()
  requestRender()
}

// Fetch a GenBank record from NCBI: an accession (NC_012920.1) loads directly;
// anything else is a search and the top RefSeq genomes are offered in a picker.
const EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils'
const ncbi = async (path) => {
  const res = await fetch(`${EUTILS}/${path}`)
  if (!res.ok) throw new Error(`NCBI returned ${res.status}`)
  return res
}

function pickRecord(hits) {
  const dlg = $('pick-dialog')
  dlg.replaceChildren(...hits.map((h) => Object.assign(document.createElement('button'), {
    textContent: `${h.caption} · ${h.title} · ${h.slen.toLocaleString('en-US')} bp`,
    onclick: () => dlg.close(h.caption),
  })), Object.assign(document.createElement('button'), { textContent: 'Cancel', onclick: () => dlg.close('') }))
  return new Promise((resolve) => {
    dlg.onclose = () => resolve(dlg.returnValue)
    dlg.returnValue = ''
    dlg.showModal()
  })
}

// Whole-genome annotations by assembly name (same sources as proBrow).
const ENS = 'https://ftp.ensembl.org/pub'
const GENOMES = {
  hg38: ['Human GRCh38 (Ensembl 113)', `${ENS}/release-113/gtf/homo_sapiens/Homo_sapiens.GRCh38.113.gtf.gz`],
  hg19: ['Human GRCh37 (Ensembl 87)', `${ENS}/grch37/release-87/gtf/homo_sapiens/Homo_sapiens.GRCh37.87.gtf.gz`],
  hs1: ['Human T2T CHM13v2 (UCSC ncbiRefSeq)', 'https://hgdownload.soe.ucsc.edu/goldenPath/hs1/bigZips/genes/hs1.ncbiRefSeq.gtf.gz'],
  mm39: ['Mouse GRCm39 (Ensembl 113)', `${ENS}/release-113/gtf/mus_musculus/Mus_musculus.GRCm39.113.gtf.gz`],
  mm10: ['Mouse GRCm38 (Ensembl 102)', `${ENS}/release-102/gtf/mus_musculus/Mus_musculus.GRCm38.102.gtf.gz`],
  canFam6: ['Dog canFam6 / Dog10K_Boxer_Tasha (UCSC ncbiRefSeq)', 'https://hgdownload.soe.ucsc.edu/goldenPath/canFam6/bigZips/genes/ncbiRefSeq.gtf.gz'],
  dm6: ['Drosophila BDGP6 (Ensembl 113)', `${ENS}/release-113/gtf/drosophila_melanogaster/Drosophila_melanogaster.BDGP6.46.113.gtf.gz`],
  ce11: ['C. elegans WBcel235 (Ensembl 113)', `${ENS}/release-113/gtf/caenorhabditis_elegans/Caenorhabditis_elegans.WBcel235.113.gtf.gz`],
  danrer11: ['Zebrafish GRCz11 (Ensembl 113)', `${ENS}/release-113/gtf/danio_rerio/Danio_rerio.GRCz11.113.gtf.gz`],
  sacCer3: ['S. cerevisiae R64-1-1 (Ensembl 113)', `${ENS}/release-113/gtf/saccharomyces_cerevisiae/Saccharomyces_cerevisiae.R64-1-1.113.gtf.gz`],
}
GENOMES.saccer3 = GENOMES.sacCer3
GENOMES.canfam6 = GENOMES.canFam6

// Any other UCSC assembly (rn7, galGal6, …): take its gene GTF if golden path has one.
// Names are case-sensitive there, and the file is not always prefixed with the assembly.
async function ucscGenome(db) {
  if (!/^[a-z]+\d+$/i.test(db)) return null
  const dir = `https://hgdownload.soe.ucsc.edu/goldenPath/${db}/bigZips/genes/`
  for (const file of [`${db}.ncbiRefSeq`, 'ncbiRefSeq', `${db}.refGene`, 'refGene']) {
    const url = `${dir}${file}.gtf.gz`
    if ((await fetch(url, { method: 'HEAD' }).catch(() => null))?.ok) return [`${db} (UCSC)`, url]
  }
  return null
}

// Download (cached in the browser after the first time), gunzip and parse a GTF.
async function loadGenome(label, url) {
  const cache = await globalThis.caches?.open('orbit-annotations').catch(() => null)
  let res = await cache?.match(url)
  if (!res) {
    res = await fetch(url)
    if (!res.ok) throw new Error(`download failed (${res.status})`)
    cache?.put(url, res.clone()).catch(() => {}) // best effort; next load skips the download
  }
  const total = Number(res.headers.get('content-length')) || 0
  let got = 0
  const text = res.body
    .pipeThrough(new TransformStream({ transform(chunk, ctl) { got += chunk.length; ctl.enqueue(chunk) } }))
    .pipeThrough(new DecompressionStream('gzip'))
    .pipeThrough(new TextDecoderStream())
  async function* lines() {
    let tail = ''
    // Not `for await (… of text)`: Safari cannot iterate a stream that way.
    const reader = text.getReader()
    for (let r = await reader.read(); !r.done; r = await reader.read()) {
      const chunk = r.value
      const parts = (tail + chunk).split('\n')
      tail = parts.pop()
      showError(`Reading ${label}… ${(got / 1e6).toFixed(0)}${total ? ` / ${(total / 1e6).toFixed(0)}` : ''} MB`)
      yield* parts
    }
    if (tail) yield tail
  }
  const features = await parseGtfLines(lines())
  if (!features.length) throw new Error('no genes found')
  return features
}

async function fetchAnnotation(name) {
  const q = name ?? prompt('Assembly (hg38, hg19, hs1, mm39, mm10, canFam6, dm6, ce11, danRer11, sacCer3 or another UCSC name), accession (NC_012920.1) or species (Homo sapiens):')?.trim()
  if (!q) return
  try {
    const genomeEntry = GENOMES[q] ?? GENOMES[q.toLowerCase()] ?? await ucscGenome(q)
    if (genomeEntry) {
      const [label, url] = genomeEntry
      showError(`Downloading ${label}…`)
      const features = await loadGenome(label, url)
      let missing = ''
      if (q.toLowerCase() === 'hs1') {
        try {
          const gb = await (await ncbi('efetch.fcgi?db=nuccore&id=NC_012920.1&rettype=gb&retmode=text')).text()
          features.push(...rcrsGenesToHs1(parseGenBank(gb)))
        } catch (err) {
          missing = `, but its mitochondrial genes couldn't be fetched (${err.message})`
        }
      }
      addAnnotationTrack(`${q}.gtf`, features)
      motifTools.setAssembly(q)
      tagLastTrack({ source: q })
      showError(`Loaded ${label}${missing}`)
      updateChromList()
      applyPendingSession()
      rebuildPanel()
      requestRender()
      return
    }
    let id = q
    if (!/^[A-Z]{1,2}_?\d+(\.\d+)?$/i.test(id)) {
      // Every word must appear in the record title, so "homo sapiens" finds the human genome, not hosts' bacteria.
      const words = q.split(/\s+/).map((w) => `${encodeURIComponent(w)}[title]`).join('+AND+')
      const term = `${words}+AND+srcdb_refseq[prop]+AND+biomol_genomic[prop]+AND+complete+genome[title]`
      const ids = (await (await ncbi(`esearch.fcgi?db=nuccore&retmode=json&retmax=10&term=${term}`)).json()).esearchresult?.idlist ?? []
      if (!ids.length) throw new Error(`no RefSeq genome found for "${q}"`)
      const sum = (await (await ncbi(`esummary.fcgi?db=nuccore&retmode=json&id=${ids.join(',')}`)).json()).result
      id = await pickRecord(ids.map((i) => sum[i]))
      if (!id) return
    }
    const text = await (await ncbi(`efetch.fcgi?db=nuccore&id=${encodeURIComponent(id)}&rettype=gbwithparts&retmode=text`)).text()
    const features = parseGenBank(text)
    if (!features.length) throw new Error('no features found')
    addAnnotationTrack(`${features[0].chrom}.gb`, features)
    tagLastTrack({ source: id })
    useGenBankSequence(text, features)
    showError(`Loaded ${text.match(/^DEFINITION\s+(.*)$/m)?.[1] ?? features[0].chrom}`)
    updateChromList()
    applyPendingSession()
    rebuildPanel()
    requestRender()
  } catch (err) {
    showError(`Couldn't fetch annotation: ${err.message}`)
  }
}

// A loaded session stays pending until everything it lists has been opened.
let pendingSession = null
function applyPendingSession() {
  const session = pendingSession
  if (!session) return
  if (session.mode) { const m = session.mode; delete session.mode; setMode(m) } // once
  if (session.uniform) { Object.assign(uniform, session.uniform); delete session.uniform } // once
  if (session.sameY) { setShared(!!session.sameY[ySettings.bars ? 'bars' : 'area']); ySettings.sharedOther = !!session.sameY[ySettings.bars ? 'area' : 'bars']; delete session.sameY } // once
  if (session.yMode) { setYMode(session.yMode); delete session.yMode } // once
  if (session.text) { applyTextStyle(session.text); delete session.text } // once
  if (genome) {
    for (const s of session.tracks) if (s.motif && !trackList.some((t) => sameTrack(s, t))) addMotifTrack(s.motif)
  }
  for (const s of session.tracks) {
    if (!s.ratio || trackList.some((t) => sameTrack(s, t))) continue
    const [ta, tb] = [s.ratio.a, s.ratio.b].map((i) => session.tracks[i] && trackList.find((t) => sameTrack(session.tracks[i], t)))
    if (ta && tb) trackList = addTrack(trackList, createRatioTrack({ a: ta, b: tb, side: s.ratio.side, name: s.name }))
  }
  trackList = applySessionTracks(session, trackList)
  // Back to the saved chromosome, then the saved window.
  const saved = session.genome
  if (genome && saved && genome.name !== saved.name) {
    const length = chromLengthFor(saved.name) || (session.assembly ? saved.length : 0)
    if (length) genome = resetView(createGenome(length, saved.name))
    updateChromList()
  }
  genome = applySessionView(session, genome)
  if (genome && saved && chromSelect.value !== genome.name) chromSelect.value = genome.name

  const needed = neededFiles(session, trackList, motifTools.source()?.fasta)
  $('session-files').replaceChildren(...needed.map(({ label, done }) => Object.assign(document.createElement('li'), { textContent: `${done ? '☑' : '☐'} ${label}` })))
  if (needed.every((f) => f.done) && session.tracks.every((s) => trackList.some((t) => sameTrack(s, t)))) {
    pendingSession = null
    $('session-dialog').close()
  }
}

async function loadSessionFile(file) {
  try {
    const session = parseSession(await file.text())
    pendingSession = null // not until the fetches are done
    if (session.assembly) motifTools.setAssembly(session.assembly)
    for (const s of session.tracks) {
      if (s.source && !trackList.some((t) => sameTrack(s, t))) await fetchAnnotation(s.source)
    }
    pendingSession = session
    applyPendingSession()
    updateChromList()
    rebuildPanel()
    requestRender()
    if (!pendingSession) return showError(`Session "${file.name}" restored.`)
    if (neededFiles(session, trackList, motifTools.source()?.fasta).some((f) => !f.done)) $('session-dialog').showModal()
  } catch (err) {
    showError(`Couldn't read session: ${err.message}`)
  }
}
$('session-choose').addEventListener('click', () => $('file-input').click())
$('session-close').addEventListener('click', () => $('session-dialog').close())

function saveSession() {
  const blob = new Blob([JSON.stringify(captureSession(genome, trackList, mode, uniform, { ...motifTools.source(), text: { ...textStyle }, yMode: ySettings.mode, sameY: { bars: ySettings.bars ? ySettings.shared : ySettings.sharedOther, area: ySettings.bars ? ySettings.sharedOther : ySettings.shared } }), null, 2)], { type: 'application/json' })
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${genome?.name ?? 'orbit'}_session.json` })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

// ---- panel -----------------------------------------------------------------

function update(next, { rebuild = false } = {}) {
  trackList = next
  if (rebuild) rebuildPanel()
  requestRender()
}

function rebuildPanel() {
  renderTrackPanel(panel, trackList, {
    onVisibility: (id, v) => update(setVisibility(trackList, id, v)),
    onColor: (id, c) => update(setColor(trackList, id, c)),
    onRename: (id, name) => update(setTrackProp(trackList, id, { name }), { rebuild: true }),
    onColorMinus: (id, c) => update(trackList.map((t) => (t.id === id ? { ...t, colorMinus: c } : t))),
    onMergeStrands: mergeAsStrands,
    onSwapStrands: swapPair,
    onSplitStrands: splitPair,
    onReorder: (id, order) => update(reorderTrack(trackList, id, order), { rebuild: true }),
    onRemove: (id) => { bigWigHandles.delete(id); update(removeTrack(trackList, id), { rebuild: true }) },
    onSlider: (id, patch) => update(setTrackProp(trackList, id, patch)),
    onYScale: (id, patch, rebuild) => update(setYScale(trackList, id, patch), { rebuild: !!rebuild }),
    onBinCount: (id, n) => update(setBinCount(trackList, id, n)),
    onSmooth: (id, bp) => update(setTrackProp(trackList, id, { smooth: bp })),
    onOver: (id, over) => update(setTrackProp(trackList, id, { over }), { rebuild: true }),
    onMarks: (id, marks) => update(setTrackProp(trackList, id, { marks }), { rebuild: true }),
    onExons: (id, v) => update(setTrackProp(trackList, id, { exons: v }), { rebuild: true }),
    onSharpen: (id, v) => update(setTrackProp(trackList, id, { sharpen: v })),
    smoothUnit,
    smoothToNum,
    numToSmooth,
    isSelected: (id) => selected.has(id),
    onSelect: (id, on) => { if (on) selected.add(id); else selected.delete(id); syncGlobals() },
    uniformColors: () => uniform.on,
    bars: () => ySettings.bars,
    onOverlay: (id, otherId) => {
      const other = trackList.find((t) => t.id === otherId)
      const size = other?.group ? trackList.filter((t) => t.group === other.group).length : 1
      if (other && size >= 2 && !confirm(`${size + 1} overlaid samples on one track can be hard to read — continue?`)) return rebuildPanel()
      update(setOverlay(trackList, id, otherId), { rebuild: true })
    },
  })
}

// ---- hover / click ---------------------------------------------------------

function locate(event) {
  if (!genome || !scene || !scene.bands) return null
  if (mode === 'linear') {
    // Same shape as the circular result: r is the y coordinate, bands carry top/bottom.
    const rect = svg.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const { x0, w, top, bottom } = scene.plot
    const inPlot = x >= x0 && x <= x0 + w && y >= top + scroller.scrollTop && y <= bottom
    const rel = clamp((x - x0) / w, 0, 1) * genome.view.span
    const band = inPlot ? scene.bands.find((b) => y >= b.top && y <= b.bottom) : undefined
    return { r: y, x, rel, bp: bpAtRel(genome, rel), band, inPlot }
  }
  const r = radiusOf(svg, event)
  const rel = fracOf(svg, event) * genome.view.span
  const bp = bpAtRel(genome, rel)
  const band = scene.bands.find((b) => r >= b.innerRadius && r <= b.outerRadius)
  return { r, rel, bp, band }
}

function describe(loc) {
  const { band, rel, bp } = loc
  const pos = `${genome.name}:${Math.floor(bp + 1).toLocaleString('en-US')}`
  if (!band) return { text: pos, feature: null }
  if (band.track.type === 'annotation') {
    const hit = (band.hits || []).find((h) => loc.r >= h.inner && loc.r <= h.outer && rel >= h.rel0 && rel <= h.rel1)
    if (!hit) return { text: `${band.track.name}\n${pos}`, feature: null }
    const f = hit.feature
    if (f.tip) return { text: f.tip, feature: f }
    const len = f.end >= f.start ? f.end - f.start : f.end + genome.length - f.start
    return {
      text: `${f.name}${f.strand ? ` (${f.strand})` : ''}\n${f.start + 1}–${f.end}  ·  ${len.toLocaleString('en-US')} bp${f.type && f.type !== 'feature' ? `\n${f.type}` : ''}`,
      feature: f,
    }
  }
  if (!band.members?.length) return { text: pos, feature: null }
  const lines = band.members.map(({ track, data, raw }) => {
    const d = raw ?? data
    const bins = d.bins || d.plusBins
    const size = bins[0].end - bins[0].start
    // Bins may start before the window (integer-bp snapping), so index from the first bin.
    const i = Math.max(0, Math.min(bins.length - 1, Math.floor((genome.view.start + rel - bins[0].start) / size)))
    const value = d.bins
      ? `${fmtVal(d.bins[i].value)}`
      : `+${fmtVal(Math.abs(d.plusBins[i].value))}  −${fmtVal(Math.abs(d.minusBins[i].value))}`
    return band.members.length > 1 ? `${track.name}: ${value}` : `${track.name}\n${pos}  ·  ${value}`
  })
  return { text: band.members.length > 1 ? `${pos}\n${lines.join('\n')}` : lines[0], feature: null }
}

// Gene (or other feature) covering a position, from any visible annotation track.
function featureAt(bp) {
  for (const t of visibleTracksInOrder(trackList)) {
    if (t.type !== 'annotation' || t.motif) continue
    const hit = annotationForChrom(t).features.find((f) => (f.end >= f.start ? bp >= f.start && bp < f.end : bp >= f.start || bp < f.end))
    if (hit) return hit
  }
  return null
}

svg.addEventListener('pointermove', (event) => {
  const loc = locate(event)
  if (!loc) return
  const f = featureAt(loc.bp)
  $('pos').textContent = `${genome.name}:${Math.floor(loc.bp + 1).toLocaleString('en-US')}${f ? ` · ${f.name}` : ''}`
  const rect = canvasArea.getBoundingClientRect()
  if (mode === 'linear' ? loc.inPlot : loc.r <= scene.rulerR + 6) {
    tooltip.textContent = describe(loc).text
    tooltip.style.display = 'block'
    tooltip.style.left = `${event.clientX - rect.left + 14}px`
    tooltip.style.top = `${event.clientY - rect.top + 14}px`
    // Cursor guide: radial in the circle, vertical in the linear view.
    const a = (loc.rel / genome.view.span) * TAU - Math.PI / 2
    const line = overlay.firstChild || overlay.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'line'))
    const [x1, y1, x2, y2] = mode === 'linear'
      ? [loc.x, scene.plot.top + scroller.scrollTop, loc.x, scene.plot.bottom]
      : [scene.cx + scene.minRadius * Math.cos(a), scene.cy + scene.minRadius * Math.sin(a), scene.cx + scene.rulerR * Math.cos(a), scene.cy + scene.rulerR * Math.sin(a)]
    line.setAttribute('x1', x1)
    line.setAttribute('y1', y1)
    line.setAttribute('x2', x2)
    line.setAttribute('y2', y2)
    line.setAttribute('stroke', theme().accent)
    line.setAttribute('stroke-width', 1)
    line.setAttribute('stroke-opacity', 0.6)
  } else {
    tooltip.style.display = 'none'
    overlay.replaceChildren()
  }
})
svg.addEventListener('pointerleave', () => { tooltip.style.display = 'none'; overlay.replaceChildren(); $('pos').textContent = '' })

function onSvgClick(event) {
  const m = scene?.minimap
  if (m && mode === 'linear') {
    // Click on the minimap strip: centre the window on that bp.
    const rect = svg.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top - scroller.scrollTop // the minimap is in the stuck header
    if (x >= m.x && x <= m.x + m.w && y >= m.y - 4 && y <= m.y + m.h + 4) {
      genome = setView(genome, ((x - m.x) / m.w) * genome.length - genome.view.span / 2, genome.view.span)
      return requestRender()
    }
  } else if (m) {
    const rect = svg.getBoundingClientRect()
    const dx = event.clientX - rect.left - m.x
    const dy = event.clientY - rect.top - m.y
    if (Math.hypot(dx, dy) <= m.r + 4) {
      // Click on the minimap: centre the window on that bp.
      const frac = ((((Math.atan2(dy, dx) + Math.PI / 2) / TAU) % 1) + 1) % 1
      genome = setView(genome, frac * genome.length - genome.view.span / 2, genome.view.span)
      return requestRender()
    }
  }
  const loc = locate(event)
  if (!loc || !loc.band) return
  const { feature } = describe(loc)
  if (feature) { genome = zoomToRange(genome, feature.start, feature.end); requestRender() }
}

// ---- search ----------------------------------------------------------------

const searchBox = $('search')
const searchList = $('search-list')
function searchFeatures(q) {
  q = q.toLowerCase()
  const hits = []
  for (const t of trackList) if (t.type === 'annotation' && !t.motif) for (const f of t.features) {
    const n = f.name.toLowerCase()
    if (n.startsWith(q)) hits.push([0, f])
    else if (n.includes(q)) hits.push([1, f])
  }
  return hits.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length).slice(0, 20).map((h) => h[1])
}

function goToFeature(f, pad) {
  showRegion(f, pad)
  requestRender()
}

function showRegion(f, pad) {
  const chrom = [...chromSelect.options].find((o) => normChrom(o.value) === normChrom(f.chrom))?.value ?? f.chrom
  if (!genome || genome.name !== chrom) {
    genome = resetView(createGenome(chromLengthFor(chrom) || f.chromLength || Math.max(f.start, f.end), chrom))
    chromSelect.value = chrom
  }
  genome = zoomToRange(genome, f.start, f.end, pad)
}

// Typed text -> { chrom, start, end }: coordinates, else the best matching feature; null if neither.
function findRegion(text, { exactName = false } = {}) {
  const chroms = [...chromSelect.options].map((o) => o.value)
  if (genome && !chroms.includes(genome.name)) chroms.push(genome.name)
  const locus = genome && parseLocus(text, chroms, genome.name)
  if (locus) {
    const length = chromLengthFor(locus.chrom) || genome.length
    if (locus.start >= length) throw new Error(`${locus.chrom} is only ${length.toLocaleString('en-US')} bp long.`)
    return { ...locus, end: Math.min(locus.end, length), typed: true }
  }
  const q = text.trim().toLowerCase()
  const hits = q ? searchFeatures(q) : []
  return hits.find((x) => x.name.toLowerCase() === q) ?? (exactName ? null : hits[0] ?? null)
}

searchBox.addEventListener('input', () => {
  searchList.replaceChildren(...(searchBox.value.length < 2 ? [] : searchFeatures(searchBox.value)).map((f) =>
    Object.assign(document.createElement('option'), { value: f.name, label: `${f.chrom}:${(f.start + 1).toLocaleString('en-US')}-${f.end.toLocaleString('en-US')}` })))
})
searchBox.addEventListener('change', () => {
  if (!searchBox.value.trim()) return
  let f
  try { f = findRegion(searchBox.value) } catch (err) { return showError(err.message) }
  if (!f) return showError(`No feature matches "${searchBox.value}".`)
  goToFeature(f, f.typed ? 0 : undefined) // typed coordinates are shown exactly, a gene with some room around it
  // Empty the box: re-picking the same name must still fire 'change' (e.g. after switching chromosome).
  searchBox.value = ''
  searchList.replaceChildren()
  searchBox.blur()
})
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && !e.metaKey && !e.ctrlKey) { e.preventDefault(); searchBox.focus() }
})

// ---- wiring ----------------------------------------------------------------

canvasArea.addEventListener('dragover', (e) => { e.preventDefault(); canvasArea.classList.add('dragover') })
canvasArea.addEventListener('dragleave', () => canvasArea.classList.remove('dragover'))
canvasArea.addEventListener('drop', (e) => {
  e.preventDefault()
  canvasArea.classList.remove('dragover')
  handleFiles([...e.dataTransfer.files])
})
$('open-files').addEventListener('click', () => $('file-input').click())
$('file-input').addEventListener('change', (e) => { handleFiles([...e.target.files]); e.target.value = '' })
$('fetch-annotation').addEventListener('click', () => fetchAnnotation())
$('save-session').addEventListener('click', () => genome && saveSession())
$('load-session').addEventListener('click', () => $('session-input').click())
$('session-input').addEventListener('change', (e) => { if (e.target.files[0]) loadSessionFile(e.target.files[0]); e.target.value = '' })
$('reset-zoom').addEventListener('click', () => { if (genome) { genome = resetView(genome); requestRender() } })
chromSelect.addEventListener('change', () => {
  genome = resetView(createGenome(chromLengthFor(chromSelect.value) || genome.length, chromSelect.value))
  requestRender()
})
// Header menus: a button followed by its list. One open at a time; any other click or Escape closes.
const menus = [...document.querySelectorAll('.menu')].map((m) => [m.firstElementChild, m.lastElementChild])
const closeMenus = (except) => {
  for (const [button, list] of menus) {
    if (list === except) continue
    list.hidden = true
    button.setAttribute('aria-expanded', 'false')
  }
}
for (const [button, list] of menus) {
  button.addEventListener('click', (e) => {
    e.stopPropagation()
    closeMenus(list)
    list.hidden = !list.hidden
    button.setAttribute('aria-expanded', String(!list.hidden))
  })
}
document.addEventListener('click', () => closeMenus())
document.addEventListener('keydown', (e) => e.key === 'Escape' && closeMenus())
$('tools-menu').addEventListener('click', (e) => {
  const tool = e.target.closest('[data-tool]')?.dataset.tool
  if (tool === 'motif') motifTools.open()
  if (tool === 'ratio') openRatioDialog()
  if (tool === 'metagene') openMetagene()
  if (tool === 'counts') openCounts()
})
const openMetagene = createMetagene({
  samples: () => [...trackList].sort((a, b) => a.order - b.order).filter((t) => t.type === 'signal' && bigWigHandles.has(t.id)).map((t) => ({ id: t.id, name: t.name, visible: t.visible, handle: bigWigHandles.get(t.id) })),
  annotations: () => trackList.filter((t) => t.type === 'annotation' && !t.motif),
  chromosome: () => genome?.name,
  theme,
  notify: showError,
})
const openCounts = createCounts({
  samples: () => [...trackList].sort((a, b) => a.order - b.order).filter((t) => t.type === 'signal' && bigWigHandles.has(t.id)).map((t) => ({ id: t.id, name: t.name, visible: t.visible, handle: bigWigHandles.get(t.id) })),
  annotations: () => trackList.filter((t) => t.type === 'annotation' && !t.motif),
  chromosome: () => genome?.name,
  notify: showError,
})
function openRatioDialog() {
  const samples = trackList.filter((t) => t.type === 'signal' && bigWigHandles.has(t.id))
  if (samples.length < 2) return showError('Open two signal samples first (treatment and control).')
  for (const [id, pick] of [['ratio-a', samples[1]], ['ratio-b', samples[0]]]) {
    $(id).replaceChildren(...samples.map((t) => new Option(t.name, t.id, false, t === pick)))
  }
  const dialog = $('ratio-dialog')
  dialog.returnValue = ''
  dialog.onclose = () => {
    if (dialog.returnValue !== 'ok') return
    const [a, b] = ['ratio-a', 'ratio-b'].map((id) => samples.find((t) => t.id === Number($(id).value)))
    if (a === b) return showError('Pick two different samples.')
    update(addTrack(trackList, createRatioTrack({ a, b, side: $('ratio-side').value })), { rebuild: true })
  }
  dialog.showModal()
}
$('export-menu').addEventListener('click', (e) => {
  const kind = e.target.closest('[data-export]')?.dataset.export
  if (!kind || !genome) return
  if (kind === 'batch') return openBatchDialog()
  const ext = kind.startsWith('png') ? 'png' : kind
  const dialog = $('export-dialog')
  const input = $('export-name')
  input.value = ''
  input.placeholder = `${genome.name}_orbit`
  $('export-ext').textContent = `.${ext}`
  dialog.returnValue = '' // Escape leaves it empty, which cancels
  dialog.onclose = () => {
    if (dialog.returnValue !== 'ok') return
    const name = exportName(input.value, ext, input.placeholder)
    if (kind === 'svg') exportSvg(svg, name)
    else if (kind === 'html') exportHtml(svg, name)
    else exportPng(svg, name, kind === 'png-hi' ? 6 : 3).catch((err) => showError(err.message))
  }
  dialog.showModal()
})
// One figure per line (a gene or chr:start-end), with the current tracks and settings, in one zip.
function openBatchDialog() {
  $('batch-status').textContent = ''
  $('batch-dialog').showModal()
}
let batchRun = 0
async function runBatch() {
  const lines = $('batch-list').value.split('\n').map((l) => l.trim()).filter(Boolean)
  const note = (msg) => { $('batch-status').textContent = msg }
  if (!lines.length) return note('Type at least one gene or region.')
  // Check the whole list first, so a typo on line 19 is reported before anything is drawn.
  const regions = []
  const bad = []
  for (const line of lines) {
    try {
      const f = findRegion(line, { exactName: true })
      if (f) regions.push({ line, f })
      else bad.push(line)
    } catch { bad.push(line) }
  }
  if (bad.length) return note(`Not found, nothing exported: ${bad.join(', ')}`)
  const kind = $('batch-format').value
  const pad = clamp(Number($('batch-pad').value) || 0, 0, 500) / 100
  const run = ++batchRun
  const before = genome
  $('batch-go').disabled = true
  const files = []
  try {
    for (const [i, { line, f }] of regions.entries()) {
      note(`Drawing ${i + 1} of ${regions.length}: ${line}`)
      showRegion(f, f.typed ? 0 : pad)
      await render()
      if (run !== batchRun) return
      const blob = kind === 'svg' ? svgBlob(svg) : await pngBlob(svg, 3)
      files.push({ name: batchName(i, regions.length, line, kind), data: new Uint8Array(await blob.arrayBuffer()) })
    }
    download(zip(files), 'orbit_figures.zip')
    note(`Done: ${files.length} ${files.length === 1 ? 'figure' : 'figures'} in orbit_figures.zip`)
  } catch (err) {
    note(`Export failed: ${err.message}`)
  } finally {
    genome = before
    if (genome) chromSelect.value = genome.name
    $('batch-go').disabled = false
    requestRender()
  }
}
$('batch-go').addEventListener('click', runBatch)
$('batch-close').addEventListener('click', () => $('batch-dialog').close())
$('batch-dialog').addEventListener('close', () => { batchRun++ }) // closing cancels a running export
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
function patchSignals(fn) {
  const ids = new Set(targetSignals().map((t) => t.id))
  update(trackList.map((t) => (ids.has(t.id) ? { ...t, ...fn(t) } : t)), { rebuild: true })
}
const stepSmooth = (v, up) => ySettings.bars ? clamp(v + (up ? 10 : -10), 0, 2000) : (up ? clamp(v ? Math.round(v * 1.5) : 50, 0, 2000) : v <= 50 ? 0 : Math.round(v / 1.5))
const helpEl = $('help')
function setMode(next) {
  mode = next
  scene = null
  setWrap(mode === 'circular')
  if (genome) genome = setView(genome, genome.view.start, genome.view.span)
  $('mode-btn').textContent = mode === 'linear' ? 'Circular view' : 'Linear view'
  const label = `Switch to ${mode === 'linear' ? 'circular' : 'linear'} view`
  $('mode-toggle').title = `${label} (V)`
  $('mode-toggle').setAttribute('aria-label', label)
  $('mode-toggle').dataset.mode = mode
  overlay.replaceChildren()
  $('pos').textContent = ''
  requestRender()
}
const setShared = (on) => { ySettings.shared = on; ySettings.sharedLock = null; requestRender() }
const Y_MODES = ['linear', 'sqrt', 'log']
const setYMode = (m) => { ySettings.mode = Y_MODES.includes(m) ? m : 'linear'; requestRender() }
const toggleStyle = () => { ySettings.bars = !ySettings.bars; [ySettings.shared, ySettings.sharedOther] = [ySettings.sharedOther, ySettings.shared]; ySettings.sharedLock = null; ySettings.gain.clear(); rebuildPanel(); requestRender() }
const toggleMode = () => setMode(mode === 'linear' ? 'circular' : 'linear')
$('mode-btn').addEventListener('click', toggleMode)
$('mode-toggle').addEventListener('click', toggleMode)
const KEYS = {
  v: toggleMode,
  r: () => { genome = resetView(genome); ySettings.gain.clear(); requestRender() },
  t: toggleStyle,
  l: () => setYMode(Y_MODES[(Y_MODES.indexOf(ySettings.mode) + 1) % 3]),
  h: () => { if (ySettings.bars && mode === 'linear') { ySettings.readGain = !ySettings.readGain; ySettings.gain.clear(); requestRender() } }, // fixed read height
  '[': () => { ySettings.factor = clamp(ySettings.factor / 1.25, 0.1, 10); requestRender() },
  ']': () => { ySettings.factor = clamp(ySettings.factor * 1.25, 0.1, 10); requestRender() },
  y: () => {
    ySettings.locked = null
    ySettings.gain.clear()
    if (ySettings.shared) { // hold the one common range
      ySettings.sharedLock = null
      afterRender = () => { ySettings.sharedLock = Math.max(0, ...scene.bandMax.values()) || null; requestRender() }
      requestRender()
      return
    }
    if (ySettings.bars && mode === 'linear') { ySettings.fit = true; requestRender(); return } // refit on the next draw
    afterRender = () => { ySettings.locked = new Map(scene.bandMax); requestRender() }
    requestRender()
  },
  // Zoom and pan in fixed steps around the view centre.
  '+': () => (genome = zoomAt(genome, 0.8, 0.5), requestRender()),
  '=': () => KEYS['+'](),
  '-': () => (genome = zoomAt(genome, 1.25, 0.5), requestRender()),
  z: () => KEYS['+'](), // left-hand zoom
  x: () => KEYS['-'](),
  ArrowRight: (e) => (genome = panBy(genome, genome.view.span * (e.shiftKey ? 0.5 : 0.125)), requestRender()),
  ArrowLeft: (e) => (genome = panBy(genome, -genome.view.span * (e.shiftKey ? 0.5 : 0.125)), requestRender()),
  ArrowUp: () => KEYS[']'](),
  ArrowDown: () => KEYS['['](),
  Y: () => { ySettings.sharedLock = null; ySettings.locked = null; ySettings.gain.clear(); requestRender() },
  p: () => setShared(!ySettings.shared),
  s: () => patchSignals((t) => ({ smooth: stepSmooth(t.smooth, false) })),
  S: () => patchSignals((t) => ({ smooth: stepSmooth(t.smooth, true) })),
  k: () => { if (!ySettings.bars) patchSignals((t) => ({ sharpen: clamp(t.sharpen - 10, 0, 100) })) },
  K: () => { if (!ySettings.bars) patchSignals((t) => ({ sharpen: clamp(t.sharpen + 10, 0, 100) })) },
  b: () => patchSignals((t) => ({ binCount: clamp(Math.round((t.binCount || lastAutoBins) / 1.5), 50, 5000) })),
  B: () => patchSignals((t) => ({ binCount: clamp(Math.round((t.binCount || lastAutoBins) * 1.5), 50, 5000) })),
  '?': () => { helpEl.hidden = !helpEl.hidden },
  Escape: () => { helpEl.hidden = true },
}
document.addEventListener('keydown', (e) => {
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || e.metaKey || e.ctrlKey || e.altKey) return
  const key = e.key.length === 1 && e.key.toLowerCase() === 'r' ? 'r' : e.key
  if (!KEYS[key] || (!genome && key !== '?' && key !== 'Escape')) return
  e.preventDefault() // arrows and +/- would otherwise scroll or zoom the page
  KEYS[key](e)
})
// Global bar: sliders apply to every signal track; rebuild the panel only when released.
const setAllSignals = (patch, rebuild) => {
  const ids = new Set(targetSignals().map((t) => t.id))
  update(trackList.map((t) => (ids.has(t.id) ? { ...t, ...patch } : t)), { rebuild })
}
$('g-smooth-n').addEventListener('change', (e) => {
  if (e.target.value !== '') setAllSignals({ smooth: numToSmooth(Number(e.target.value) || 0) }, true)
})
const selectSignals = (on) => {
  selected.clear()
  if (on) for (const t of trackList) if (t.type === 'signal') selected.add(t.id)
  rebuildPanel()
  syncGlobals()
}
$('g-select-all').addEventListener('click', () => selectSignals(true))
$('g-select-none').addEventListener('click', () => selectSignals(false))
for (const [id, key] of [['g-smooth', 'smooth'], ['g-sharpen', 'sharpen']]) {
  $(id).addEventListener('input', (e) => setAllSignals({ [key]: Number(e.target.value) }, false))
  $(id).addEventListener('change', rebuildPanel)
}
$('g-uniform').addEventListener('change', (e) => { uniform.on = e.target.checked; rebuildPanel(); requestRender() })
for (const side of ['plus', 'minus']) {
  $(`g-${side}`).addEventListener('input', (e) => {
    const wasOn = uniform.on
    Object.assign(uniform, { [side]: e.target.value, on: true }) // picking a colour turns it on
    if (!wasOn) rebuildPanel()
    requestRender()
  })
}
$('g-shared').addEventListener('change', (e) => setShared(e.target.checked))
$('g-bars').addEventListener('click', () => { if (!ySettings.bars) toggleStyle() })
$('g-curve').addEventListener('click', () => { if (ySettings.bars) toggleStyle() })
$('g-ymode').addEventListener('click', (e) => e.target.dataset.ymode && setYMode(e.target.dataset.ymode))
$('g-lock').addEventListener('change', (e) => (e.target.checked ? KEYS.y() : KEYS.Y()))
$('g-ydown').addEventListener('click', KEYS['['])
$('g-yup').addEventListener('click', KEYS[']'])
attachFeedback($('feature-btn'), $('feature-dialog'))
$('help-btn').addEventListener('click', () => { helpEl.hidden = !helpEl.hidden })
$('help-close').addEventListener('click', () => { helpEl.hidden = true })
new ResizeObserver(requestRender).observe(canvasArea)

// Figure font and text size, remembered in this browser and in sessions.
const textStyle = { font: '', size: 'normal' }
// A font that is not installed measures the same as both fallbacks.
function fontAvailable(name) {
  const ctx = document.createElement('canvas').getContext('2d')
  const width = (font) => ((ctx.font = `40px ${font}`), ctx.measureText('mmmwwwiiil1234567890').width)
  return ['monospace', 'serif'].some((base) => width(`"${name}", ${base}`) !== width(base))
}
function applyTextStyle(next) {
  Object.assign(textStyle, next)
  setTextStyle(textStyle)
  const select = $('font-select')
  if (textStyle.font && ![...select.options].some((o) => o.value === textStyle.font)) {
    select.add(new Option(textStyle.font, textStyle.font), select.options.length - 1)
  }
  select.value = textStyle.font
  $('size-select').value = textStyle.size
  try { localStorage.setItem('orbit-text', JSON.stringify(textStyle)) } catch {}
  requestRender()
}
$('text-settings').addEventListener('click', (e) => e.stopPropagation()) // using a list must not close the menu
$('font-select').addEventListener('change', (e) => {
  if (e.target.value !== 'other') return applyTextStyle({ font: e.target.value })
  const name = prompt('Name of a font installed on your computer (e.g. Palatino):')?.replace(/["\\]/g, '').trim()
  if (name && !fontAvailable(name)) showError(`"${name}" doesn't seem to be installed; a substitute is shown.`)
  applyTextStyle({ font: name || textStyle.font })
})
$('size-select').addEventListener('change', (e) => applyTextStyle({ size: e.target.value }))
try { applyTextStyle(JSON.parse(localStorage.getItem('orbit-text')) ?? {}) } catch {}

// Light / dark: follows the system until the button is clicked; index.html sets the initial value.
function showTheme(name) {
  document.documentElement.dataset.theme = name
  $('theme-btn').textContent = name === 'dark' ? 'Light mode' : 'Dark mode'
  requestRender() // the SVG takes its colours from the CSS variables at draw time
}
$('theme-btn').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
  try { localStorage.setItem('orbit-theme', next) } catch {}
  showTheme(next)
})
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  let saved
  try { saved = localStorage.getItem('orbit-theme') } catch {}
  if (!saved) showTheme(e.matches ? 'dark' : 'light')
})
showTheme(document.documentElement.dataset.theme)

// getGenome is a getter: handlers are attached once, before any file loads.
// Each attach is active only in its own mode (getGenome returns null otherwise).
// The full linear view has no rotation, so it always starts at bp 1.
const setGenome = (next) => { genome = next; requestRender() }
// Before the drag handlers, so a second finger can take over from them.
attachPinch(svg, ({ factor, x, y, dx }) => {
  if (!genome) return
  if (mode === 'circular') return setGenome(zoomAt(genome, factor, fracOf(svg, { clientX: x, clientY: y })))
  const plot = scene?.plot
  if (!plot) return
  const frac = Math.min(1, Math.max(0, (x - svg.getBoundingClientRect().left - plot.x0) / plot.w))
  const moved = panBy(genome, -(dx / plot.w) * genome.view.span)
  setGenome(zoomAt(moved, factor, frac))
})
attachZoomPan(svg, () => (mode === 'circular' ? genome : null), setGenome, onSvgClick, $('selection'), () => scene && { inner: scene.minRadius, outer: scene.rulerR })
attachLinearZoomPan(svg, () => (mode === 'linear' ? genome : null), () => scene?.plot, setGenome, onSvgClick, () => ySettings.bars, $('selection'))
rebuildPanel()

// Test/debug hook.
// Ring width is a per-browser preference, like the text settings.
function applyRingWidth(name) {
  $('ring-select').value = name
  setRingWidth($('ring-select').value)
  requestRender()
}
$('ring-select').addEventListener('change', (e) => {
  applyRingWidth(e.target.value)
  try { localStorage.setItem('orbit-rings', e.target.value) } catch {}
})
try { const saved = localStorage.getItem('orbit-rings'); if (saved) applyRingWidth(saved) } catch {}

// Demo data: the button on the empty screen, or a link ending in ?demo (the chr12 stretch) or ?demo=chrM.
async function loadDemo(set = 'locus') {
  const button = $('load-demo')
  if (button.disabled) return
  button.disabled = true
  try {
    await handleFiles(await fetchDemoFiles(set))
    if (DEMOS[set]?.start) {
      for (const t of trackList) { const [, color, minus] = DEMOS[set].colors.find(([key]) => t.name.includes(key)) ?? []; if (color) Object.assign(t, { color, colorMinus: minus ?? t.colorMinus }) }
      goToFeature(findRegion(DEMOS[set].start))
    } else {
      uniform.on = true // plus and minus get the same colours in both samples
      setShared(true) // control and heat shock on one Y scale, so heights compare
    }
    rebuildPanel()
  } catch (err) {
    showError(`Couldn't load the demo data (${err.message})`)
  } finally {
    button.disabled = false
  }
}
$('load-demo').addEventListener('click', () => loadDemo())
for (const b of document.querySelectorAll('[data-demo]')) b.addEventListener('click', () => {
  // A demo is a fresh start: reload the page on it, after asking if there is work on screen.
  if (trackList.length && !confirm('Replace the current tracks with the demo data? Unsaved settings are lost.')) return
  location.search = b.dataset.demo === 'locus' ? '?demo' : '?demo=chrM'
})
$('load-demo-chrM').addEventListener('click', () => loadDemo('chrM'))
{ const q = new URLSearchParams(location.search); if (q.has('demo')) loadDemo(q.get('demo') || 'locus') }

window.orbit = { get genome() { return genome }, get tracks() { return trackList }, handleFiles }

// Narrow screens: the header menu and the track panel open on demand.
$('menu-btn').addEventListener('click', () => document.querySelector('header').classList.toggle('open'))
$('tracks-btn').addEventListener('click', () => document.body.classList.toggle('tracks-open'))

// Offline support and "Install app"; see sw.js.
navigator.serviceWorker?.register('sw.js').catch(() => {})
