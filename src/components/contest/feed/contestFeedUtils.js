/**
 * Jeu concours, fiche du fil : aides d'affichage propres à la fiche (les règles communes sont dans
 * `src/lib/contest.js`, jamais recopiées ici).
 */
import { useMemo } from 'react';
import { apiRequest, apiUrl } from '@/api/apiClient';
import { countdownParts, serverOffset, useContestFeature, useCurrentContest, APP_DOWNLOAD_URL } from '@/lib/contest';
import { queryFailed } from '@/components/shared/LoadError';
import { isNative, openExternalUrl } from '@/lib/capacitor';

/** Couleurs de l'affiche (néon « Vice City »). */
export const JC = {
  nuit: '#0b0414',
  nuit2: '#12061f',
  nuit3: '#1a0830',
  rose: '#ff4fbd',
  roseVif: '#ff2aa1',
  /** Rose foncé des petits textes blancs (puces, « Fait », petits boutons) : contraste ~5:1. Le rose
   *  vif reste pour les gros boutons (texte ≥ 18 px gras). */
  roseFonce: '#d4147f',
  roseClair: '#ffb3e0',
  rosePale: '#ffd1ec',
  rose2: '#ff7ccc',
  violet: '#a855f7',
  or: '#ffd36b',
  texte: '#f3e8ff',
  texte2: '#e9d5ff',
  gris: '#d8c6e6',
};

/** Titres manuscrits (Kaushan Script) et gros chiffres (Barlow Condensed 800 italique). */
export const KAUSHAN = { fontFamily: "'Kaushan Script', cursive", fontWeight: 400 };
export const BARLOW = { fontFamily: "'Barlow Condensed', 'Arial Narrow', Inter, sans-serif", fontStyle: 'italic', fontWeight: 800 };

/**
 * Concours épinglé du fil : drapeau (+ build natif), `GET /contests/current`, décalage avec l'heure
 * du serveur. `contest` vaut null sur une panne, drapeau faux ou aucun concours : rien du concours.
 * `settled` : on sait s'il y a un concours à montrer (réponse lue, drapeau faux, ou panne).
 * `failed` : drapeau ou concours illisibles (panne, hors connexion) : jamais « pas de concours ».
 * `{ ignoreNative: true }` : drapeau du serveur seul (page du règlement, jamais liée au build natif).
 */
export function usePinnedContest({ ignoreNative = false } = {}) {
  const feature = useContestFeature({ ignoreNative });
  const query = useCurrentContest({ enabled: feature.enabled });
  const serverNow = query.data?.server_now;
  const receivedAt = query.dataUpdatedAt;
  const offset = useMemo(() => serverOffset(serverNow, receivedAt || Date.now()), [serverNow, receivedAt]);
  const contest = feature.enabled ? query.data?.contest || null : null;
  const settled = feature.ready && (!feature.enabled || !query.isPending || queryFailed(query));
  const failed = feature.failed || (feature.enabled && queryFailed(query));
  return { contest, offset, settled, failed, query };
}

/**
 * Se retirer du jeu (contrat, section 7.7) : réaction retirée, pseudo et règlement effacés (la ligne
 * et son ticket restent, réutilisés s'il revient). `{ server_now, me, participants, likes }` ;
 * 409 `closed` après l'heure du tirage.
 */
export const leaveContest = (id) => apiRequest('POST', apiUrl(`/contests/${encodeURIComponent(id)}/leave`), {});

// ─── Brouillon de la fenêtre de participation ─────────────────────
// « Lire le règlement » quitte le fil : le pseudo saisi et la case cochée sont gardés le temps de la
// session (sessionStorage, jamais indispensable : stockage refusé = rien de gardé), et la fenêtre se
// rouvre au retour sur le fil (`reopen`, 15 min au plus).

const DRAFT_KEY = (id) => `dhb-contest-draft:${id}`;
const DRAFT_REOPEN_MS = 15 * 60 * 1000;

/** `{ instagram, accepted, mode, reopen }` ou null. */
export function readDraft(contestId) {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY(contestId));
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object') return null;
    return {
      instagram: typeof d.instagram === 'string' ? d.instagram.slice(0, 80) : '',
      accepted: d.accepted === true,
      mode: d.mode === 'edit' ? 'edit' : 'enter',
      reopen: d.reopen === true && Number(d.at) > Date.now() - DRAFT_REOPEN_MS,
    };
  } catch {
    return null;
  }
}

export function writeDraft(contestId, draft) {
  try {
    sessionStorage.setItem(DRAFT_KEY(contestId), JSON.stringify({ ...draft, at: Date.now() }));
  } catch { /* stockage indisponible : rien de gardé */ }
}

export function clearDraft(contestId) {
  try {
    sessionStorage.removeItem(DRAFT_KEY(contestId));
  } catch { /* stockage indisponible */ }
}

const pad = (n) => String(n).padStart(2, '0');

/** « 18 J · 06 H · 42 MIN », puis « 06 H · 42 MIN · 10 S », puis « 04 MIN · 12 S ». */
export function countdownLabel(ms) {
  const { days, hours, minutes, seconds } = countdownParts(ms);
  if (days > 0) return `${days} J · ${pad(hours)} H · ${pad(minutes)} MIN`;
  if (hours > 0) return `${pad(hours)} H · ${pad(minutes)} MIN · ${pad(seconds)} S`;
  return `${pad(minutes)} MIN · ${pad(seconds)} S`;
}

const PARIS = 'Europe/Paris';

/** « 24 DÉC. » (jour du tirage, heure de Paris). */
export function drawDayShort(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, day: 'numeric', month: 'short' }).format(d).toUpperCase();
}

/** « à 18 h » / « à 18 h 30 » (heure de Paris). */
export function drawHourLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const [h, m] = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(d).split(':');
  return `à ${Number(h)} h${m && m !== '00' ? ` ${m}` : ''}`;
}

/** « jeudi 24 décembre 2026 » (heure de Paris). */
export function longDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

/** « 18 h » / « 18 h 30 » (heure de Paris) ; `withZero` : « 00 h 00 », « 18 h 00 » (heures sur 2 chiffres, minutes toujours écrites). */
export function clockLabel(iso, { withZero = false } = {}) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const [h, m] = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(d).split(':');
  if (withZero) return `${h} h ${m}`;
  return `${Number(h)} h${m && m !== '00' ? ` ${m}` : ''}`;
}

/** Prénom affiché (« Mehdi ») à partir du nom du compte ; vide s'il n'y en a pas. */
export function firstNameOf(user) {
  const name = String(user?.full_name || '').trim();
  return name ? name.split(/\s+/)[0] : '';
}

/**
 * Ouvre un lien extérieur (Instagram) : un vrai lien sur le site (nouvel onglet), le navigateur
 * intégré dans les apps (`target=_blank` ne fait rien dans la WebView).
 */
export function onExternalClick(url) {
  return (e) => {
    if (!isNative) return;
    e.preventDefault();
    openExternalUrl(url);
  };
}

/**
 * « Inviter des potes » : le lien de téléchargement de l'app (jamais `window.location.origin`).
 * Apps : `@capacitor/share` ; site : `navigator.share`, sinon copie du lien.
 * Rend 'shared' | 'cancelled' | 'copied' | 'failed'.
 */
export async function shareContest(contest) {
  const title = "Jeu concours D'Home Barber";
  const what = contest?.title ? `le ${contest.title}` : 'le lot du salon';
  const text = `Tente de gagner ${what} avec D'Home Barber ! Télécharge l'app et like la fiche du jeu concours dans News Gang.`;
  const url = APP_DOWNLOAD_URL;
  if (isNative) {
    try {
      const { Share } = await import('@capacitor/share');
      await Share.share({ title, text, url, dialogTitle: 'Inviter des potes' });
      return 'shared';
    } catch (err) {
      if (/cancel/i.test(String(err?.message || err))) return 'cancelled';
      // Module absent ou refus du système : les voies du web prennent le relais
    }
  }
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return 'copied';
  } catch {
    return 'failed';
  }
}
