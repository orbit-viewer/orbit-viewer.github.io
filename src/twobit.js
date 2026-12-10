// Read one sequence from a UCSC .2bit file using byte ranges, so only that chromosome is downloaded.
// Format: https://genome.ucsc.edu/FAQ/FAQformat.html#format7

const SIGNATURE = 0x1a412743
const BASES = [84, 67, 65, 71] // T C A G, as character codes

// Byte offset of `name`'s record. The index has no stated length, so read more until the name turns up.
async function findRecord(read, name) {
  for (let size = 1 << 16; ; size *= 8) {
    const bytes = await read(0, size)
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const le = view.getUint32(0, true) === SIGNATURE
    if (!le && view.getUint32(0, false) !== SIGNATURE) throw new Error('not a 2bit file')
    const wide = view.getUint32(4, le) === 1 // version 1 stores 64-bit offsets
    const count = view.getUint32(8, le)
    const width = wide ? 8 : 4
    let at = 16
    let seen = 0
    for (; seen < count && at < bytes.length; seen++) {
      const len = bytes[at]
      if (at + 1 + len + width > bytes.length) break
      const entry = String.fromCharCode(...bytes.subarray(at + 1, at + 1 + len))
      at += 1 + len
      if (entry === name) return { le, offset: wide ? Number(view.getBigUint64(at, le)) : view.getUint32(at, le) }
      at += width
    }
    if (seen === count || bytes.length < size) throw new Error(`no sequence ${name} in the 2bit file`)
  }
}

// `read(start, length, onBytes?)` resolves to a Uint8Array. `progress(got, total)` tracks the DNA download.
export async function readTwoBit(read, name, progress) {
  const { le, offset } = await findRecord(read, name)
  const words = async (start, n) => {
    const b = await read(start, n * 4)
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
    return Array.from({ length: n }, (_, i) => view.getUint32(i * 4, le))
  }
  const [dnaSize, nCount] = await words(offset, 2)
  const nBlocks = await words(offset + 8, nCount * 2)
  const maskAt = offset + 8 + nCount * 8
  const [maskCount] = await words(maskAt, 1)
  const total = Math.ceil(dnaSize / 4)
  const packed = await read(maskAt + 4 + maskCount * 8 + 4, total, (got) => progress?.(got, total))
  const out = new Uint8Array(dnaSize)
  for (let i = 0; i < dnaSize; i++) out[i] = BASES[(packed[i >> 2] >> (6 - 2 * (i & 3))) & 3]
  for (let i = 0; i < nCount; i++) out.fill(78, nBlocks[i], nBlocks[i] + nBlocks[nCount + i]) // N: gaps
  return new TextDecoder().decode(out)
}

// Byte-range reader over HTTP.
export const httpRange = (url) => async (start, length, onBytes) => {
  if (!length) return new Uint8Array(0)
  const res = await fetch(url, { headers: { Range: `bytes=${start}-${start + length - 1}` } })
  if (res.status !== 206) throw new Error(`sequence download failed (${res.status})`)
  let got = 0
  const counter = new TransformStream({ transform(chunk, ctl) { got += chunk.length; onBytes?.(got); ctl.enqueue(chunk) } })
  return new Uint8Array(await new Response(res.body.pipeThrough(counter)).arrayBuffer())
}
