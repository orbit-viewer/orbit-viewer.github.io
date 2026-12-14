// Two-finger zoom for touch screens.
const gap = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y)
const mid = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

// Change between two positions of a finger pair: zoom factor (<1 zooms in),
// midpoint, and how far the midpoint moved sideways.
export function pinchStep(before, after) {
  const from = gap(before)
  const to = gap(after)
  const m = mid(after)
  return { factor: from > 0 && to > 0 ? from / to : 1, x: m.x, y: m.y, dx: m.x - mid(before).x }
}

// Must be attached before the drag handlers: while two fingers are down it stops
// their events, and it cancels the drag the first finger had started.
export function attachPinch(el, onPinch) {
  const fingers = new Map() // pointerId -> {x, y}
  let pinching = false
  let cancelling = false
  const at = (e) => ({ x: e.clientX, y: e.clientY })

  // iOS Safari zooms the page on a pinch unless its own events are cancelled.
  const box = el.parentElement
  for (const type of ['gesturestart', 'gesturechange', 'touchmove']) box.addEventListener(type, (e) => e.preventDefault(), { passive: false })

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return
    if (e.isPrimary) { fingers.clear(); pinching = false }
    fingers.set(e.pointerId, at(e))
    if (fingers.size < 2) return
    if (!pinching) {
      pinching = true
      cancelling = true
      el.dispatchEvent(new PointerEvent('pointercancel'))
      cancelling = false
    }
    el.setPointerCapture(e.pointerId)
    e.stopImmediatePropagation()
  })

  el.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return
    const before = [...fingers.values()].slice(0, 2)
    fingers.set(e.pointerId, at(e))
    if (!pinching) return
    e.stopImmediatePropagation()
    if (fingers.size >= 2) onPinch(pinchStep(before, [...fingers.values()].slice(0, 2)))
  })

  const lift = (e) => {
    if (cancelling || !fingers.delete(e.pointerId)) return
    if (pinching) e.stopImmediatePropagation()
    if (!fingers.size) pinching = false
  }
  el.addEventListener('pointerup', lift)
  el.addEventListener('pointercancel', lift)
}
