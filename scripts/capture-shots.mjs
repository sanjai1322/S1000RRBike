/**
 * capture-shots.mjs
 *
 * Puppeteer script to capture a perfect shot of each chapter.
 * Usage: node scripts/capture-shots.mjs
 * Requires: dev server running on localhost:5173
 */

import puppeteer from 'puppeteer'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SHOTS_DIR = path.resolve(__dirname, '..', 'chapter-shots')
const URL = 'http://localhost:5173/'

fs.mkdirSync(SHOTS_DIR, { recursive: true })

const WAYPOINTS = [
  { name: '01_Intro', fraction: 0 },
  { name: '02_Specifications', fraction: 0.16 },
  { name: '03_Design', fraction: 0.34 },
  { name: '04_Technology', fraction: 0.52 },
  { name: '05_Performance', fraction: 0.70 },
  { name: '06_Interactive', fraction: 0.86 },
  { name: '07_Final', fraction: 1.0 },
]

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
  
  console.log('Waiting for 3D scene to boot and load...')
  await new Promise(r => setTimeout(r, 6000))
  
  const maxScroll = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
  
  for (const wp of WAYPOINTS) {
    console.log(`Capturing ${wp.name}...`)
    await page.evaluate((max, frac) => window.scrollTo(0, frac * max), maxScroll, wp.fraction)
    
    // Wait for GSAP animations (camera move + text reveal) to settle completely
    await new Promise(r => setTimeout(r, 3500))
    
    await page.screenshot({ 
      path: path.join(SHOTS_DIR, `${wp.name}.png`), 
      fullPage: false 
    })
  }
  
  await browser.close()
  console.log(`\nDone. All screenshots saved to ${SHOTS_DIR}`)
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
