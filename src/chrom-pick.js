// src/chrom-pick.js — which chromosomes an analysis runs on: this one, all, or a typed list ("chr1, 12, X").
import { normChrom } from './parse-annotation.js'

// mode: 'this' | 'all' | 'list'. Returns { test(chrom) -> bool, missing: names typed that no gene is on }.
export function chromFilter(mode, typed, here, available = []) {
  if (mode === 'all') return { test: () => true, missing: [] }
  const wanted = mode === 'list' ? typed.split(/[\s,;]+/).filter(Boolean).map(normChrom) : [normChrom(here ?? '')]
  const set = new Set(wanted)
  const have = new Set(available.map(normChrom))
  return { test: (c) => set.has(normChrom(c)), missing: mode === 'list' ? [...new Set(typed.split(/[\s,;]+/).filter(Boolean))].filter((n) => !have.has(normChrom(n))) : [] }
}

// Wires the select and the text box of a dialog (ids `${p}-chroms`, `${p}-chroms-list`); returns a function giving the filter.
export function wireChromPick(p) {
  const sel = document.getElementById(`${p}-chroms`)
  const show = () => { document.getElementById(`${p}-chroms-list-label`).hidden = sel.value !== 'list' }
  sel.addEventListener('change', show)
  show()
  return (here, available) => chromFilter(sel.value, document.getElementById(`${p}-chroms-list`).value, here, available)
}
