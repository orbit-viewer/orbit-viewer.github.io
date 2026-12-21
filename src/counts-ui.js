// src/counts-ui.js — the "Signal per gene" dialog: options, progress, preview, CSV.
import { countRegions, toCsv } from './counts.js'
import { getBinnedValues } from './parse-bigwig.js'
import { normChrom } from './parse-annotation.js'
import { download } from './export.js'
import { tickedSamples } from './metagene-ui.js'
import { wireChromPick } from './chrom-pick.js'

const $ = (id) => document.getElementById(id)
const resolve = (sizes, name) => (name in sizes ? name : Object.keys(sizes).find((c) => normChrom(c) === normChrom(name)) ?? null)

// ctx: same as the metagene dialog.
export function createCounts(ctx) {
  const dialog = $('counts-dialog')
  const note = (msg) => { $('counts-status').textContent = msg }
  const choices = new Map()
  let run = 0
  let running = false
  let result = null
  const picked = wireChromPick('counts')

  const canRun = () => { $('counts-go').disabled = running || !tickedSamples(ctx.samples(), choices).length }
  const showTss = () => { for (const e of dialog.querySelectorAll('.counts-tss')) e.hidden = $('counts-mode').value !== 'tss' }
  function listSamples() {
    const samples = ctx.samples()
    const on = new Set(tickedSamples(samples, choices))
    $('counts-samples').replaceChildren(...samples.map((s) => {
      const label = document.createElement('label')
      const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: on.has(s) })
      box.addEventListener('change', () => { choices.set(s.id, box.checked); canRun() })
      label.append(box, s.name)
      return label
    }))
    canRun()
  }

  function preview() {
    const rows = result.series[0].rows.slice().sort((a, b) => b.sense / b.bp - a.sense / a.bp).slice(0, 8)
    const table = $('counts-preview')
    const head = ['gene', 'bp', ...result.series.map((s) => `${s.name}, sense per kb`)]
    table.replaceChildren(Object.assign(document.createElement('caption'), { textContent: `Highest of ${result.series[0].rows.length.toLocaleString('en-US')} genes, by the first sample` }),
      ...[head, ...rows.map((r) => [r.f.name, r.bp.toLocaleString('en-US'), ...result.series.map((s) => { const x = s.rows.find((y) => y.f === r.f); return x ? ((x.sense / x.bp) * 1000).toPrecision(3) : '' })])]
        .map((cells, i) => { const tr = document.createElement('tr'); tr.append(...cells.map((c) => Object.assign(document.createElement(i ? 'td' : 'th'), { textContent: c }))); return tr }))
    table.hidden = false
    $('counts-save').hidden = false
  }

  async function compute() {
    const track = ctx.annotations().find((t) => t.id === Number($('counts-genes').value))
    const samples = tickedSamples(ctx.samples(), choices)
    if (!track || !samples.length) return
    const mode = $('counts-mode').value
    const opt = { up: Math.round(Number($('counts-up').value)), down: Math.round(Number($('counts-down').value)) }
    if (mode === 'tss' && !(opt.up >= 0 && opt.down >= 0 && opt.up + opt.down > 0)) return note('Check the distances.')
    const chroms = picked(ctx.chromosome(), track.features.map((f) => f.chrom))
    if (chroms.missing.length) return note(`No genes on ${chroms.missing.join(', ')} in this annotation.`)
    const minLength = Math.round(Number($('counts-min').value)) || 0
    const list = track.features.filter((f) => f.end - f.start >= minLength && chroms.test(f.chrom))
    if (!list.length) return note('No genes on the chosen chromosomes.')
    const id = ++run
    running = true
    canRun()
    $('counts-preview').hidden = true
    $('counts-save').hidden = true
    const series = []
    try {
      for (const [i, s] of samples.entries()) {
        const rows = await countRegions(list, mode, opt, s.handle, getBinnedValues, async (done) => {
          note(`${s.name}: ${done.toLocaleString('en-US')} of ${list.length.toLocaleString('en-US')} (sample ${i + 1} of ${samples.length})`)
          await new Promise((f) => setTimeout(f))
          return id === run
        }, resolve)
        if (!rows || id !== run) return
        series.push({ name: s.name, rows })
      }
      if (!series.some((s) => s.rows.length)) return note('No gene could be counted: they need a strand, and the sample needs data on their chromosome.')
      result = { series, mode }
      preview()
      note(`${Math.min(...series.map((s) => s.rows.length)).toLocaleString('en-US')} genes counted. Genes without a strand, or that run off the chromosome, are left out.`)
    } catch (err) {
      note(`Couldn't count: ${err.message}`)
    } finally {
      if (id === run) { running = false; canRun() }
    }
  }

  $('counts-mode').addEventListener('change', showTss)
  $('counts-go').addEventListener('click', compute)
  $('counts-close').addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => { run++; running = false; canRun() })
  $('counts-save').addEventListener('click', () => result && download(new Blob([toCsv(result.series)], { type: 'text/csv' }), `signal_per_gene_${result.mode}.csv`))

  return function open() {
    const tracks = ctx.annotations()
    if (!ctx.samples().length || !tracks.length) return ctx.notify('Open at least one signal sample and a gene annotation first.')
    $('counts-genes').replaceChildren(...tracks.map((t) => new Option(t.name, t.id)))
    listSamples()
    showTss()
    note('')
    $('counts-preview').hidden = true
    $('counts-save').hidden = true
    dialog.showModal()
  }
}
