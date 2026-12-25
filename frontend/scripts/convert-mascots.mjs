// Regenerates public/mascots/*.webp from the PNG originals in art-source/mascots.
// overlays/<name>.png is drawn on top of an original, and cut-out fringes are cleaned; originals stay untouched.
// Run from frontend/: node scripts/convert-mascots.mjs (QUEST_BROWSER_PATH selects a browser, as in the e2e tests).
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const source = new URL('../art-source/mascots/', import.meta.url)
const target = new URL('../public/mascots/', import.meta.url)
const maxHeight = 1120
// The pale books look like white leftovers, so edge cleaning skips them: [left, top, right, bottom].
const books = { 'playful_wink_.png': [335, 310, 450, 445], 'laughing.png': [318, 340, 392, 465], 'sad.png': [322, 388, 370, 495] }

const browser = await chromium.launch({ executablePath: process.env.QUEST_BROWSER_PATH })
try {
  const page = await browser.newPage()
  for (const name of (await readdir(source)).filter(file => file.endsWith('.png'))) {
    const png = await readFile(new URL(name, source))
    const overlay = await readFile(new URL('overlays/' + name, source)).catch(() => null)
    const webp = await page.evaluate(async ({ data, overlay, book, maxHeight }) => {
      async function load(data) {
        const image = new Image()
        image.src = 'data:image/png;base64,' + data
        await image.decode()
        return image
      }

      // Peel white leftovers inwards from the transparent edge and neutralise magenta spill.
      function cleanEdges(image) {
        const canvas = document.createElement('canvas')
        const { naturalWidth: width, naturalHeight: height } = image
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')
        context.drawImage(image, 0, 0)
        const pixels = context.getImageData(0, 0, width, height)
        const { data } = pixels
        const onEdge = at => {
          const x = at % width, y = (at - x) / width
          return x === 0 || y === 0 || x === width - 1 || y === height - 1 ||
            [at - 1, at + 1, at - width, at + width].some(next => data[next * 4 + 3] < 40)
        }
        const small = height < maxHeight
        const inBook = at => book && at % width >= book[0] && at % width <= book[2] &&
          at >= book[1] * width && at < (book[3] + 1) * width
        for (let pass = 0; small && pass < 5; pass++) {
          const peel = []
          for (let at = 0; at < width * height; at++) {
            const [r, g, b, a] = data.subarray(at * 4, at * 4 + 4)
            const low = Math.min(r, g, b)
            if (a >= 40 && low > 150 - pass * 5 && Math.max(r, g, b) - low < 14 && !inBook(at) && onEdge(at)) peel.push(at)
          }
          for (const at of peel) data[at * 4 + 3] = 0
        }
        const reach = 8
        for (let at = 0; at < width * height; at++) {
          const [r, g, b, a] = data.subarray(at * 4, at * 4 + 4)
          if (!a || Math.min(r, b) - g < 12) continue
          const x = at % width
          const near = [-reach, reach].some(step => x + step < 0 || x + step >= width || data[(at + step) * 4 + 3] < 40 ||
            (data[(at + step * width) * 4 + 3] ?? 0) < 40)
          if (near) data[at * 4] = data[at * 4 + 2] = g
        }
        if (small) {
          // Hard cut-outs look jagged; soften only the outline.
          const alpha = Uint8Array.from({ length: width * height }, (_, at) => data[at * 4 + 3])
          for (let at = width; at < width * (height - 1); at++) {
            if (!alpha[at]) continue
            const around = [at - 1, at + 1, at - width, at + width].reduce((sum, next) => sum + alpha[next], 0)
            if (around < 1000) data[at * 4 + 3] = Math.min(alpha[at], (alpha[at] * 2 + around) / 6)
          }
        }
        context.putImageData(pixels, 0, 0)
        return canvas
      }

      const image = await load(data)
      const scale = Math.min(1, maxHeight / image.naturalHeight)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(image.naturalWidth * scale)
      canvas.height = Math.round(image.naturalHeight * scale)
      const context = canvas.getContext('2d')
      context.imageSmoothingQuality = 'high'
      context.drawImage(cleanEdges(image), 0, 0, canvas.width, canvas.height)
      if (overlay) context.drawImage(await load(overlay), 0, 0, canvas.width, canvas.height)
      const url = canvas.toDataURL('image/webp', .88)
      if (!url.startsWith('data:image/webp')) throw new Error('This browser cannot encode WebP')
      return url.split(',')[1]
    }, { data: png.toString('base64'), overlay: overlay?.toString('base64'), book: books[name], maxHeight })
    const output = Buffer.from(webp, 'base64')
    await writeFile(new URL(name.replace(/\.png$/, '.webp'), target), output)
    console.log(name, Math.round(png.length / 1024) + ' KB ->', Math.round(output.length / 1024) + ' KB')
  }
} finally {
  await browser.close()
}
