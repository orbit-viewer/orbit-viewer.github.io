// Static server with HTTP Range support (genome viewers read bigWig in pieces).
// Usage: node serve_range.mjs <folder> <port>
import { createServer } from 'node:http'
import { createReadStream, statSync } from 'node:fs'
import { join, normalize, resolve, extname } from 'node:path'
const [dir, port] = process.argv.slice(2)
const root = resolve(dir)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }
createServer((req, res) => {
  const path = join(root, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)))
  let file = path, info
  try {
    info = statSync(file)
    if (info.isDirectory()) info = statSync(file = join(path, 'index.html'))
  } catch { res.writeHead(404).end(); return }
  const head = { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' }
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '')
  if (!m) { res.writeHead(200, { ...head, 'Content-Length': info.size }); createReadStream(file).pipe(res); return }
  const start = Number(m[1]), end = Math.min(m[2] ? Number(m[2]) : info.size - 1, info.size - 1)
  res.writeHead(206, { ...head, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${info.size}` })
  createReadStream(file, { start, end }).pipe(res)
}).listen(Number(port), '127.0.0.1')
