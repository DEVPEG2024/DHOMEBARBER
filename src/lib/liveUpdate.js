// Mises à jour à distance des apps (iOS, Android), par le module libre @capgo/capacitor-updater
// utilisé sans service Capgo : ni statistiques ni vérification chez eux (capacitor.config.ts),
// la version vient du site (https://dhomebarber.fr/ota/manifest.json, écrit à chaque build).
// Règles : src/lib/liveUpdatePolicy.js ; détail : docs/fonctions/mises-a-jour-a-distance.md
//
// - `notifyAppReady()` dès le lancement : sans lui, le module croit la version cassée et revient
//   à la précédente au bout de `appReadyTimeout` (une version qui ne démarre pas est ainsi
//   annulée seule, puis jamais retéléchargée sur cet appareil).
// - Vérification 4 s après le lancement, puis au retour au premier plan (15 min au moins entre
//   deux) ; seuls les fichiers modifiés sont téléchargés ; la version est prise au prochain
//   passage en arrière-plan ou au prochain lancement (`next`), à la même page
//   (`keepUrlPathAfterReload`), jamais pendant que la personne se sert de l'app.
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { App } from '@capacitor/app';
import { isNative, platform } from '@/lib/capacitor';
import { reportError } from '@/lib/analytics';
import {
  LIVE_UPDATE_MANIFEST_URL,
  decideUpdate,
  manifestEntries,
  parseManifest,
  versionTime,
} from '@/lib/liveUpdatePolicy';

/** Version de ce build (`AAAAMMJJhhmmss-<commit>`), posée par vite.config.js. */
export const BUNDLE_VERSION = import.meta.env.VITE_BUNDLE_VERSION || 'dev';

const CHECK_DELAY_MS = 4000;
const RECHECK_MS = 15 * 60 * 1000;
const BUILTIN_KEY = 'dhb-ota-builtin'; // { version, build } : version du build store installé
const FAILED_KEY = 'dhb-ota-failed'; // versions qui n'ont pas démarré sur cet appareil
const MAX_FAILED = 20;

let started = false;
let checking = false;
let lastCheck = 0;
let nativeBuild = null;
let builtinVersion = null;
let failedVersions = [];
const reported = new Set();

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* stockage plein ou refusé */ }
}

// Une remontée par cause et par lancement (Admin → Trafic → « Erreurs de l'app ») ; jamais pour
// une simple coupure réseau
function report(message) {
  if (reported.has(message)) return;
  reported.add(message);
  reportError(new Error(message), { source: 'live-update' });
}

function isNetworkError(err) {
  const text = String(err?.message || err || '');
  return /network|internet|offline|timed? ?out|connection|Load failed|Failed to fetch|NSURLErrorDomain|UnknownHost|SocketTimeout/i.test(text);
}

async function loadNativeBuild() {
  if (nativeBuild !== null) return nativeBuild;
  try {
    const info = await App.getInfo();
    nativeBuild = Number(info?.build);
  } catch {
    nativeBuild = NaN;
  }
  return nativeBuild;
}

// Lancement : version qui tourne, version embarquée par le build store, versions en échec
async function noteLaunch() {
  // En premier, avant toute autre attente : c'est lui qui empêche le retour arrière automatique
  let currentId = null;
  try {
    const { bundle } = await CapacitorUpdater.notifyAppReady();
    currentId = bundle?.id ?? null;
  } catch { /* module absent (build store sans lui) : rien à faire */ }
  const build = await loadNativeBuild();

  // Sur la version embarquée, on la note pour ce build natif : c'est le plancher des retours
  // arrière (jamais en dessous du build store installé)
  if (currentId === 'builtin' && versionTime(BUNDLE_VERSION)) {
    writeJson(BUILTIN_KEY, { version: BUNDLE_VERSION, build });
  }
  const saved = readJson(BUILTIN_KEY, null);
  builtinVersion = saved && saved.build === build ? saved.version : null;

  failedVersions = readJson(FAILED_KEY, []);
  if (!Array.isArray(failedVersions)) failedVersions = [];
  try {
    const failed = await CapacitorUpdater.getFailedUpdate();
    const version = failed?.bundle?.version;
    if (version && !failedVersions.includes(version)) {
      failedVersions = [...failedVersions, version].slice(-MAX_FAILED);
      writeJson(FAILED_KEY, failedVersions);
      report(`Mise à jour à distance annulée : la version ${version} n'a pas démarré`);
    }
  } catch { /* rien d'enregistré */ }
}

async function fetchManifest() {
  const res = await fetch(`${LIVE_UPDATE_MANIFEST_URL}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`manifeste ${res.status}`);
  return parseManifest(await res.json());
}

async function check() {
  if (checking) return;
  checking = true;
  lastCheck = Date.now();
  try {
    const manifest = await fetchManifest();
    if (!manifest) {
      report('Mise à jour à distance : manifeste illisible');
      return;
    }
    const decision = decideUpdate({
      manifest,
      current: BUNDLE_VERSION,
      builtin: builtinVersion,
      failed: failedVersions,
      platform,
      nativeBuild: await loadNativeBuild(),
    });
    if (!decision.download) return;

    // Déjà téléchargée (lancement précédent) : il suffit de la mettre en attente
    const { bundles = [] } = await CapacitorUpdater.list();
    const known = bundles.find((b) => b.version === manifest.version);
    if (known && (known.status === 'downloading' || known.status === 'deleting')) return;
    let bundle = known && (known.status === 'success' || known.status === 'pending') ? known : null;
    // Téléchargement raté plus tôt (réseau, fichier changé entre-temps sur le site) : on le reprend
    if (known && !bundle) await CapacitorUpdater.delete({ id: known.id }).catch(() => {});
    if (!bundle) {
      bundle = await CapacitorUpdater.download({
        url: LIVE_UPDATE_MANIFEST_URL,
        version: manifest.version,
        manifest: manifestEntries(manifest),
      });
    }
    await CapacitorUpdater.next({ id: bundle.id });
  } catch (err) {
    if (!isNetworkError(err)) report(`Mise à jour à distance : ${String(err?.message || err).slice(0, 150)}`);
  } finally {
    checking = false;
  }
}

/** À appeler une fois au lancement, avant tout le reste (main.jsx). Sans effet sur le site. */
export function initLiveUpdate() {
  if (!isNative || started) return;
  started = true;
  noteLaunch().finally(() => setTimeout(check, CHECK_DELAY_MS));
  try {
    App.addListener('resume', () => {
      if (Date.now() - lastCheck >= RECHECK_MS) check();
    });
  } catch { /* écouteur indisponible : vérification au prochain lancement */ }
}
