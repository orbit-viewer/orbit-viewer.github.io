import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { polyfillNode } from 'esbuild-plugin-polyfill-node'

const OUT = 'vendor/bbi.bundle.js'

const result = await build({
  entryPoints: ['scripts/vendor-entry.js'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  outfile: OUT,
  plugins: [polyfillNode()],
  metafile: true,
})

// @gmod/bbi 3.0.1 builds a Range from a list of ranges wrongly, which breaks gene
// search ("this.ranges.map is not a function"). Patch it here so rebuilds keep the fix.
const PATCHES = [
  ['Object.assign({}, arg1)', 'Object.assign([], arg1)'],
  ['return new _Range(oranges);', 'return new _Range(oranges.flatMap((r) => r.ranges));'],
]
let code = readFileSync(OUT, 'utf8')
for (const [from, to] of PATCHES) {
  if (code.split(from).length !== 2) throw new Error(`vendor patch no longer applies: ${from}`)
  code = code.replace(from, () => to)
}
writeFileSync(OUT, code)

// License notices for every package that ends up in the bundle.
const names = new Set(Object.keys(result.metafile.inputs)
  .map((path) => path.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1])
  .filter(Boolean))
const notices = [...names].sort().map((name) => {
  const dir = `node_modules/${name}`
  const pkg = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'))
  const file = existsSync(dir) && readdirSync(dir).find((f) => /^licen[sc]e/i.test(f))
  const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name
  const text = file
    ? readFileSync(`${dir}/${file}`, 'utf8').trim()
    : `No license file in the package. Author: ${author ?? 'not stated'}.`
  return `${pkg.name} ${pkg.version} (${pkg.license})\n\n${text}\n`
})
writeFileSync('vendor/THIRD_PARTY_LICENSES.txt',
  `Packages bundled in bbi.bundle.js\n\n${notices.join(`\n${'-'.repeat(72)}\n\n`)}`)
