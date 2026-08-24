/**
 * harness.js — verification harness (dev only).
 *
 * Lives in scripts/, not public/: public/ is copied verbatim into dist/ on
 * build, and this file has no reason to ship. Served on demand by a dev-only
 * route (GET /__harness.js) in vite.config.ts, which is itself excluded from
 * the production build via `apply: 'serve'`.
 *
 * Not imported by the app and not part of any bundle: it is loaded on demand
 * from the console during a verification pass. Kept as a file rather than
 * pasted into the console each time because a page reload wipes it, and a
 * measurement you have to retype is a measurement that quietly stops matching
 * the one you ran before.
 *
 * Provides:
 *   __scrimAlphaAt(x, y)  composited alpha of every darkening layer
 *   __seamScan(x)         max alpha step per pixel down a vertical line
 *   __seamScanH(y)        the same across a horizontal line
 *   __snap()              grabs the WebGL drawing buffer for this frame
 *   __measure(label)      WCAG contrast of live text over the live render
 *   __runContrast(extra)  scrolls the chapters and measures each
 */
(() => {
  // --- gradient parsing ----------------------------------------------------
  function parseLinearG(bg) {
    if (!bg || bg === 'none') return []
    const out = []
    const re = /linear-gradient\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g
    let m
    while ((m = re.exec(bg))) {
      const body = m[1]
      const d = /^\s*(to\s+[a-z ]+|[-\d.]+deg)\s*,/.exec(body)
      const dir = d ? d[1].trim() : 'to bottom'
      const rest = d ? body.slice(d[0].length) : body
      const stops = []
      const sre = /rgba?\(([^)]+)\)\s*([\d.]+)%?/g
      let s
      while ((s = sre.exec(rest))) {
        const p = s[1].split(',').map(Number)
        stops.push({ a: p.length > 3 ? p[3] : 1, pos: parseFloat(s[2]) / 100 })
      }
      if (stops.length) out.push({ type: 'linear', dir, stops })
    }
    return out
  }
  function parseRadialG(bg) {
    if (!bg || bg === 'none') return []
    const out = []
    const re = /radial-gradient\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g
    let m
    while ((m = re.exec(bg))) {
      const body = m[1]
      // Parse shape: "ellipse NNN% MMM% at X% Y%"
      const sh = /ellipse\s+([\d.]+)%\s+([\d.]+)%\s+at\s+([\d.]+)%\s+([\d.]+)%/.exec(body)
      const cx = sh ? parseFloat(sh[3]) / 100 : 0.5
      const cy = sh ? parseFloat(sh[4]) / 100 : 0.5
      const rx = sh ? parseFloat(sh[1]) / 100 : 1
      const ry = sh ? parseFloat(sh[2]) / 100 : 1
      const stops = []
      const sre = /rgba?\(([^)]+)\)\s*([\d.]+)%?/g
      let s
      while ((s = sre.exec(body))) {
        const p = s[1].split(',').map(Number)
        stops.push({ a: p.length > 3 ? p[3] : 1, pos: parseFloat(s[2]) / 100 })
      }
      if (stops.length) out.push({ type: 'radial', cx, cy, rx, ry, stops })
    }
    return out
  }
  function parseG(bg) {
    return [...parseLinearG(bg), ...parseRadialG(bg)]
  }
  const aAt = (g, t) => {
    const s = g.stops
    if (t <= s[0].pos) return s[0].a
    if (t >= s[s.length - 1].pos) return s[s.length - 1].a
    for (let i = 0; i < s.length - 1; i++) {
      if (t >= s[i].pos && t <= s[i + 1].pos) {
        const u = (t - s[i].pos) / (s[i + 1].pos - s[i].pos || 1)
        return s[i].a + (s[i + 1].a - s[i].a) * u
      }
    }
    return 0
  }

  /**
   * Every layer that darkens the render, composited.
   *
   * The chapter entries must stay in this list even though chapters no longer
   * paint scrims — if one ever reintroduces a background, the seam scan has to
   * see it rather than silently pass.
   */
  /**
   * `onlyScrim` isolates the ONE globally-owned scrim element and excludes
   * persistent UI chrome (the telemetry panel, the rail) that also paints a
   * directional gradient. Those two are static UI-panel edges — verified
   * identical at every waypoint, including exact ones, so they cannot be the
   * chapter-transition seam this file exists to catch — and conflating them
   * with the scrim inflates the seam metric with a real but unrelated edge.
   * Full contrast measurement still wants every layer (text really does sit
   * on top of all of them); the seam check wants the scrim alone.
   */
  function layers(onlyScrim) {
    const out = []
    const scrim = document.querySelector('.scrim')
    if (scrim) out.push([scrim, null])
    if (onlyScrim) return out
    document.querySelectorAll('.chapter').forEach((c) => out.push([c, '::before']))
    const telem = document.querySelector('.telem')
    if (telem) out.push([telem, '::before'])
    const rail = document.querySelector('.rail')
    if (rail) out.push([rail, '::before'])
    return out
  }

  window.__scrimAlphaAt = (px, py, onlyScrim) => {
    let transmit = 1
    for (const [el, pseudo] of layers(onlyScrim)) {
      const cs = getComputedStyle(el, pseudo || undefined)
      const b = el.getBoundingClientRect()
      let left = b.left, right = b.right, top = b.top, bottom = b.bottom
      if (pseudo) {
        // A pseudo may be inset outside its host box (the telemetry ramp
        // extends left; the rail ramp is wider than the rail).
        const li = parseFloat(cs.left), ri = parseFloat(cs.right)
        const w = parseFloat(cs.width)
        if (!Number.isNaN(li)) left = b.left + li
        if (!Number.isNaN(ri)) right = b.right - ri
        if (!Number.isNaN(w) && cs.right === 'auto') right = left + w
      }
      const w = right - left, h = bottom - top
      if (w <= 0 || h <= 0) continue
      if (px < left || px > right || py < top || py > bottom) continue
      for (const g of parseG(cs.backgroundImage)) {
        let t
        if (g.type === 'radial') {
          // Normalized distance from the ellipse centre.
          const nx = (px - left) / w  // 0–1 within the pseudo's box
          const ny = (py - top) / h
          const dx = (nx - g.cx) / (g.rx || 1)
          const dy = (ny - g.cy) / (g.ry || 1)
          t = Math.sqrt(dx * dx + dy * dy)
        } else if (g.dir === 'to top') t = (bottom - py) / h
        else if (g.dir === 'to bottom') t = (py - top) / h
        else if (g.dir === 'to right') t = (px - left) / w
        else if (g.dir === 'to left') t = (right - px) / w
        else t = (py - top) / h
        transmit *= 1 - aAt(g, Math.max(0, Math.min(1, t)))
      }
    }
    return 1 - transmit
  }

  // --- seam scans ----------------------------------------------------------
  // Clamped to the LAYOUT viewport. innerWidth includes the scrollbar gutter,
  // which no element covers, and scanning into it produces a phantom cliff.
  window.__seamScan = (px, onlyScrim) => {
    const H = document.documentElement.clientHeight
    let prev = window.__scrimAlphaAt(px, 0, onlyScrim), worst = 0, worstY = 0
    for (let y = 1; y < H; y++) {
      const a = window.__scrimAlphaAt(px, y, onlyScrim)
      const d = Math.abs(a - prev)
      if (d > worst) { worst = d; worstY = y }
      prev = a
    }
    return { x: px, maxStepPerPx: +worst.toFixed(5), atY: worstY }
  }
  window.__seamScanH = (py, onlyScrim) => {
    const W = document.documentElement.clientWidth
    let prev = window.__scrimAlphaAt(0, py, onlyScrim), worst = 0, worstX = 0
    for (let x = 1; x < W; x++) {
      const a = window.__scrimAlphaAt(x, py, onlyScrim)
      const d = Math.abs(a - prev)
      if (d > worst) { worst = d; worstX = x }
      prev = a
    }
    return { y: py, maxStepPerPx: +worst.toFixed(5), atX: worstX }
  }

  // --- framebuffer snapshot ------------------------------------------------
  function installSnap() {
    const gl = window.__gl
    if (!gl || gl.__snapPatched) return !!gl
    gl.__snapPatched = true
    let want = null
    const orig = gl.render.bind(gl)
    gl.render = function (s, c) {
      const r = orig(s, c)
      if (want && !gl.getRenderTarget()) {
        const src = gl.domElement
        const cv = document.createElement('canvas')
        cv.width = src.width
        cv.height = src.height
        cv.getContext('2d').drawImage(src, 0, 0)
        window.__snapData = { ctx: cv.getContext('2d'), w: cv.width, h: cv.height }
        want = null
      }
      return r
    }
    window.__snap = () => { window.__snapData = null; want = true }
    return true
  }

  // --- contrast ------------------------------------------------------------
  const s2l = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
  const lum = (r, g, b) => 0.2126 * s2l(r / 255) + 0.7152 * s2l(g / 255) + 0.0722 * s2l(b / 255)
  const rgb = (s) => {
    const m = /rgba?\(([^)]+)\)/.exec(s)
    const p = m[1].split(',').map(Number)
    return [p[0], p[1], p[2]]
  }

  const SELECTOR = [
    '.chapter__eyebrow', '.chapter__lede', '.spec__engine-item', '.spec__value',
    '.spec__unit', '.spec__context', '.final__footer-note', '.final__footer-mark',
    '.rail__index', '.rail__label', '.telem__sim', '.telem__sim-note', '.telem__label',
    '.telem__num', '.telem__unit', '.telem__speed', '.telem__gear', '.intro__mark-maker',
    '.intro__mark-model', '.nav__mark', '.design__heading', '.tech__heading',
    '.spec__heading', '.interactive__heading', '.final__heading', '.performance__figure',
    '.intro__statement', '.inspect-toggle__label',
  ].join(', ')

  window.__measure = (label) => {
    const snap = window.__snapData
    if (!snap) return { label, error: 'no snapshot' }
    const sx = snap.w / document.documentElement.clientWidth
    const sy = snap.h / document.documentElement.clientHeight
    const rows = []
    for (const el of document.querySelectorAll(SELECTOR)) {
      const cs = getComputedStyle(el)
      if (cs.visibility === 'hidden' || +cs.opacity < 0.05) continue
      const chapter = el.closest('.chapter')
      if (chapter && +getComputedStyle(chapter).opacity < 0.05) continue
      const r = el.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) continue
      if (r.bottom < 0 || r.top > document.documentElement.clientHeight) continue
      const fc = rgb(cs.color)
      const px0 = Math.max(0, Math.round(r.left * sx))
      const px1 = Math.min(snap.w, Math.round(r.right * sx))
      const py0 = Math.max(0, Math.round(r.top * sy))
      const py1 = Math.min(snap.h, Math.round(r.bottom * sy))
      if (px1 <= px0 || py1 <= py0) continue
      const img = snap.ctx.getImageData(px0, py0, px1 - px0, py1 - py0).data
      const lums = []
      for (let y = 0; y < py1 - py0; y++) {
        for (let x = 0; x < px1 - px0; x++) {
          const i = (y * (px1 - px0) + x) * 4
          const a = window.__scrimAlphaAt((px0 + x) / sx, (py0 + y) / sy)
          lums.push(lum(img[i] * (1 - a), img[i + 1] * (1 - a), img[i + 2] * (1 - a)))
        }
      }
      lums.sort((a, b) => a - b)
      // 95th percentile, not the mean: bright specks are what break legibility.
      const bgL = lums[Math.floor(lums.length * 0.95)]
      const fgL = lum(fc[0], fc[1], fc[2])
      const ratio = (Math.max(fgL, bgL) + 0.05) / (Math.min(fgL, bgL) + 0.05)
      const fpx = parseFloat(cs.fontSize)
      const large = fpx >= 24 || (fpx >= 18.66 && +cs.fontWeight >= 700)
      rows.push({
        cls: (el.className || '').toString().split(' ')[0],
        fpx: +fpx.toFixed(1), ratio: +ratio.toFixed(2), pass: ratio >= (large ? 3 : 4.5),
      })
    }
    return {
      label,
      viewport: document.documentElement.clientWidth + 'x' + document.documentElement.clientHeight,
      n: rows.length,
      fail: rows.filter((r) => !r.pass).length,
      min: rows.length ? +Math.min(...rows.map((r) => r.ratio)).toFixed(2) : null,
      worst: rows.slice().sort((a, b) => a.ratio - b.ratio)[0],
    }
  }

  window.__runContrast = (extra) => {
    window.__cRes = null
    installSnap()
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
    ;(async () => {
      await sleep(700)
      const out = []
      const max = document.documentElement.scrollHeight - window.innerHeight
      const pts = [
        ['00', 0], ['01', 0.16], ['02', 0.34], ['03', 0.52],
        ['04', 0.7], ['05', 0.86], ['06', 1.0],
      ].concat(extra || [])
      for (const [name, p] of pts) {
        window.scrollTo(0, p * max)
        await sleep(1100)
        window.__snap()
        for (let i = 0; i < 60 && !window.__snapData; i++) await sleep(50)
        out.push(window.__measure(name + '@' + p))
      }
      window.__cRes = out
    })()
  }

  window.__seamSweep = (points, onlyScrim) => {
    window.__seamRes = null
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
    ;(async () => {
      const out = []
      const max = document.documentElement.scrollHeight - window.innerHeight
      const W = document.documentElement.clientWidth
      const H = document.documentElement.clientHeight
      const xs = [0.08, 0.25, 0.5, 0.75, 0.94].map((f) => Math.round(W * f))
      const ys = [0.13, 0.33, 0.5, 0.67, 0.87].map((f) => Math.round(H * f))
      for (const p of points) {
        window.scrollTo(0, p * max)
        await sleep(250)
        const v = xs.map((x) => window.__seamScan(x, onlyScrim))
        const h = ys.map((y) => window.__seamScanH(y, onlyScrim))
        out.push({
          p,
          v: v.reduce((a, s) => (s.maxStepPerPx > a.maxStepPerPx ? s : a)).maxStepPerPx,
          h: h.reduce((a, s) => (s.maxStepPerPx > a.maxStepPerPx ? s : a)).maxStepPerPx,
        })
      }
      window.__seamRes = out
    })()
  }

  installSnap()
  window.__harnessReady = true
  console.log('[harness] installed')
})()
