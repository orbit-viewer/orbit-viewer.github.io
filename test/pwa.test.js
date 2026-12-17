import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import vm from 'node:vm'
import { DEMO_FILES } from '../src/demo.js'

const root = new URL('../', import.meta.url)
const read = (path) => readFileSync(new URL(path, root), 'utf8')
const ORIGIN = 'https://orbit.test'

// Runs sw.js against an in-memory cache and a controllable network.
function loadWorker(network) {
  const store = new Map()
  const key = (r) => new URL(typeof r === 'string' ? r : r.url, ORIGIN + '/').href
  const cache = {
    put: async (r, res) => { store.set(key(r), await res.text()) },
    match: async (r) => (store.has(key(r)) ? new Response(store.get(key(r))) : undefined),
  }
  const handlers = {}
  const calls = []
  vm.runInNewContext(read('sw.js'), {
    URL, Response,
    caches: { open: async () => cache },
    fetch: async (r, opts) => { calls.push(opts); return network(key(r)) },
    self: {
      location: new URL(ORIGIN + '/sw.js'),
      addEventListener: (type, fn) => { handlers[type] = fn },
      skipWaiting() {}, clients: { claim() {} },
    },
  })
  const get = (path, init = {}) => {
    let answer
    const request = { url: new URL(path, ORIGIN + '/').href, method: 'GET', headers: new Headers(), ...init }
    handlers.fetch({ request, respondWith: (p) => { answer = p } })
    return answer
  }
  return { store, calls, get, handlers }
}
const body = async (p) => (await p).text()
const offline = () => { throw new TypeError('Failed to fetch') }

test('online: a newer file on the server wins over the saved copy', async () => {
  const w = loadWorker(() => new Response('new'))
  w.store.set(ORIGIN + '/src/app.js', 'old')
  assert.equal(await body(w.get('/src/app.js')), 'new')
  assert.equal(w.store.get(ORIGIN + '/src/app.js'), 'new')
})

test('online: the browser HTTP cache is revalidated', async () => {
  const w = loadWorker(() => new Response('new'))
  await w.get('/src/app.js')
  assert.equal(w.calls[0]?.cache, 'no-cache')
})

test('offline: the saved copy is served', async () => {
  const w = loadWorker(offline)
  w.store.set(ORIGIN + '/src/app.js', 'saved')
  assert.equal(await body(w.get('/src/app.js')), 'saved')
})

test('offline: a query string still finds the saved page', async () => {
  const w = loadWorker(offline)
  w.store.set(ORIGIN + '/', 'page')
  assert.equal(await body(w.get('/?from=dock')), 'page')
})

test('server error: saved copy is served and not overwritten', async () => {
  const w = loadWorker(() => new Response('oops', { status: 503 }))
  w.store.set(ORIGIN + '/src/app.js', 'saved')
  assert.equal(await body(w.get('/src/app.js')), 'saved')
  assert.equal(w.store.get(ORIGIN + '/src/app.js'), 'saved')
})

test('other sites, POSTs and range requests are left alone', () => {
  const w = loadWorker(() => new Response('x'))
  assert.equal(w.get('https://api.genome.ucsc.edu/list'), undefined)
  assert.equal(w.get('/x', { method: 'POST' }), undefined)
  assert.equal(w.get('/g.2bit', { headers: new Headers({ Range: 'bytes=0-9' }) }), undefined)
})

test('install saves every file the app needs', async () => {
  const w = loadWorker((url) => new Response(url))
  let done
  w.handlers.install({ waitUntil: (p) => { done = p } })
  await done
  const needed = [
    '', 'manifest.json', 'icon.svg', 'icon.png', 'icon-192.png', 'logo.svg', 'vendor/bbi.bundle.js',
    ...readdirSync(new URL('src/', root)).filter((f) => f.endsWith('.js')).map((f) => 'src/' + f),
    ...DEMO_FILES.map((f) => 'demo/' + f),
  ]
  assert.deepEqual(needed.filter((f) => !w.store.has(`${ORIGIN}/${f}`)), [])
})

test('manifest is linked, installable, and its icons exist', () => {
  assert.match(read('index.html'), /<link rel="manifest" href="manifest.json"/)
  const m = JSON.parse(read('manifest.json'))
  assert.equal(m.display, 'standalone')
  assert.deepEqual(m.icons.map((i) => i.sizes).sort(), ['192x192', '512x512'])
  for (const i of m.icons) assert.ok(existsSync(new URL(i.src, root)), i.src)
})

test('the app registers the service worker', () => {
  assert.match(read('src/app.js'), /serviceWorker\?\.register\('sw\.js'\)/)
})
