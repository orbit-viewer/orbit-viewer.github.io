// src/zip.js — a minimal ZIP writer (stored, no compression), for batch export.
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})
function crc32(bytes) {
  let c = 0xffffffff
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

// files: [{ name, data: Uint8Array }] -> Blob
export function zip(files) {
  const parts = []
  const central = []
  let offset = 0
  for (const { name, data } of files) {
    const nameBytes = new TextEncoder().encode(name)
    const crc = crc32(data)
    const header = (central) => {
      const v = new DataView(new ArrayBuffer(central ? 46 : 30))
      let p = 0
      const u16 = (x) => { v.setUint16(p, x, true); p += 2 }
      const u32 = (x) => { v.setUint32(p, x, true); p += 4 }
      u32(central ? 0x02014b50 : 0x04034b50)
      if (central) u16(20)
      u16(20); u16(0x0800); u16(0) // version, UTF-8 names, stored
      u16(0); u16(0x21) // time, date (1980-01-01)
      u32(crc); u32(data.length); u32(data.length)
      u16(nameBytes.length); u16(0)
      if (central) { u16(0); u16(0); u16(0); u32(0); u32(offset) }
      return new Uint8Array(v.buffer)
    }
    parts.push(header(false), nameBytes, data)
    central.push(header(true), nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const size = central.reduce((s, x) => s + x.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' })
}

export function batchName(i, total, label, ext) {
  const n = String(i + 1).padStart(Math.max(2, String(total).length), '0')
  return `${n}_${label.trim().replace(/[\/\\:*?"<>|\s]+/g, '_').replace(/,/g, '')}.${ext}`
}
