// Offline support. Network first: while online the server's files always win,
// so a deploy reaches users without bumping anything here. The saved copy is
// used only when the network or the server fails.
const CACHE = 'orbit'

// Saved on install, so offline works after one visit. test/pwa.test.js fails
// if a file in src/ is missing from this list.
const FILES = [
  './', 'manifest.json', 'icon.svg', 'icon.png', 'icon-192.png', 'logo.svg', 'vendor/bbi.bundle.js',
  ...[
    'app', 'demo', 'draw-linear', 'draw', 'exons', 'export', 'feedback', 'genome', 'interaction',
    'chrom-pick', 'counts', 'counts-ui', 'linear', 'locus', 'metagene', 'metagene-ui', 'motif-tools', 'motif', 'parse-annotation', 'parse-bigwig', 'pinch', 'read-text',
    'ratio', 'render', 'session', 'signal', 'tracks', 'twobit', 'ui', 'zip',
  ].map((name) => `src/${name}.js`),
  ...[
    'chrM.fa', 'chrM_genes.bed', // the small demo works offline; the 5 Mb one is fetched when asked for
    'K562_PRO-seq_untreated.plus.bedGraph', 'K562_PRO-seq_untreated.minus.bedGraph',
    'K562_PRO-seq_heatshock.plus.bedGraph', 'K562_PRO-seq_heatshock.minus.bedGraph',
  ].map((name) => `demo/chrM/${name}`),
]

// 'no-cache' makes the browser check with the server instead of trusting its
// HTTP cache (GitHub Pages allows 10 minutes).
const fromNetwork = (request) => fetch(request, { cache: 'no-cache' })

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(FILES.map(async (file) => {
    const response = await fromNetwork(file)
    if (!response.ok) throw new Error(`${file}: ${response.status}`)
    await cache.put(file, response)
  }))))
})

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('Range')) return
  url.search = ''
  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    try {
      const response = await fromNetwork(url.href)
      if (response.status === 200) {
        cache.put(url.href, response.clone()).catch(() => {})
        return response
      }
      if (response.status < 500) return response
      return (await cache.match(url.href)) || response
    } catch (error) {
      const saved = await cache.match(url.href)
      if (saved) return saved
      throw error
    }
  })())
})
