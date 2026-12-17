// src/ui.js — track cards in the side panel. Rebuilt only when the track list
// changes (not on every zoom), so inputs keep focus while you type.
const h = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

const numOrNull = (v) => (v === '' || !Number.isFinite(Number(v)) ? null : Number(v))

const openAdvanced = new Set() // track ids whose Advanced fold is open; survives panel rebuilds

export function renderTrackPanel(panelEl, trackList, cb) {
  panelEl.replaceChildren()
  const sorted = [...trackList].sort((a, b) => a.order - b.order)
  for (const track of sorted) {
    const card = h('div', { className: 'track-card' })
    // Drag by the handle only, so sliders and colour pickers keep working.
    const grip = h('span', { className: 'grip', textContent: '⠿', title: 'Drag to reorder' })
    grip.addEventListener('pointerdown', () => { card.draggable = true })
    card.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', String(track.id)))
    card.addEventListener('dragend', () => { card.draggable = false })
    card.addEventListener('dragover', (e) => e.preventDefault())
    card.addEventListener('drop', (e) => {
      e.preventDefault()
      const id = Number(e.dataTransfer.getData('text/plain'))
      if (id && id !== track.id) cb.onReorder(id, track.order)
    })

    const visible = h('input', { type: 'checkbox', checked: track.visible, title: 'Show/hide' })
    visible.addEventListener('change', () => cb.onVisibility(track.id, visible.checked))
    const name = h('span', { className: 'track-name', textContent: track.name, title: `${track.name} (double-click to rename)` })
    // Double-click to rename; Enter or clicking away saves, Escape cancels.
    name.addEventListener('dblclick', () => {
      const input = h('input', { className: 'track-name-edit', value: track.name })
      let finished = false
      const finish = (commit) => {
        if (finished) return
        finished = true
        const v = input.value.trim()
        if (commit && v && v !== track.name) cb.onRename(track.id, v)
        else input.replaceWith(name)
      }
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') finish(true)
        else if (e.key === 'Escape') finish(false)
        e.stopPropagation()
      })
      input.addEventListener('blur', () => finish(true))
      name.replaceWith(input)
      input.focus()
      input.select()
    })
    const color = h('input', { type: 'color', value: track.color, title: 'Colour' })
    color.addEventListener('input', () => cb.onColor(track.id, color.value))
    // Order 0 is the top of this list and of the linear view (innermost ring in the circular view).
    const up = h('button', { textContent: '↑', title: 'Move up (circular view: inward)', disabled: track.order === 0 })
    up.addEventListener('click', () => cb.onReorder(track.id, track.order - 1))
    const down = h('button', { textContent: '↓', title: 'Move down (circular view: outward)', disabled: track.order === sorted.length - 1 })
    down.addEventListener('click', () => cb.onReorder(track.id, track.order + 1))
    const del = h('button', { textContent: '×', title: 'Remove track' })
    del.addEventListener('click', () => cb.onRemove(track.id))
    const shared = track.type === 'signal' && cb.uniformColors()
    if (shared) Object.assign(color, { disabled: true, title: 'Same colours for all tracks is on' })
    const head = h('div', { className: 'row' }, grip, visible, name, color)
    if (track.strand === 'paired' || track.ratio) {
      const minus = h('input', { type: 'color', value: track.colorMinus, title: track.ratio ? 'Colour where the control is higher' : 'Minus-strand colour' })
      minus.addEventListener('input', () => cb.onColorMinus(track.id, minus.value))
      if (shared) Object.assign(minus, { disabled: true, title: 'Same colours for all tracks is on' })
      head.append(minus)
    }
    head.append(up, down, del)
    card.append(head)

    // An annotation's sliders depend on how it is drawn: own track, top marks or lines.
    const drawn = track.type !== 'annotation' ? null : sorted.some((o) => o.type === 'signal' && o.id === track.over) ? track.marks : 'own'
    const [sizeKey, sizeLabel, sizeTitle] = {
      top: ['markSize', 'size', 'Size of the marks'],
      hover: ['hoverSize', 'size', 'Size of the marks'],
      signal: ['signalSize', 'size', 'Size of the marks'],
      lines: ['markIntensity', 'intensity', 'Line colour strength'],
      own: ['weight', 'height', 'Track height'],
    }[drawn] ?? ['weight', 'thickness', 'Track thickness']
    const height = h('input', { type: 'range', min: 0.3, max: 4, step: 0.1, value: track[sizeKey], title: sizeTitle })
    height.addEventListener('input', () => cb.onSlider(track.id, { [sizeKey]: Number(height.value) }))
    const opts = [h('div', { className: 'row small' }, sizeLabel, height)]
    if (drawn === 'signal') {
      const lift = h('input', { type: 'range', min: 0, max: 1, step: 0.02, value: track.signalHeight, title: '0 = on the line; higher moves plus-strand hits up and minus-strand hits down' })
      lift.addEventListener('input', () => cb.onSlider(track.id, { signalHeight: Number(lift.value) }))
      opts.push(h('div', { className: 'row small' }, 'height', lift))
    }
    if (track.motif && ['own', 'lines', null].includes(drawn)) {
      const key = drawn === 'lines' ? 'markWidth' : 'width'
      const width = h('input', { type: 'range', min: 1, max: 12, step: 0.2, value: track[key], title: 'Narrowest a hit is drawn, in pixels' })
      width.addEventListener('input', () => cb.onSlider(track.id, { [key]: Number(width.value) }))
      opts.push(h('div', { className: 'row small' }, 'width', width))
    }

    // Per-track tuning is folded away; the global bar above covers the common case.
    const adv = h('details', { open: openAdvanced.has(track.id) }, h('summary', { textContent: 'Advanced' }))
    adv.addEventListener('toggle', () => (adv.open ? openAdvanced.add(track.id) : openAdvanced.delete(track.id)))

    if (track.type === 'signal') {
      const mode = h('select', {}, h('option', { value: 'auto', textContent: 'auto scale' }), h('option', { value: 'fixed', textContent: 'fixed' }))
      mode.value = track.yScale.mode
      const min = h('input', { type: 'number', placeholder: 'min', value: track.yScale.min ?? '', disabled: track.yScale.mode === 'auto' })
      const max = h('input', { type: 'number', placeholder: 'max', value: track.yScale.max ?? '', disabled: track.yScale.mode === 'auto' })
      mode.addEventListener('change', () => cb.onYScale(track.id, { mode: mode.value }, true))
      min.addEventListener('change', () => cb.onYScale(track.id, { min: numOrNull(min.value) }))
      max.addEventListener('change', () => cb.onYScale(track.id, { max: numOrNull(max.value) }))
      const bins = h('input', { type: 'number', min: 0, step: 50, value: track.binCount, title: '0 = automatic' })
      bins.addEventListener('change', () => cb.onBinCount(track.id, Math.max(0, Math.round(Number(bins.value) || 0))))
      const smooth = h('input', { type: 'range', min: 0, max: 2000, step: 10, value: track.smooth, title: 'Smoothing (0 = off)' })
      const smoothNum = h('input', { className: 'smooth-n', type: 'number', min: 0, value: cb.smoothToNum(track.smooth), ariaLabel: 'Smoothing value' })
      smooth.addEventListener('input', () => { smoothNum.value = cb.smoothToNum(Number(smooth.value)); cb.onSmooth(track.id, Number(smooth.value)) })
      smoothNum.addEventListener('change', () => {
        const v = cb.numToSmooth(Number(smoothNum.value) || 0)
        smoothNum.value = cb.smoothToNum(v)
        smooth.value = v
        cb.onSmooth(track.id, v)
      })
      const sharpen = h('input', { type: 'range', min: 0, max: 100, step: 5, value: track.sharpen, title: 'Unsharp-mask sharpening (0 = off)' })
      const sharpenVal = h('span', { textContent: track.sharpen ? `${track.sharpen}%` : 'off' })
      sharpen.addEventListener('input', () => { sharpenVal.textContent = Number(sharpen.value) ? `${sharpen.value}%` : 'off'; cb.onSharpen(track.id, Number(sharpen.value)) })
      const group = h('select', { title: 'Draw on the same track as another signal track' }, h('option', { value: '', textContent: 'own track' }))
      for (const o of sorted) {
        if (o.type === 'signal' && !o.ratio && o.id !== track.id) group.append(h('option', { value: o.id, textContent: `overlay with ${o.name}` }))
      }
      const mates = sorted.filter((o) => o.id !== track.id && o.type === 'signal' && o.group && o.group === track.group)
      group.value = mates.length ? String(mates[0].id) : ''
      group.addEventListener('change', () => cb.onOverlay(track.id, group.value ? Number(group.value) : null))
      const pick = h('input', { type: 'checkbox', checked: cb.isSelected(track.id) })
      card.classList.toggle('selected', pick.checked)
      pick.addEventListener('change', () => { card.classList.toggle('selected', pick.checked); cb.onSelect(track.id, pick.checked) })
      card.append(h('div', { className: 'row small' }, h('label', { title: 'Change several tracks at once with the controls at the top', style: 'white-space: nowrap' }, pick, ' select'), ...(track.ratio ? [] : [group])))
      if (track.strand === 'paired') {
        const swap = h('button', { textContent: 'Swap +/−', title: 'Exchange which file is the plus strand' })
        swap.addEventListener('click', () => cb.onSwapStrands(track.id))
        const split = h('button', { textContent: 'Split', title: 'Back to two separate tracks' })
        split.addEventListener('click', () => cb.onSplitStrands(track.id))
        card.append(h('div', { className: 'row small' }, swap, split))
      } else if (!track.ratio) {
        const mates = sorted.filter((o) => o.type === 'signal' && !o.ratio && o.strand === 'unstranded' && o.id !== track.id)
        if (mates.length) {
          const merge = h('select', { title: 'This track becomes the plus strand; the one you pick becomes the minus strand' }, h('option', { value: '', textContent: 'merge as + with…' }))
          for (const o of mates) merge.append(h('option', { value: o.id, textContent: `− strand: ${o.name}` }))
          merge.addEventListener('change', () => { if (merge.value) cb.onMergeStrands(track.id, Number(merge.value)) })
          card.append(h('div', { className: 'row small' }, merge))
        }
      }
      adv.append(
        h('div', { className: 'row small' }, mode, min, max),
        h('div', { className: 'row small' }, 'bins', bins, '(0 = auto)'),
        h('div', { className: 'row small' }, 'smooth', smooth, smoothNum, h('span', { className: 'smooth-u', textContent: cb.smoothUnit() })),
        ...(cb.bars() ? [] : [h('div', { className: 'row small' }, 'sharpen', sharpen, sharpenVal)])
      )
    }
    if (track.type === 'annotation') {
      const signals = sorted.filter((o) => o.type === 'signal' && !o.ratio)
      if (signals.length) {
        const over = h('select', { title: 'Draw these features on top of a signal track' }, h('option', { value: '', textContent: 'own track' }))
        for (const o of signals) over.append(h('option', { value: o.id, textContent: `overlay on ${o.name}` }))
        const host = signals.find((o) => o.id === track.over)
        over.value = host ? String(host.id) : ''
        over.addEventListener('change', () => cb.onOver(track.id, over.value ? Number(over.value) : null))
        card.append(h('div', { className: 'row small' }, over))
        if (host) {
          const option = (value, label, title) => {
            const b = h('button', { type: 'button', textContent: label, title, ariaPressed: String(track.marks === value) })
            b.addEventListener('click', () => cb.onMarks(track.id, value))
            return b
          }
          const seg = h('span', { className: 'seg', role: 'group', ariaLabel: 'Mark style' },
            option('top', 'Top', 'Marks along the top of the signal track'),
            option('lines', 'Lines', 'Full-height lines behind the signal'),
            ...(track.motif ? [option('hover', 'Hover', 'Marks riding on the signal where each hit is'), option('signal', 'On signal', 'Marks on the zero line of the signal track: the middle for stranded signal, the bottom otherwise')] : []))
          card.append(h('div', { className: 'row small' }, 'marks', seg))
        }
      }
    }
    if (track.exons) {
      const exons = h('select', { title: 'How genes with several transcripts are drawn' },
        h('option', { value: 'merged', textContent: 'exons: all merged' }),
        h('option', { value: 'main', textContent: 'exons: main transcript' }),
        h('option', { value: 'all', textContent: 'exons: every transcript (under 2 Mb)' }),
        h('option', { value: 'off', textContent: 'exons: hidden' }))
      exons.value = track.exons
      exons.addEventListener('change', () => cb.onExons(track.id, exons.value))
      card.append(h('div', { className: 'row small' }, exons))
    }
    adv.append(...opts)
    card.append(adv)
    panelEl.append(card)
  }
  if (!sorted.length) panelEl.append(h('p', { className: 'hint', textContent: 'No tracks yet.' }))
}
