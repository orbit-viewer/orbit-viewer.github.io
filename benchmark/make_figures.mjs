// Circular maps of viruses and plasmids from NCBI GenBank records, with motif rings.
// Needs OrbiT on APP_URL, Playwright, and the records as <folder>/<name>.gb.
// Usage: node make_figures.mjs <folder with .gb files> <output folder>
const pw = (await import(process.env.PLAYWRIGHT ?? 'playwright')).default
const [gb, out] = process.argv.slice(2)
const APP = process.env.APP_URL ?? 'http://127.0.0.1:8878/'
const GENOMES = {
  SV40: ['GAGGC'],                                   // NC_001669.1, large T antigen pentanucleotide
  HPV16: ['ACCGNNNNCGGT'],                           // NC_001526.4, E2 binding site
  HBV: ['TTCACCTCTGC'],                              // NC_003977.2, direct repeats DR1 and DR2
  EBV: ['TATTWAA'],                                  // NC_007605.1, late-gene TATT element
  pBR322: ['GAATTC', 'AAGCTT', 'GGATCC', 'CTGCAG'],  // J01749.1, EcoRI, HindIII, BamHI, PstI
  F_plasmid: ['GATC'],                               // NC_002483.1, Dam methylation site
}
const browser = await pw.chromium.launch()
for (const [name, motifs] of Object.entries(GENOMES)) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1100 }, acceptDownloads: true })
  await page.goto(APP)
  await page.setInputFiles('#file-input', `${gb}/${name}.gb`)
  await page.waitForFunction(() => window.orbit.tracks.length === 1)
  await page.click('#mode-toggle')
  await page.click('text=View ▾')
  await page.selectOption('#ring-select', 'normal')
  await page.keyboard.press('Escape')
  for (const motif of motifs) {
    await page.click('#tools-btn')
    await page.click('[data-tool="motif"]')
    await page.getByRole('button', { name: 'Add your own' }).click()
    await page.fill('#motif-top', motif)
    await page.click('#motif-own button')
    await page.waitForTimeout(1000)
  }
  await page.waitForTimeout(3000) // let the status message clear
  await page.screenshot({ path: `${out}/${name}_window.png` })
  await page.click('#export-btn')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-export="png-hi"]')])
  await download.saveAs(`${out}/${name}.png`)
  const [svg] = await Promise.all([page.waitForEvent('download'), (await page.click('#export-btn'), page.click('[data-export="svg"]'))])
  await svg.saveAs(`${out}/${name}.svg`)
  console.log(name, await page.evaluate(() => window.orbit.tracks.map((t) => t.name).join(' | ')))
  await page.close()
}
await browser.close()
