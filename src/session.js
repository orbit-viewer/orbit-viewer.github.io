// src/session.js — save/restore view and per-track settings as JSON.
// Data files are not embedded (browsers can't reopen local paths). The session records
// what to fetch again (annotation assembly or accession, motifs) and which files to ask for.
import { setView } from './genome.js'

const KEYS = ['color', 'colorMinus', 'visible', 'weight', 'yScale', 'binCount', 'order', 'smooth', 'sharpen', 'group', 'exons', 'marks', 'markSize', 'signalSize', 'signalHeight', 'hoverSize', 'markIntensity', 'width', 'markWidth']
// What identifies a track: how it was made. `files`: signal; `file` / `source`: annotation; `motif`.
const ORIGIN = ['files', 'file', 'source', 'motif']

export function captureSession(genome, trackList, mode, uniform, sequence) {
  return {
    version: 1,
    ...(mode ? { mode } : {}),
    ...(uniform ? { uniform: { ...uniform } } : {}),
    ...(sequence ?? {}), // { assembly } or { fasta: file name } for the motif finder
    genome: genome ? { name: genome.name, length: genome.length, view: genome.view } : null,
    tracks: trackList.map((t) => ({
      name: t.name,
      type: t.type,
      strand: t.strand,
      ...Object.fromEntries([...ORIGIN, ...KEYS].filter((k) => k in t).map((k) => [k, t[k]])),
      // Ids change on reload, so an overlay is saved as the position of its signal track.
      ...(t.ratio ? { ratio: { a: trackList.findIndex((o) => o.id === t.ratio.a), b: trackList.findIndex((o) => o.id === t.ratio.b), side: t.ratio.side } } : {}),
      ...(trackList.some((o) => o.id === t.over) ? { overTrack: trackList.findIndex((o) => o.id === t.over) } : {}),
    })),
  }
}

export function parseSession(text) {
  const s = JSON.parse(text)
  if (!s || s.version !== 1 || !Array.isArray(s.tracks)) throw new Error('not an OrbiT session file')
  return s
}

const fileNames = (t) => (t.files ? [t.files.single, t.files.plus, t.files.minus].filter(Boolean) : [])

// Same origin, so a renamed track still matches. Sessions saved before origins were
// recorded match by name.
export function sameTrack(saved, t) {
  if (saved.type !== t.type) return false
  if (saved.motif || t.motif) return saved.motif === t.motif
  if (saved.ratio || t.ratio) return !!saved.ratio && !!t.ratio && saved.ratio.side === t.ratio.side && saved.name === t.name
  if (saved.source) return saved.source === t.source
  if (saved.file) return saved.file === t.file
  if (saved.files) return fileNames(saved).join('\n') === fileNames(t).join('\n')
  return saved.name === t.name
}

// Apply saved settings to matching tracks; unmatched tracks keep theirs and
// sort after the matched ones. Returns the new track list.
export function applySessionTracks(session, trackList) {
  const merged = trackList.map((t) => {
    const s = session.tracks.find((saved) => sameTrack(saved, t))
    if (!s) return { ...t, order: 1e6 + t.order }
    const patch = Object.fromEntries(['name', ...KEYS].filter((k) => k in s && k in t).map((k) => [k, s[k]]))
    const host = session.tracks[s.overTrack]
    const over = host && trackList.find((o) => sameTrack(host, o))
    return { ...t, ...patch, ...(over ? { over: over.id } : {}) }
  })
  return merged.sort((a, b) => a.order - b.order).map((t, i) => ({ ...t, order: i }))
}

// Files the user still has to open: [{ label, done }], everything the session needs from disk.
export function neededFiles(session, trackList, fasta) {
  const out = []
  for (const s of session.tracks) {
    if (s.motif || s.source || s.ratio) continue
    const done = trackList.some((t) => sameTrack(s, t))
    const names = s.files ? fileNames(s) : [s.file ?? s.name]
    for (const label of names) out.push({ label, done })
  }
  if (session.fasta) out.push({ label: session.fasta, done: fasta === session.fasta })
  return out
}

export function applySessionView(session, genome) {
  if (!genome || !session.genome || session.genome.name !== genome.name) return genome
  return setView(genome, session.genome.view.start, session.genome.view.span)
}
