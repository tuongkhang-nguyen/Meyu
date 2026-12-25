// Regenerates the logo files in public/art/brand from the cleaned mascot artwork.
// Run from frontend/: node scripts/build-logo.mjs (QUEST_BROWSER_PATH selects a browser, as in the e2e tests).
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const mascot = (await readFile(new URL('../public/mascots/happy.webp', import.meta.url))).toString('base64')
const target = new URL('../public/art/brand/', import.meta.url)

const image = (scale, x, y) => `<image href="data:image/webp;base64,${mascot}" x="${x}" y="${y}"
  width="${1120 * scale}" height="${2240 * scale}" filter="url(#sticker)"/>`
const star = (x, y, scale, color) => `<path transform="translate(${x} ${y}) scale(${scale})" fill="${color}" stroke="${color}"
  stroke-width="2.5" stroke-linejoin="round" d="M0-10l3 7 7 .8-5.2 5 1.5 7.2L0 6.5-6.3 10l1.5-7.2L-10-2.2l7-.8z"/>`
const defs = clip => `<defs>
  <radialGradient id="green" cx=".4" cy=".3" r=".9"><stop offset="0" stop-color="#5fb48a"/><stop offset="1" stop-color="#2b6a4c"/></radialGradient>
  <filter id="sticker" x="-10%" y="-10%" width="120%" height="120%">
    <feMorphology in="SourceAlpha" operator="dilate" radius="7"/><feGaussianBlur stdDeviation="1.2"/>
    <feComponentTransfer result="edge"><feFuncA type="linear" slope="6" intercept="-2.5"/></feComponentTransfer>
    <feFlood flood-color="#fffdf6"/><feComposite in2="edge" operator="in" result="outline"/>
    <feMerge><feMergeNode in="outline"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter><clipPath id="clip">${clip}</clipPath></defs>`

// The head rises above the badge; everything below its middle stays inside the circle.
const badge = defs('<path d="M-10-10H522V282H480A224 224 0 0 1 32 282H-10z"/>') +
  '<circle cx="256" cy="282" r="224" fill="url(#green)"/>' + star(74, 150, 2.6, '#ffd36b') + star(440, 152, 1.9, '#ffe9ad') +
  `<g clip-path="url(#clip)">${image(.45, 4, -28)}</g>`
// Browser tabs are about 16px wide, so they only get the face.
const face = defs('<circle cx="256" cy="256" r="252"/>') +
  `<circle cx="256" cy="256" r="252" fill="url(#green)"/><g clip-path="url(#clip)">${image(.62, -88, -46)}</g>`

const browser = await chromium.launch({ executablePath: process.env.QUEST_BROWSER_PATH })
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } })
  for (const [name, size, art] of [
    ['meyu-icon.webp', 256, badge], ['meyu-favicon.png', 64, face],
    // Home screens fill transparency with black, so this one has its own background.
    ['meyu-touch.png', 180, `<rect width="512" height="512" fill="#fff6e0"/><g transform="translate(26 26) scale(.9)">${badge}</g>`],
  ]) {
    await page.setContent(`<style>body{margin:0}svg{display:block}</style>
      <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">${art}</svg>`)
    await page.waitForFunction(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))))
    const png = await page.screenshot({ omitBackground: true })
    // Drawn large and halved step by step: the outline filter is jagged at the final size.
    const file = Buffer.from(await page.evaluate(async ({ data, size, type }) => {
      let source = new Image()
      source.src = 'data:image/png;base64,' + data
      await source.decode()
      while (source.width > size) {
        const width = Math.max(size, source.width / 2)
        const canvas = Object.assign(document.createElement('canvas'), { width, height: width })
        const context = canvas.getContext('2d')
        context.imageSmoothingQuality = 'high'
        context.drawImage(source, 0, 0, width, width)
        source = canvas
      }
      return source.toDataURL(type, .92).split(',')[1]
    }, { data: png.toString('base64'), size, type: name.endsWith('.png') ? 'image/png' : 'image/webp' }), 'base64')
    await writeFile(new URL(name, target), file)
    console.log(name, size + 'px', Math.round(file.length / 1024) + 'KB')
  }
} finally {
  await browser.close()
}
