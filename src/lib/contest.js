/**
 * Jeu concours (contrat : docs/fonctions/concours-contrat.md) : client des routes `/contests` du
 * serveur (routes/contests.js), drapeau `features.contest` (+ build natif minimum
 * `features.contestNative`, règle Apple 2.5.19), horloge du serveur et utilitaires d'affichage.
 *
 * Clés React Query sous le préfixe `['contest', …]` (une invalidation de `CONTEST_KEY` relit tout
 * sauf le drapeau) :
 *   useContestFeature()          → { enabled, ready }
 *   useCurrentContest()          → `GET /contests/current`
 *   useContestLive(id)           → `GET /contests/:id/live` (toutes les 1,5 s, page visible)
 *   useServerNow(offsetMs)       → heure du serveur qui avance chaque seconde
 */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { App } from '@capacitor/app';
import { API_SERVER_URL, resolvedAppId, apiRequest, apiUrl } from '@/api/apiClient';
import { isNative, platform } from '@/lib/capacitor';

export const CONTEST_KEY = ['contest'];
export const CONTEST_FEATURE_KEY = ['contest-feature'];
export const CONTEST_CURRENT_KEY = ['contest', 'current'];
export const contestLiveKey = (id) => ['contest', 'live', String(id || '')];
export const CONTEST_ADMIN_KEY = ['contest', 'admin'];
export const contestEntriesKey = (id) => ['contest', 'entries', String(id || '')];

export const CONTEST_RULES_PATH = '/concours/reglement';
export const CONTEST_LIVE_PATH = '/concours/direct';
export const CONTEST_PUBLIC_RULES_URL = 'https://dhomebarber.fr/concours';
/** Lien envoyé aux amis (jamais `window.location.origin` : capacitor://localhost dans les apps). */
export const APP_DOWNLOAD_URL = 'https://dhomebarber.fr/app';

/** Durée du défilé entre le tirage et l'arrêt sur la carte (le serveur donne `reveal_at`, ceci n'est qu'un repli). */
export const SPIN_MS = 9000;
/** La notification part 5 min avant le tirage. */
export const NOTIFY_BEFORE_MS = 5 * 60 * 1000;

// ─── Drapeau ────────────────────────────────────────────────────────

let nativeBuildPromise = null;
/** Numéro du build natif installé (iOS CFBundleVersion, Android versionCode), NaN si illisible. */
function readNativeBuild() {
  if (!nativeBuildPromise) {
    nativeBuildPromise = App.getInfo()
      .then((info) => Number(info?.build))
      .catch(() => NaN);
  }
  return nativeBuildPromise;
}

/**
 * Le concours est-il montré sur cet appareil ? Site : `features.contest === true`. App : en plus,
 * build natif ≥ minimum de sa plateforme (`features.contestNative`, 0 = toutes les apps) ; avec
 * `{ ignoreNative: true }`, le seul drapeau du serveur (règlement : obligation légale, pas une
 * fonction nouvelle). **Rejette sur une panne** (réseau, 5xx : React Query réessaie, la dernière
 * valeur lue reste) ; une réponse lue qui dit faux, un drapeau absent ou un build illisible = faux
 * (la publication du fil reste alors une publication normale, la participation par ❤️ marche partout).
 */
export async function fetchContestFeature({ ignoreNative = false } = {}) {
  const res = await fetch(`${API_SERVER_URL}/api/apps/public/prod/public-settings/by-id/${resolvedAppId}`);
  if (res.status >= 500) throw new Error(`Paramètres publics : ${res.status}`);
  if (!res.ok) return false;
  const data = await res.json().catch(() => null);
  if (!data) throw new Error('Paramètres publics illisibles');
  const f = data.features || {};
  if (f.contest !== true) return false;
  if (!isNative || ignoreNative) return true;
  const min = Number(f.contestNative?.[platform]);
  if (!Number.isFinite(min)) return false;
  if (min <= 0) return true;
  const build = await readNativeBuild();
  return Number.isFinite(build) && build >= min;
}

/**
 * `{ enabled, ready, failed }` : `enabled` faux tant que rien n'est chargé ; `failed` vrai quand la
 * lecture a échoué sans aucune valeur (panne) — à traiter comme « Pas de connexion », jamais comme
 * « pas de concours ». `{ ignoreNative: true }` : drapeau du serveur seul (page du règlement).
 */
export function useContestFeature({ ignoreNative = false } = {}) {
  const { data, isFetched, isError } = useQuery({
    queryKey: ignoreNative ? [...CONTEST_FEATURE_KEY, 'server'] : CONTEST_FEATURE_KEY,
    queryFn: () => fetchContestFeature({ ignoreNative }),
    staleTime: 5 * 60 * 1000,
    retry: 3,
    retryDelay: (n) => Math.min(1000 * 2 ** n, 8000),
  });
  return { enabled: data === true, ready: isFetched || data !== undefined, failed: isError && data === undefined };
}

// ─── Lectures ───────────────────────────────────────────────────────

export const fetchCurrentContest = () => apiRequest('GET', apiUrl('/contests/current'));
export const fetchContestLive = (id) => apiRequest('GET', apiUrl(`/contests/${encodeURIComponent(id)}/live`));

/**
 * Concours courant : relu toutes les 30 s, toutes les 5 s dans les 5 dernières minutes et pendant le
 * direct. `slow: true` (page du direct, qui lit l'état par `useContestLive`) : toujours 30 s, pour
 * ménager la base quand des centaines de téléphones regardent.
 */
export function useCurrentContest({ enabled = true, slow = false } = {}) {
  return useQuery({
    queryKey: CONTEST_CURRENT_KEY,
    queryFn: fetchCurrentContest,
    enabled,
    staleTime: 15 * 1000,
    refetchInterval: (query) => {
      if (slow) return 30000;
      const phase = query.state.data?.contest?.phase;
      return phase === 'soon' || phase === 'live' ? 5000 : 30000;
    },
  });
}

function usePageVisible() {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return visible;
}

/** Vue du direct, relue toutes les 1,5 s tant que la page est visible. */
export function useContestLive(id, { enabled = true } = {}) {
  const visible = usePageVisible();
  return useQuery({
    queryKey: contestLiveKey(id),
    queryFn: () => fetchContestLive(id),
    enabled: enabled && !!id,
    staleTime: 1000,
    refetchInterval: visible ? 1500 : false,
    refetchIntervalInBackground: false,
  });
}

// ─── Envois ─────────────────────────────────────────────────────────

/** `{ server_now, me, participants, likes }` ; erreurs `bad_instagram`, `rules_required`, `staff_account`, `closed`. */
export const enterContest = (id, { instagram, accept_rules }) =>
  apiRequest('POST', apiUrl(`/contests/${encodeURIComponent(id)}/enter`), { instagram, accept_rules });

// Admin (requireAdmin)
export const listContestsAdmin = () => apiRequest('GET', apiUrl('/contests/admin'));
export const createContest = (body) => apiRequest('POST', apiUrl('/contests'), body);
export const updateContest = (id, body) => apiRequest('PATCH', apiUrl(`/contests/${encodeURIComponent(id)}`), body);
export const listContestEntries = (id) => apiRequest('GET', apiUrl(`/contests/${encodeURIComponent(id)}/entries`));
export const updateContestEntry = (id, entryId, body) =>
  apiRequest('PATCH', apiUrl(`/contests/${encodeURIComponent(id)}/entries/${encodeURIComponent(entryId)}`), body);
export const drawContest = (id) => apiRequest('POST', apiUrl(`/contests/${encodeURIComponent(id)}/draw`), {});
export const checkContestDraw = (id, drawId, body) =>
  apiRequest('PATCH', apiUrl(`/contests/${encodeURIComponent(id)}/draws/${encodeURIComponent(drawId)}`), body);
export const confirmContestDraw = (id, drawId) =>
  apiRequest('POST', apiUrl(`/contests/${encodeURIComponent(id)}/draws/${encodeURIComponent(drawId)}/confirm`), {});
export const rejectContestDraw = (id, drawId, body = {}) =>
  apiRequest('POST', apiUrl(`/contests/${encodeURIComponent(id)}/draws/${encodeURIComponent(drawId)}/reject`), body);

// ─── Heure du serveur ───────────────────────────────────────────────

/** Décalage (ms) entre l'heure du serveur et celle de l'appareil ; 0 si `server_now` est illisible. */
export function serverOffset(serverNowIso, receivedAtMs = Date.now()) {
  const t = Date.parse(serverNowIso || '');
  return Number.isFinite(t) ? t - receivedAtMs : 0;
}

/** Heure du serveur (ms), relue toutes les `tickMs`. */
export function useServerNow(offsetMs = 0, tickMs = 1000) {
  const [now, setNow] = useState(() => Date.now() + offsetMs);
  useEffect(() => {
    setNow(Date.now() + offsetMs);
    const t = setInterval(() => setNow(Date.now() + offsetMs), tickMs);
    return () => clearInterval(t);
  }, [offsetMs, tickMs]);
  return now;
}

// ─── Utilitaires purs ───────────────────────────────────────────────

const INSTAGRAM_RE = /^[a-z0-9._]{1,30}$/;
/** Premiers segments d'un lien Instagram qui ne sont pas un profil (publication, reel, story…). */
const INSTAGRAM_NOT_PROFILE = new Set(['p', 'reel', 'reels', 'stories', 'explore', 'tv', 'accounts']);

/**
 * « @Mehdi.DHB », « instagram.com/mehdi.dhb/ », « https://m.instagram.com/mehdi.dhb », « instagr.am/… »
 * → « mehdi.dhb » ; '' si invalide ou si le lien n'est pas un profil. **Copie exacte** de
 * `normalizeInstagram` du serveur (lib/contests.js), qui renvoie null là où celle-ci renvoie ''.
 */
export function normalizeInstagram(raw) {
  if (typeof raw !== 'string') return '';
  let s = raw.replace(/\s+/g, '').toLowerCase();
  const link = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/+/.exec(s);
  if (link) {
    s = s.slice(link[0].length);
    const first = s.split(/[/?#]/)[0];
    if (INSTAGRAM_NOT_PROFILE.has(first)) return '';
  }
  s = s.replace(/[/?#].*$/, '').replace(/^@+/, '');
  return INSTAGRAM_RE.test(s) ? s : '';
}

export const instagramProfileUrl = (handle) => `https://www.instagram.com/${encodeURIComponent(handle || '')}`;

/**
 * Phase sur l'heure du serveur. Celle que le serveur a donnée prime quand elle est plus avancée
 * (`live` dès qu'un tour est tiré, même avant l'heure ; `done`) : l'horloge ne fait qu'avancer
 * `open` → `soon` → `live` entre deux lectures.
 */
export function contestPhase(contest, nowMs) {
  if (!contest) return null;
  if (contest.status === 'done' || contest.phase === 'done') return 'done';
  if (contest.phase === 'live') return 'live';
  const draw = Date.parse(contest.draw_at || '');
  if (!Number.isFinite(draw)) return contest.phase || 'open';
  if (nowMs >= draw) return 'live';
  if (nowMs >= draw - NOTIFY_BEFORE_MS) return 'soon';
  return 'open';
}

/** 215 → « N° 0215 ». */
export function formatTicket(n) {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? `N° ${String(Math.trunc(v)).padStart(4, '0')}` : 'N° —';
}

const PARIS = 'Europe/Paris';

/** « jeu. 24 déc. à 18 h » / « jeu. 24 déc. à 18 h 30 » (heure de Paris). */
export function formatDrawDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  const [h, m] = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(d).split(':');
  return `${day} à ${Number(h)} h${m && m !== '00' ? ` ${m}` : ''}`;
}

/** « 18:00 » (heure de Paris). */
export function formatDrawClock(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
}

/** ms → { days, hours, minutes, seconds, total } (jamais négatif). */
export function countdownParts(ms) {
  const total = Math.max(0, Math.floor(Number(ms) / 1000) || 0);
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
    total,
  };
}

/** Message lisible d'une erreur des routes du concours (message du serveur tel quel s'il y en a un). */
export function contestErrorMessage(err) {
  const code = err?.data?.code || err?.code;
  const server = err?.data?.error || err?.data?.message;
  if (server && typeof server === 'string') return server;
  switch (code) {
    case 'bad_instagram': return 'Ce pseudo Instagram n\'est pas valide.';
    case 'rules_required': return 'Accepte le règlement pour participer.';
    case 'staff_account': return 'L\'équipe du salon ne participe pas.';
    case 'closed': return 'Les participations sont closes.';
    default:
      return err?.status
        ? 'Une erreur est survenue. Réessaie dans un instant.'
        : 'Pas de connexion internet. Réessaie dans un instant.';
  }
}
