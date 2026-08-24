/**
 * contrast-check.mjs — Puppeteer script to run the contrast harness and
 * capture screenshots.
 *
 * Usage: node scripts/contrast-check.mjs
 * Requires: dev server running on localhost:5173
 */

import puppeteer from 'puppeteer'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SHOTS_DIR = path.resolve(__dirname, '..', 'shots')
const URL = 'http://localhost:5173/'

fs.mkdirSync(SHOTS_DIR, { recursive: true })

async function main() {
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
    defaultViewport: { width: 1600, height: 900 },
  })
  const page = await browser.newPage()
  
  console.log('Navigating to', URL)
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 })
  
  // Wait for the 3D scene to initialize
  console.log('Waiting for scene...')
  await new Promise(r => setTimeout(r, 5000))
  
  // Load the harness
  console.log('Loading harness...')
  const harnessCode = fs.readFileSync(path.resolve(__dirname, 'harness.js'), 'utf-8')
  await page.evaluate(harnessCode)
  await new Promise(r => setTimeout(r, 1000))
  
  // Check harness loaded
  const ready = await page.evaluate(() => window.__harnessReady)
  console.log('Harness ready:', ready)
  
  // Run contrast measurement
  console.log('Running contrast sweep...')
  await page.evaluate(() => window.__runContrast())
  
  // Wait for it to complete (it scrolls through all chapters)
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 1500))
    const done = await page.evaluate(() => window.__cRes !== null && window.__cRes !== undefined)
    if (done) break
    if (i % 5 === 0) console.log(`  waiting... (${i * 1.5}s)`)
  }
  
  const results = await page.evaluate(() => JSON.stringify(window.__cRes, null, 2))
  console.log('\n=== CONTRAST RESULTS ===')
  console.log(results)
  
  fs.writeFileSync(path.join(SHOTS_DIR, 'contrast-results.json'), results)
  
  // Now take screenshots at chapter 01 (intro) and chapter 04 (technology)
  const maxScroll = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
  
  // Chapter 01 (intro) — progress 0
  console.log('\nCapturing Chapter 01 (Intro)...')
  await page.evaluate(() => window.scrollTo(0, 0))
  await new Promise(r => setTimeout(r, 2000))
  await page.screenshot({ path: path.join(SHOTS_DIR, 'ch01_intro_after.png'), fullPage: false })
  
  // Chapter 04 (technology) — progress 0.52
  console.log('Capturing Chapter 04 (Technology)...')
  await page.evaluate((max) => window.scrollTo(0, 0.52 * max), maxScroll)
  await new Promise(r => setTimeout(r, 2000))
  await page.screenshot({ path: path.join(SHOTS_DIR, 'ch04_technology_after.png'), fullPage: false })
  
  // Chapter 03 (design) — for OG image capture
  console.log('Capturing Chapter 03 (Design) for OG image...')
  await page.evaluate((max) => window.scrollTo(0, 0.34 * max), maxScroll)
  await new Promise(r => setTimeout(r, 2000))
  await page.screenshot({ path: path.join(SHOTS_DIR, 'ch03_design_og.png'), fullPage: false })
  
  await browser.close()
  console.log('\nDone. Results and screenshots saved to shots/')
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
