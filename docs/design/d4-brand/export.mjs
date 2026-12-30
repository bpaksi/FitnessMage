// Rasterizes the SVG sources in this folder into the shipped icons.
// Run from the repo root: node docs/design/d4-brand/export.mjs
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

// sharp ships as a dependency of Next.js; resolve it from there.
const require = createRequire(import.meta.url)
const sharp = createRequire(require.resolve('next/package.json'))('sharp')

const root = fileURLToPath(new URL('../../../', import.meta.url))
const here = fileURLToPath(new URL('./', import.meta.url))

async function png(source, size) {
  const svg = await readFile(here + source)
  const { width } = await sharp(svg).metadata()
  return sharp(svg, { density: (72 * size) / width })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer()
}

const outputs = [
  ['icon.svg', 192, 'public/icon-192.png'],
  ['icon.svg', 512, 'public/icon-512.png'],
  ['icon-maskable.svg', 192, 'public/icon-maskable-192.png'],
  ['icon-maskable.svg', 512, 'public/icon-maskable-512.png'],
  ['icon-apple.svg', 180, 'public/icons/apple-touch-icon.png'],
]
for (const [source, size, target] of outputs) {
  await writeFile(root + target, await png(source, size))
}

// ICO container holding PNG images.
const sizes = [16, 32, 48]
const images = await Promise.all(sizes.map((size) => png('favicon.svg', size)))
const header = Buffer.alloc(6 + 16 * sizes.length)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(sizes.length, 4)
let offset = header.length
sizes.forEach((size, i) => {
  const entry = 6 + 16 * i
  header.writeUInt8(size, entry)
  header.writeUInt8(size, entry + 1)
  header.writeUInt16LE(1, entry + 4)
  header.writeUInt16LE(32, entry + 6)
  header.writeUInt32LE(images[i].length, entry + 8)
  header.writeUInt32LE(offset, entry + 12)
  offset += images[i].length
})
await writeFile(root + 'src/app/favicon.ico', Buffer.concat([header, ...images]))
