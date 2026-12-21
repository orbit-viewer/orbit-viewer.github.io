// OrbiT against JBrowse 2 (web) on the same files, same machine, same stopwatch:
// time until the screen stops changing, found by comparing screenshots.
// Needs ORBIT (app URL) and JB (folder URL holding the unzipped releases, each
// with config.json and ../data).
import { writeFileSync } from 'node:fs'
const pw = (await import(process.env.PLAYWRIGHT ?? 'playwright')).default
const { ORBIT = 'http://127.0.0.1:8878/', JB = 'http://127.0.0.1:8879', DATA } = process.env
const REPEATS = 5, QUIET = 1500
const big = ['no_heat_shock_0_merged', 'heat_shock_30_merged'].flatMap((s) => ['', 'allMap.'].flatMap((k) => [`${s}.${k}pos`, `${s}.${k}neg`]))
const demo = ['K562_control.plus', 'K562_control.minus', 'K562_heatshock_30min.plus', 'K562_heatshock_30min.minus']

async function settle(page, act) {
  const t0 = performance.now()
  await act()
  let last = await page.screenshot(), changed = performance.now()
  while (performance.now() - changed < QUIET) {
    const t = performance.now(), now = await page.screenshot()
    if (!now.equals(last)) { last = now; changed = t }
    if (performance.now() - t0 > 90000) throw new Error('never settled')
  }
  return Math.round(changed - t0)
}

const jbUrl = (v, assembly, tracks) => `${JB}/${v}/index.html?config=config.json&session=spec-${encodeURIComponent(JSON.stringify({ views: [{ type: 'LinearGenomeView', assembly, loc: assembly === 'hs1' ? 'chr1' : 'chrM', tracks }] }))}`
// Pan is the same mouse drag in every tool.
const pan = async (p) => { await p.mouse.move(1000, 300); await p.mouse.down(); await p.mouse.move(700, 300, { steps: 5 }); await p.mouse.up() }
const orbit = (files) => ({
  load: async (p) => {
    if (!files) return p.goto(`${ORBIT}?demo=chrM`)
    await p.goto(ORBIT)
    await p.setInputFiles('#file-input', files.map((n) => `${DATA}/${n}.bw`))
  },
  zoom: (p) => p.keyboard.press('+'),
  pan,
  chrom: (p) => p.selectOption('#chrom', 'chr6'),
  smooth: (p) => p.keyboard.press('s'),
})
const jbrowse = (v, assembly, tracks) => ({
  load: (p) => p.goto(jbUrl(v, assembly, tracks)),
  zoom: (p) => p.locator('[data-testid="zoom_in"]').click(),
  pan,
  chrom: async (p) => { const box = p.locator('input[placeholder="Search for location"]'); await box.fill('chr6'); await box.press('Enter') },
})
const igv = (set, tracks) => ({
  load: (p) => p.goto(`${JB}/igv/index.html?set=${set}&tracks=${tracks.join(',')}`),
  zoom: (p) => p.evaluate(() => { window.browser.zoomIn() }),
  pan,
  chrom: (p) => p.evaluate(() => { window.browser.search('chr6') }),
})
const V = ['jbrowse-web-v4.3.0', 'jbrowse-web-v5.0.0-beta.25']
const CASES = [
  ['demo chrM, 4 bedGraph files', ['load'], { OrbiT: orbit(null), 'igv.js 3.8.10': igv('demo', demo), ...Object.fromEntries(V.map((v) => [v, jbrowse(v, 'chrM', demo)])) }],
  ...[[big.slice(0, 2), '2 genome-wide bigWig'], [big, '8 genome-wide bigWig']].map(([t, label]) =>
    [label, ['load', 'zoom', 'pan', 'chrom', 'smooth'], { OrbiT: orbit(t), 'igv.js 3.8.10': igv('genome', t), ...Object.fromEntries(V.map((v) => [v, jbrowse(v, 'hs1', t)])) }]),
]

const browser = await pw.chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--enable-unsafe-webgpu'] })
const rows = []
for (const [label, steps, tools] of CASES) {
  for (const [tool, actions] of Object.entries(tools)) {
    if (process.env.ONLY && !(tool.startsWith(process.env.ONLY) && label.includes('genome'))) continue
    const runs = {}, errors = {}
    for (let i = 0; i < REPEATS; i++) {
      const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 })
      const page = await context.newPage()
      for (const step of steps) {
        if (!actions[step]) continue
        try {
          const ms = await settle(page, () => actions[step](page))
          const text = await page.evaluate(() => document.body.innerText)
          const bad = text.match(/.*(Range requests|Error:|Couldn't).*/)
          if (bad) throw new Error(bad[0].slice(0, 160))
          ;(runs[step] ??= []).push(ms)
        }
        catch (e) { errors[step] = e.message.split('\n')[0]; break }
      }
      if (i === 0) await page.screenshot({ path: `${process.env.SHOTS}/${tool}-${label.replaceAll(' ', '_')}.png` })
      await context.close()
    }
    const row = { case: label, tool }
    for (const [k, r] of Object.entries(runs)) row[k] = r.sort((a, b) => a - b)[Math.floor(r.length / 2)]
    if (Object.keys(errors).length) row.errors = errors
    rows.push(row)
    console.log(JSON.stringify(row))
  }
}
writeFileSync(new URL(process.env.ONLY ? './versus_igv.json' : './versus_jbrowse.json', import.meta.url), JSON.stringify({ date: new Date().toISOString().slice(0, 10), chromium: browser.version(), repeats: REPEATS, rows }, null, 1))
await browser.close()
