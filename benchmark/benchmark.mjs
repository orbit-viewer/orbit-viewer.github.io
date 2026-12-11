// Load and redraw times for OrbiT. Needs a static server for the app on APP_URL
// and Playwright with its browsers installed.
// Usage: node benchmark.mjs <TrackTx GSE89230 results> <folder with subset files>
import { statSync, writeFileSync } from 'node:fs'
const pw = (await import(process.env.PLAYWRIGHT ?? 'playwright')).default
const [results, subsets] = process.argv.slice(2)
const APP = process.env.APP_URL ?? 'http://localhost:8878/'
const REPEATS = 3
const cpm = (sample, kind) => ['pos', 'neg'].map((s) => `${results}/05_normalized_tracks/${sample}/3p/${sample}.${kind}3p.${s}.cpm.bw`)
const CASES = [
  ['bigWig, 1 strand pair', cpm('no_heat_shock_0_merged', '')],
  ['bigWig, 4 strand pairs', ['no_heat_shock_0_merged', 'heat_shock_30_merged'].flatMap((s) => [...cpm(s, ''), ...cpm(s, 'allMap.')])],
  ...[10, 50, 100, 250, 500, 900].map((mb) => [`bedGraph ${mb} MB`, [`${subsets}/s${mb}MB.bedGraph`]]),
  ...[50, 250, 500, 790].map((mb) => [`GTF ${mb} MB`, [`${subsets}/g${mb}MB.gtf`]]),
]

// Time from `act` until the figure stops changing (last change to the SVG).
async function timed(page, act) {
  await page.evaluate(() => {
    window.bench = { start: performance.now(), last: 0 }
    window.bench.observer?.disconnect()
    window.bench.observer = new MutationObserver(() => { window.bench.last = performance.now() })
    window.bench.observer.observe(document.querySelector('#viewport'), { childList: true, subtree: true, attributes: true })
  })
  await act()
  await page.waitForFunction(() => {
    const failed = /Couldn't/.test(document.querySelector('#error-banner').textContent)
    return failed || (window.bench.last && performance.now() - window.bench.last > 700)
  }, null, { timeout: 120000, polling: 100 })
  return page.evaluate(() => (/Couldn't/.test(document.querySelector('#error-banner').textContent)
    ? { error: document.querySelector('#error-banner').textContent }
    : { ms: Math.round(window.bench.last - window.bench.start) }))
}

const median = (runs) => runs.find((r) => r.error) ?? { ms: runs.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(runs.length / 2)] }
const rows = []
const versions = {}
for (const name of ['chromium', 'firefox', 'webkit']) {
  const browser = await pw[name].launch()
  versions[name] = browser.version()
  for (const [label, files] of CASES) {
    const runs = {}
    for (let i = 0; i < REPEATS; i++) {
      const context = await browser.newContext({ viewport: { width: 1600, height: 900 } })
      const page = await context.newPage()
      let step = 'load'
      try {
        await page.goto(APP)
        const add = async (key, act) => { step = key; const r = await timed(page, act); (runs[key] ??= []).push(r); return !r.error }
        const ok = await add('load', () => page.setInputFiles('#file-input', files))
        if (ok && label.startsWith('bigWig')) {
          await add('zoom', () => page.keyboard.press('+'))
          await add('pan', () => page.keyboard.press('ArrowRight'))
          await add('view', () => page.keyboard.press('v'))
          await add('chrom', () => page.selectOption('#chrom', 'chr6'))
        }
      } catch (e) {
        (runs[step] ??= []).push({ error: e.message.split('\n')[0].slice(0, 120) })
      }
      await context.close().catch(() => {})
      if (runs.load?.[0].error || !runs.load) break
    }
    const row = { browser: name, case: label, bytes: files.reduce((n, f) => n + statSync(f).size, 0) }
    for (const [key, r] of Object.entries(runs)) row[key] = median(r)
    rows.push(row)
    console.log(JSON.stringify(row))
  }
  await browser.close()
}
writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify({ date: new Date().toISOString().slice(0, 10), versions, repeats: REPEATS, rows }, null, 1))
