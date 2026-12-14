import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'

/**
 * Dev-only verification endpoints.
 *
 * GET  /__harness.js  serves scripts/harness.js (gradient/contrast/seam
 *      measurement helpers used from the console during verification).
 * POST /__shot         writes a { name, dataUrl } PNG/JPEG into ./shots/.
 *
 * Both live under `scripts/`, NOT `public/`, and are served from a Node
 * handler rather than as static files — `public/` is copied verbatim into
 * `dist/` on build, and a first pass at this put harness.js there, which
 * shipped an unused diagnostic script to production. `apply: 'serve'` keeps
 * this whole plugin (routes and all) out of the production build; serving
 * from `scripts/` means there is no static file for a stray build step to
 * pick up even if that guard were ever removed.
 */
function shotWriter() {
  return {
    name: 'shot-writer',
    apply: 'serve' as const,
    configureServer(server: { middlewares: { use: (fn: unknown) => void } }) {
      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
        if (req.url?.startsWith('/__harness.js') && req.method === 'GET') {
          const file = path.resolve(import.meta.dirname, 'scripts/harness.js')
          res.statusCode = 200
          res.setHeader('content-type', 'application/javascript')
          res.end(fs.readFileSync(file, 'utf-8'))
          return
        }
        if (req.url !== '/__shot' || req.method !== 'POST') return next()
        let body = ''
        req.on('data', (c: Buffer) => {
          body += c
        })
        req.on('end', () => {
          try {
            const { name, dataUrl } = JSON.parse(body)
            const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(dataUrl)
            if (!m) throw new Error('unrecognised data URL')
            const dir = path.resolve(process.cwd(), 'shots')
            fs.mkdirSync(dir, { recursive: true })
            const file = path.join(dir, `${String(name).replace(/[^a-z0-9_-]/gi, '_')}.${m[1] === 'jpeg' ? 'jpg' : 'png'}`)
            fs.writeFileSync(file, Buffer.from(m[2], 'base64'))
            res.statusCode = 200
            res.end(JSON.stringify({ ok: true, file }))
          } catch (e) {
            res.statusCode = 400
            res.end(JSON.stringify({ ok: false, error: String(e) }))
          }
        })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react(), shotWriter()],
  resolve: {
    /**
     * PRODUCTION: `leva` is aliased to a stub.
     *
     * `useControls` cannot be branched around — it is called unconditionally
     * and its return value is the LookConfig the scene renders from — so
     * `<Leva hidden>` would still ship the whole library and leave a real
     * control surface one call away from being visible. The stub resolves
     * every control to its default, which is the tuned value from look.ts,
     * so production renders identically with no library and no panel.
     *
     * Dev is untouched.
     */
    alias: (command === 'build'
      ? { leva: path.resolve(import.meta.dirname, 'src/debug/leva-stub.ts') }
      : {}) as Record<string, string>,
    // leva (and the r3f stack) each resolve their own React during dep
    // pre-bundling, which produces two React instances and an "Invalid hook
    // call" at runtime. Force a single copy.
    dedupe: ['react', 'react-dom', 'three'],
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-dom/client', 'leva'],
  },
}))
