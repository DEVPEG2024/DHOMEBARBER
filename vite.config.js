import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

// ─── Mises à jour à distance des apps (docs/fonctions/mises-a-jour-a-distance.md) ───
// Build natif minimal (iOS : numéro de build, Android : versionCode) pour recevoir ce code à
// distance. À monter DANS LE MÊME COMMIT qu'un changement qui exige un nouveau build store
// (module natif ajouté ou mis à jour, réglage natif lu par le code) : les apps plus anciennes
// gardent alors leur dernière version compatible jusqu'à leur mise à jour par le store.
const LIVE_UPDATE_MIN_NATIVE = { ios: 22, android: 23 }

// `AAAAMMJJhhmmss-<commit>` : heure du build (UTC) puis commit (Vercel : VERCEL_GIT_COMMIT_SHA)
function bundleVersion() {
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  let sha = process.env.VERCEL_GIT_COMMIT_SHA || ''
  if (!sha) {
    try {
      sha = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
    } catch { /* hors dépôt git */ }
  }
  sha = sha.toLowerCase().replace(/[^0-9a-z]/g, '').slice(0, 7) || 'local'
  return `${stamp}-${sha}`
}

function listFiles(dir, root = dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) listFiles(full, root, out)
    else if (entry.isFile()) out.push(relative(root, full).split(sep).join('/'))
  }
  return out
}

// Écrit dist/ota/manifest.json une fois tout le build écrit (fichiers de public/ compris) :
// chaque fichier de l'app avec son empreinte sha256, lu par src/lib/liveUpdate.js dans les apps.
// LIVE_UPDATE=off (variable Vercel, puis redéploiement) : manifeste `enabled: false`, les apps
// gardent la version qu'elles ont.
function liveUpdateManifest(version) {
  let outDir
  return {
    name: 'dhb-live-update-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const files = listFiles(outDir)
        .filter((path) => !path.startsWith('ota/'))
        .sort()
        .map((path) => {
          const bytes = readFileSync(join(outDir, path))
          return { path, hash: createHash('sha256').update(bytes).digest('hex'), size: bytes.length }
        })
      const manifest = {
        format: 1,
        version,
        builtAt: new Date().toISOString(),
        enabled: process.env.LIVE_UPDATE !== 'off',
        minNative: LIVE_UPDATE_MIN_NATIVE,
        files,
      }
      mkdirSync(join(outDir, 'ota'), { recursive: true })
      writeFileSync(join(outDir, 'ota', 'manifest.json'), `${JSON.stringify(manifest)}\n`)
    },
  }
}

const BUNDLE_VERSION = bundleVersion()

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
  resolve: {
    alias: {
      '@/': '/src/',
    },
  },
  define: {
    'import.meta.env.VITE_BUNDLE_VERSION': JSON.stringify(BUNDLE_VERSION),
  },
  plugins: [
    react(),
    liveUpdateManifest(BUNDLE_VERSION),
  ]
})
