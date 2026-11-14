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

// Écrit, une fois tout le build écrit (fichiers de public/ compris) :
// - dist/ota/version.json : { version, content } de ce build, lu par l'app sur elle-même (jamais
//   écrit dans le code : la version dans un fichier JS changerait l'empreinte de presque tous les
//   fichiers JS à chaque build, par cascade des imports de Vite, et un déploiement sans changement
//   ferait retélécharger 5 Mo à chaque téléphone) ;
// - dist/ota/manifest.json : chaque fichier de l'app (version.json compris) avec son empreinte
//   sha256, lu par src/lib/liveUpdate.js sur dhomebarber.fr. `content` = empreinte de l'ensemble
//   des fichiers : même contenu, pas de mise à jour, quelle que soit l'heure du build.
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
      const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
      const entry = (path) => {
        const bytes = readFileSync(join(outDir, path))
        return { path, hash: sha256(bytes), size: bytes.length }
      }
      const files = listFiles(outDir).filter((path) => !path.startsWith('ota/')).sort().map(entry)
      const content = sha256(files.map((f) => `${f.path}:${f.hash}`).join('\n')).slice(0, 16)
      mkdirSync(join(outDir, 'ota'), { recursive: true })
      writeFileSync(join(outDir, 'ota', 'version.json'), `${JSON.stringify({ version, content })}\n`)
      const manifest = {
        format: 1,
        version,
        content,
        builtAt: new Date().toISOString(),
        enabled: process.env.LIVE_UPDATE !== 'off',
        minNative: LIVE_UPDATE_MIN_NATIVE,
        files: [...files, entry('ota/version.json')],
      }
      writeFileSync(join(outDir, 'ota', 'manifest.json'), `${JSON.stringify(manifest)}\n`)
    },
  }
}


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
  plugins: [
    react(),
    liveUpdateManifest(bundleVersion()),
  ]
})
