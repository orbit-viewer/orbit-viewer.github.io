// src/read-text.js — read a whole (optionally gzipped) file as text.
// Browsers cap the length of one string. Chromium gives back "" past about 512 MB,
// without an error, which looked like a file with no data in it.
const TOO_LARGE = 'the file is too large to read as text in this browser. Convert signal to bigWig; '
  + 'for annotation or sequence, keep only the chromosomes you need, or try Firefox or Safari.'

export async function readText(blob, name) {
  let stream = blob.stream()
  if (/\.gz$/i.test(name)) stream = stream.pipeThrough(new DecompressionStream('gzip'))
  let bytes = 0
  stream = stream.pipeThrough(new TransformStream({
    transform(chunk, controller) { bytes += chunk.byteLength; controller.enqueue(chunk) },
  }))
  let text
  try {
    text = await new Response(stream).text()
  } catch (err) {
    if (err instanceof RangeError) throw new Error(TOO_LARGE)
    throw err
  }
  if (!text && bytes) throw new Error(TOO_LARGE)
  return text
}
