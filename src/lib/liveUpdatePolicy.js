// Mises à jour à distance des apps (iOS, Android) : règles pures, sans dépendance, lues aussi par
// les vérifications de bout en bout (e2e/mise-a-jour-a-distance.spec.js).
//
// Chaque build du site (Vercel) écrit `dist/ota/manifest.json` (plugin `liveUpdateManifest` de
// vite.config.js) : version du build, empreinte du contenu, liste des fichiers avec leur empreinte
// sha256, build natif minimal ; et `dist/ota/version.json` ({ version, content }), que l'app lit
// sur elle-même pour savoir quelle version tourne. L'app le relit sur https://dhomebarber.fr, télécharge les seuls fichiers qui ont changé
// (les autres sont repris de l'app installée) et passe à la nouvelle version au prochain passage
// en arrière-plan. Détail : docs/fonctions/mises-a-jour-a-distance.md

/** Seule adresse d'où l'app accepte une version : celle du site, jamais une autre. */
export const LIVE_UPDATE_ORIGIN = 'https://dhomebarber.fr';
export const LIVE_UPDATE_MANIFEST_URL = `${LIVE_UPDATE_ORIGIN}/ota/manifest.json`;
/** Fichier de la version qui tourne, lu dans l'app elle-même (adresse relative). */
export const LIVE_UPDATE_VERSION_PATH = '/ota/version.json';

// `AAAAMMJJhhmmss-<commit>` : l'heure du build (UTC) d'abord, comparable comme du texte
const VERSION_RE = /^(\d{14})-([0-9a-z]{1,12})$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const CONTENT_RE = /^[0-9a-f]{16}$/;
const MAX_FILES = 2000;

/** Heure du build portée par une version (« 20261114093000 »), ou null. */
export function versionTime(version) {
  const m = typeof version === 'string' ? VERSION_RE.exec(version) : null;
  return m ? m[1] : null;
}

// Chemin relatif sûr : ni remontée, ni chemin absolu, ni caractère de contrôle
function safePath(path) {
  if (typeof path !== 'string' || !path || path.length > 300) return false;
  if (path.startsWith('/') || path.includes('\\') || /[\u0000-\u001f]/.test(path)) return false;
  return path.split('/').every((part) => part && part !== '.' && part !== '..');
}

/** `ota/version.json` de la version qui tourne : { version, content }, ou null. */
export function parseVersionFile(json) {
  if (!json || typeof json !== 'object') return null;
  if (!versionTime(json.version) || !CONTENT_RE.test(json.content)) return null;
  return { version: json.version, content: json.content };
}

/**
 * Manifeste relu et contrôlé ; null s'il est illisible ou incomplet (l'app ne fait alors rien).
 * Forme : { format: 1, version, content, enabled, minNative: { ios, android },
 *           files: [{ path, hash, size }] }
 */
export function parseManifest(json) {
  if (!json || typeof json !== 'object' || json.format !== 1) return null;
  if (!versionTime(json.version) || !CONTENT_RE.test(json.content)) return null;
  const files = Array.isArray(json.files) ? json.files : null;
  if (!files || !files.length || files.length > MAX_FILES) return null;
  const seen = new Set();
  for (const f of files) {
    if (!f || !safePath(f.path) || !HASH_RE.test(f.hash) || seen.has(f.path)) return null;
    seen.add(f.path);
  }
  if (!seen.has('index.html')) return null;
  const minNative = {};
  for (const p of ['ios', 'android']) {
    const n = Number(json.minNative?.[p]);
    minNative[p] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }
  return {
    version: json.version,
    content: json.content,
    enabled: json.enabled !== false,
    minNative,
    files: files.map((f) => ({ path: f.path, hash: f.hash })),
  };
}

/**
 * Faut-il télécharger la version du manifeste ?
 * - `current` / `currentContent` : version et empreinte du contenu de ce qui tourne ; `builtin` :
 *   version embarquée par le build store installé (null si inconnue) ; `failed` : versions qui
 *   n'ont pas démarré sur cet appareil.
 * - Même contenu (déploiement sans changement de l'app, documentation par exemple) : rien.
 * - On suit la version du site, même plus ancienne (retour arrière sur Vercel), mais jamais
 *   en dessous de celle du build store : sans version connue du build store, plus récente seulement.
 * Renvoie { download: boolean, reason }.
 */
export function decideUpdate({ manifest, current, currentContent = null, builtin = null, failed = [], platform, nativeBuild }) {
  if (!manifest) return { download: false, reason: 'no_manifest' };
  if (!manifest.enabled) return { download: false, reason: 'disabled' };
  if (platform !== 'ios' && platform !== 'android') return { download: false, reason: 'not_native' };
  if (manifest.version === current || manifest.content === currentContent) {
    return { download: false, reason: 'up_to_date' };
  }
  if (failed.includes(manifest.version)) return { download: false, reason: 'failed_before' };
  const build = Number(nativeBuild);
  if (!Number.isFinite(build) || build < manifest.minNative[platform]) {
    return { download: false, reason: 'native_too_old' };
  }
  const target = versionTime(manifest.version);
  const floor = versionTime(builtin) || versionTime(current);
  if (!floor) return { download: false, reason: 'unknown_current' };
  if (target < floor) return { download: false, reason: 'older_than_store' };
  if (!versionTime(builtin) && target === floor) return { download: false, reason: 'up_to_date' };
  return { download: true, reason: 'follow_site' };
}

/** Liste attendue par le module natif : chaque fichier sur le site, avec son empreinte. */
export function manifestEntries(manifest, origin = LIVE_UPDATE_ORIGIN) {
  return manifest.files.map((f) => ({
    file_name: f.path,
    file_hash: f.hash,
    download_url: `${origin}/${f.path.split('/').map(encodeURIComponent).join('/')}`,
  }));
}
