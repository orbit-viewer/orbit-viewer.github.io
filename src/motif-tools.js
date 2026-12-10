// Motif finder: the popup, where the DNA comes from, and cached hits per motif and chromosome.
import { PRESETS, cleanMotif, complement, findHits, parseFasta } from './motif.js'
import { normChrom } from './parse-annotation.js'
import { readTwoBit, httpRange } from './twobit.js'

const UCSC = 'https://api.genome.ucsc.edu'
const DOWNLOAD = 'https://hgdownload.soe.ucsc.edu/goldenPath'
const ASSEMBLIES = ['hg38', 'hg19', 'hs1', 'mm39', 'mm10', 'canFam6', 'rn7', 'galGal6', 'dm6', 'ce11', 'danRer11', 'sacCer3']
const $ = (id) => document.getElementById(id)

const getJson = async (path) => {
  const res = await fetch(`${UCSC}/${path}`)
  if (!res.ok) throw new Error(`UCSC returned ${res.status}`)
  return res.json()
}

export function createMotifTools({ addMotif, addSequences, redraw, notify }) {
  // One source at a time, the latest wins: records read from files, or a UCSC assembly.
  let local = null // { map: Map(name -> sequence), circular, label }
  let db = null
  let hits = new Map() // `${motif}|${chrom}` -> { plus, minus } | 'pending' | 'failed'
  let sizes = null // promise of { chrom: length } for `db`
  const dna = new Map() // `${db}:${chrom}` -> promise of sequence
  const dialog = $('motif-dialog')

  const reset = () => { hits = new Map(); sizes = null }
  const hasSource = () => !!(local || db)

  function showSource() {
    $('motif-source').textContent = local ? `Sequence: ${local.label}` : db ? `Sequence: ${db} (UCSC), downloaded one chromosome at a time` : ''
    $('motif-warning').hidden = hasSource()
    for (const b of dialog.querySelectorAll('.needs-seq')) b.disabled = !hasSource()
  }

  function setAssembly(name) {
    db = ASSEMBLIES.find((a) => a.toLowerCase() === name.toLowerCase()) ?? name
    local = null
    reset()
    showSource()
  }

  function setRecords(map, { circular = false, label }) {
    local = { map, circular, label }
    db = null
    reset()
    showSource()
    addSequences(map)
  }

  async function sequenceFor(chrom, genomeLength) {
    if (local) {
      const names = [...local.map.keys()]
      // A single record under another name (NC_012920 over a chrM signal file) still counts.
      const name = names.find((n) => normChrom(n) === normChrom(chrom)) ?? (names.length === 1 ? names[0] : null)
      if (!name) throw new Error(`no sequence for ${chrom} in ${local.label}`)
      return local.map.get(name)
    }
    const assembly = db
    sizes ??= getJson(`list/chromosomes?genome=${encodeURIComponent(assembly)}`).then((j) => j.chromosomes)
    const list = await sizes
    const name = Object.keys(list).find((n) => normChrom(n) === normChrom(chrom))
    if (!name) throw new Error(`${assembly} has no chromosome ${chrom}`)
    if (genomeLength && list[name] !== genomeLength) notify(`${chrom} is ${list[name].toLocaleString('en-US')} bp in ${assembly}, not ${genomeLength.toLocaleString('en-US')}. Check the assembly in Tools → Motif finder.`)
    const key = `${assembly}:${name}`
    if (!dna.has(key)) {
      let shown = -1
      const progress = (got, total) => {
        const mb = Math.floor(got / 1e6)
        if (mb !== shown) notify(`Downloading ${assembly} ${name} sequence… ${(shown = mb)} / ${(total / 1e6).toFixed(0)} MB`, true)
      }
      notify(`Downloading ${assembly} ${name} sequence…`, true)
      dna.set(key, readTwoBit(httpRange(`${DOWNLOAD}/${assembly}/bigZips/${assembly}.2bit`), name, progress))
      dna.get(key).catch(() => dna.delete(key))
    }
    return dna.get(key)
  }

  // Hits for what is on screen, or null while they are being worked out (then `redraw` is called).
  function hitsFor(motif, chrom, genomeLength) {
    if (!hasSource()) return null
    const key = `${motif}|${chrom}`
    const cache = hits
    const got = cache.get(key)
    if (got) return typeof got === 'string' ? null : got
    cache.set(key, 'pending')
    // ponytail: scans on the main thread, a second or two on a large chromosome; move to a worker if that hurts.
    sequenceFor(chrom, genomeLength)
      .then(async (seq) => {
        notify(`Searching ${chrom} for ${motif}…`, true)
        await new Promise((resolve) => setTimeout(resolve, 50)) // let the message paint before the scan blocks
        const circular = local ? local.circular : normChrom(chrom) === 'MT'
        const found = findHits(seq, motif, circular)
        cache.set(key, found)
        notify(`${motif}: ${(found.plus.length + found.minus.length).toLocaleString('en-US')} hits on ${chrom}`)
        redraw()
      })
      .catch((err) => {
        cache.set(key, 'failed')
        notify(`Motif search failed: ${err.message}`)
      })
    return null
  }

  // ---- popup ----

  const top = $('motif-top')
  const bottom = $('motif-bottom')
  // Either row can be typed in; the other follows with the complementary bases.
  top.addEventListener('input', () => { top.value = cleanMotif(top.value); bottom.value = complement(top.value) })
  bottom.addEventListener('input', () => { bottom.value = cleanMotif(bottom.value); top.value = complement(bottom.value) })

  const pick = (motif) => {
    dialog.close()
    addMotif(motif)
  }
  $('motif-presets').replaceChildren(
    ...PRESETS.map(([label, motif]) => Object.assign(document.createElement('button'), { type: 'button', className: 'needs-seq', textContent: label, title: motif, onclick: () => pick(motif) })),
    Object.assign(document.createElement('button'), { type: 'button', textContent: 'Add your own…', onclick: () => { $('motif-own').hidden = false; top.focus() } })
  )
  $('motif-own').addEventListener('submit', (e) => {
    e.preventDefault()
    if (!top.value || !hasSource()) return
    pick(top.value)
  })

  $('motif-assemblies').replaceChildren(...ASSEMBLIES.map((a) => Object.assign(document.createElement('option'), { value: a })))
  const useAssembly = async () => {
    const name = $('motif-assembly').value.trim()
    if (!name) return
    try {
      await getJson(`list/chromosomes?genome=${encodeURIComponent(ASSEMBLIES.find((a) => a.toLowerCase() === name.toLowerCase()) ?? name)}`)
      setAssembly(name)
      $('motif-assembly').value = ''
      redraw()
    } catch {
      $('motif-source').textContent = `Couldn't find "${name}" at UCSC (names are case-sensitive).`
    }
  }
  $('motif-use').addEventListener('click', useAssembly)
  $('motif-assembly').addEventListener('keydown', (e) => { if (e.key === 'Enter') useAssembly() })
  $('motif-fasta').addEventListener('click', () => $('motif-fasta-input').click())
  $('motif-fasta-input').addEventListener('change', async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (file) await loadFasta(file)
  })
  async function loadFasta(file) {
    try {
      const stream = /\.gz$/i.test(file.name) ? file.stream().pipeThrough(new DecompressionStream('gzip')) : file.stream()
      const map = parseFasta(await new Response(stream).text())
      if (!map.size) throw new Error('no ">" records found')
      setRecords(map, { label: file.name })
      redraw()
    } catch (err) {
      notify(`Couldn't read "${file.name}": ${err.message}`)
    }
  }
  $('motif-close').addEventListener('click', () => dialog.close())

  // For sessions: what to ask for again. GenBank sequence comes back with its annotation.
  const source = () => (db ? { assembly: db } : local && !/\(GenBank\)$/.test(local.label) ? { fasta: local.label } : null)

  return { source, setAssembly, setRecords, loadFasta, hitsFor, open: () => { top.value = bottom.value = ''; showSource(); dialog.showModal() } }
}
