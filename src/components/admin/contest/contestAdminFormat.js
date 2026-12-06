/**
 * Admin du jeu concours : calculs d'affichage, contrôles du formulaire et recherche des
 * participants, sans React (contrat : docs/fonctions/concours-contrat.md, sections 2 à 4).
 * Toujours l'heure de Paris : jour et heure saisis sont lus en heure de Paris (`parisInstant`),
 * jamais `toISOString()` pour un jour. Le serveur reste juge : ces contrôles évitent seulement un
 * aller-retour pour une erreur évidente (heure du tirage hors 08:05–21:00 surtout).
 */
import { parisInstant } from '@/lib/calendarLinks';
import { NOTIFY_BEFORE_MS, formatTicket, normalizeInstagram } from '@/lib/contest';

const TZ = 'Europe/Paris';
const DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const CLOCK_FMT = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const LONG_DAY_FMT = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'short' });
const SHORT_DAY_FMT = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, day: 'numeric', month: 'short' });

/**
 * Bornes de l'heure du tirage (contrat, sections 2 et 7.1) : la notification part 5 min avant, et la
 * vérification en direct comme les notifications du résultat finissent avant 21:00.
 */
export const DRAW_MIN = '08:05';
export const DRAW_MAX = '20:30';
export const TITLE_MAX = 80;
export const PRIZE_MAX = 160;
export const REASON_MAX = 200;
export const TAGS_MAX = 20;
/** Jour du tirage proposé à la création (choix du propriétaire), tant qu'il est à venir. */
export const DEFAULT_DRAW_DAY = '2026-12-24';
export const DEFAULT_DRAW_TIME = '18:00';

/** Instant (ms) d'une date ISO ; null si illisible. */
export function msOf(iso) {
  if (iso == null || iso === '') return null;
  const t = typeof iso === 'number' ? iso : Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/** Jour de Paris d'un instant : `AAAA-MM-JJ`. */
export function parisKeyOf(ms) {
  if (!Number.isFinite(ms)) return '';
  try { return DAY_FMT.format(new Date(ms)); } catch { return ''; }
}

/** Heure de Paris d'un instant : `HH:MM`. */
export function parisClockOf(ms) {
  if (!Number.isFinite(ms)) return '';
  try { return CLOCK_FMT.format(new Date(ms)); } catch { return ''; }
}

/** « jeudi 24 déc. » (heure de Paris). */
export function longDayOf(ms) {
  if (!Number.isFinite(ms)) return '';
  try { return LONG_DAY_FMT.format(new Date(ms)); } catch { return ''; }
}

/** « 24 déc. · 18:00 » (heure de Paris). */
export function shortStamp(iso) {
  const ms = msOf(iso);
  if (ms == null) return '';
  try { return `${SHORT_DAY_FMT.format(new Date(ms))} · ${parisClockOf(ms)}`; } catch { return ''; }
}

/** « jeudi 24 déc. à 18:00 » (heure de Paris). */
export function dayAndClock(ms) {
  if (!Number.isFinite(ms)) return '';
  return `${longDayOf(ms)} à ${parisClockOf(ms)}`;
}

/** `AAAA-MM-JJ` décalé de `n` jours (calendrier, sans fuseau). */
export function addDays(key, n) {
  const [y, m, d] = String(key).split('-').map(Number);
  const date = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + n));
  const pad = (v) => String(v).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

const minutesOf = (hhmm) => {
  const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h > 23 || mi > 59 ? null : h * 60 + mi;
};

/** Instant (ms) d'un jour et d'une heure saisis en heure de Paris ; null si incomplet. */
export function parisMs(day, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) || minutesOf(time) == null) return null;
  const t = parisInstant(day, time);
  return Number.isFinite(t) ? t : null;
}

/** Vrai si l'heure (`HH:MM`) est dans la plage du tirage, 08:05 et 20:30 compris. */
export function drawTimeAllowed(time) {
  const m = minutesOf(time);
  return m != null && m >= minutesOf(DRAW_MIN) && m <= minutesOf(DRAW_MAX);
}

/** Heure de la notification (5 min avant le tirage), `HH:MM` de Paris. */
export const notifyClockOf = (drawMs) => (Number.isFinite(drawMs) ? parisClockOf(drawMs - NOTIFY_BEFORE_MS) : '');

/** L'heure du tirage ne se change plus : notification partie, ou moins de 5 min avant (409 `too_late`). */
export function drawLocked(contest, nowMs) {
  if (!contest) return false;
  if (contest.notified_at) return true;
  const draw = msOf(contest.draw_at);
  return draw != null && Number.isFinite(nowMs) && nowMs >= draw - NOTIFY_BEFORE_MS;
}

/** « 18 j 7 h », « 3 h 05 min », « 04:12 » : temps restant avant le tirage. */
export function countdownLabel(ms) {
  const total = Math.max(0, Math.floor(Number(ms) / 1000) || 0);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (v) => String(v).padStart(2, '0');
  if (days > 0) return `${days} j ${hours} h`;
  if (hours > 0) return `${hours} h ${pad(minutes)} min`;
  return `${pad(minutes)}:${pad(seconds)}`;
}

// ─── Formulaire des réglages ────────────────────────────────────────

/** Formulaire neuf : contenu du concours du propriétaire, tirage le jeudi 24 déc. à 18:00 s'il est à venir. */
export function emptyForm(nowMs) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const today = parisKeyOf(now);
  const drawDay = DEFAULT_DRAW_DAY > today ? DEFAULT_DRAW_DAY : addDays(today, 7);
  // Début : maintenant, au quart d'heure suivant (heure de Paris)
  const step = 15 * 60 * 1000;
  const start = Math.ceil(now / step) * step;
  return {
    title: 'Maillot Vice City #6',
    prize: 'Maillot exclusif Vice City #6 · édition limitée',
    poster_url: '',
    post_mode: 'auto',
    post_id: '',
    instagram_handle: 'dhomebarber_74',
    instagram_post_url: '',
    min_tags: '3',
    start_day: parisKeyOf(start),
    start_time: parisClockOf(start),
    draw_day: drawDay,
    draw_time: DEFAULT_DRAW_TIME,
  };
}

/** Formulaire rempli avec un concours enregistré. */
export function formOf(contest) {
  const start = msOf(contest?.starts_at);
  const draw = msOf(contest?.draw_at);
  return {
    title: String(contest?.title || ''),
    prize: String(contest?.prize || ''),
    poster_url: String(contest?.poster_url || ''),
    post_mode: contest?.auto_post === true ? 'auto' : 'link',
    post_id: contest?.post_id ? String(contest.post_id) : '',
    instagram_handle: String(contest?.instagram_handle || ''),
    instagram_post_url: String(contest?.instagram_post_url || ''),
    min_tags: contest?.min_tags == null ? '3' : String(contest.min_tags),
    start_day: start == null ? '' : parisKeyOf(start),
    start_time: start == null ? '' : parisClockOf(start),
    draw_day: draw == null ? '' : parisKeyOf(draw),
    draw_time: draw == null ? '' : parisClockOf(draw),
  };
}

const INSTAGRAM_POST_RE = /^https:\/\/(www\.)?instagram\.com\/\S+$/i;

/**
 * Premier problème du formulaire (message au vouvoiement), ou '' s'il peut partir.
 * `initial` : valeurs enregistrées (null à la création) ; seules les heures changées sont contrôlées.
 */
export function checkForm(form, { nowMs, initial = null, lockDraw = false } = {}) {
  const title = form.title.trim();
  if (!title) return 'Donnez un titre au concours.';
  if (title.length > TITLE_MAX) return `Le titre fait ${TITLE_MAX} caractères au plus.`;
  const prize = form.prize.trim();
  if (!prize) return 'Indiquez le lot à gagner.';
  if (prize.length > PRIZE_MAX) return `Le lot fait ${PRIZE_MAX} caractères au plus.`;
  if (!normalizeInstagram(form.instagram_handle)) {
    return 'Compte Instagram du salon invalide : lettres, chiffres, points et « _ », 30 caractères au plus.';
  }
  const postUrl = form.instagram_post_url.trim();
  if (postUrl && !INSTAGRAM_POST_RE.test(postUrl)) return 'Le lien du post doit commencer par https://www.instagram.com/';
  const tags = String(form.min_tags).trim();
  if (!/^\d{1,2}$/.test(tags) || Number(tags) > TAGS_MAX) return `Identifications minimum : un nombre entre 0 et ${TAGS_MAX}.`;
  if (form.post_mode === 'link' && !String(form.post_id || '').trim()) {
    return 'Choisissez la publication de News Gang liée au concours.';
  }

  const startMs = parisMs(form.start_day, form.start_time);
  if (startMs == null) return 'Indiquez le jour et l\'heure du début du concours.';
  const drawChanged = !initial || form.draw_day !== initial.draw_day || form.draw_time !== initial.draw_time;
  const startChanged = !initial || form.start_day !== initial.start_day || form.start_time !== initial.start_time;
  const drawMs = parisMs(form.draw_day, form.draw_time);
  if (drawChanged) {
    if (lockDraw) return 'La notification est déjà partie : l\'heure du tirage ne change plus.';
    if (drawMs == null) return 'Indiquez le jour et l\'heure du tirage.';
    if (!drawTimeAllowed(form.draw_time)) {
      return `Heure du tirage refusée : choisissez entre ${DRAW_MIN} et ${DRAW_MAX}, heure de Paris (la vérification en direct et les notifications doivent finir avant 21:00).`;
    }
    if (Number.isFinite(nowMs) && drawMs <= nowMs) return 'Le tirage doit être à venir : choisissez un jour et une heure plus tard.';
  }
  if ((drawChanged || startChanged) && drawMs != null && startMs >= drawMs) {
    return 'Le début du concours doit précéder le tirage.';
  }
  return '';
}

/** Corps de `POST /contests` (heures en ISO UTC : ce sont des instants, pas des jours). */
export function createBody(form) {
  const body = {
    title: form.title.trim(),
    prize: form.prize.trim(),
    poster_url: form.poster_url || null,
    instagram_handle: normalizeInstagram(form.instagram_handle),
    instagram_post_url: form.instagram_post_url.trim() || null,
    min_tags: Number(form.min_tags),
    starts_at: new Date(parisMs(form.start_day, form.start_time)).toISOString(),
    draw_at: new Date(parisMs(form.draw_day, form.draw_time)).toISOString(),
  };
  if (form.post_mode === 'auto') body.auto_post = true;
  else Object.assign(body, { post_id: String(form.post_id).trim(), auto_post: false });
  return body;
}

/** Corps de `PATCH /contests/:id` : seulement les champs changés ; null si rien n'a changé. */
export function patchBody(form, initial) {
  const body = {};
  if (form.title.trim() !== initial.title.trim()) body.title = form.title.trim();
  if (form.prize.trim() !== initial.prize.trim()) body.prize = form.prize.trim();
  if (form.poster_url !== initial.poster_url) body.poster_url = form.poster_url || null;
  const handle = normalizeInstagram(form.instagram_handle);
  if (handle !== normalizeInstagram(initial.instagram_handle)) body.instagram_handle = handle;
  if (form.instagram_post_url.trim() !== initial.instagram_post_url.trim()) body.instagram_post_url = form.instagram_post_url.trim() || null;
  if (Number(form.min_tags) !== Number(initial.min_tags)) body.min_tags = Number(form.min_tags);
  if (form.start_day !== initial.start_day || form.start_time !== initial.start_time) {
    body.starts_at = new Date(parisMs(form.start_day, form.start_time)).toISOString();
  }
  if (form.draw_day !== initial.draw_day || form.draw_time !== initial.draw_time) {
    body.draw_at = new Date(parisMs(form.draw_day, form.draw_time)).toISOString();
  }
  if (form.post_mode === 'auto' && initial.post_mode !== 'auto') {
    // Publication du serveur au début du concours, sans publication liée
    Object.assign(body, { auto_post: true, post_id: null });
  } else if (form.post_mode === 'link' && (initial.post_mode !== 'link' || String(form.post_id).trim() !== initial.post_id)) {
    Object.assign(body, { post_id: String(form.post_id).trim(), auto_post: false });
  }
  return Object.keys(body).length ? body : null;
}

/** Vrai si le formulaire diffère des valeurs enregistrées. */
export const formChanged = (form, initial) => !!initial && patchBody(form, initial) !== null;

// ─── Erreurs ────────────────────────────────────────────────────────

/** Codes des routes du concours que l'écran explique lui-même (vouvoiement, écran du staff). */
const CODE_MESSAGES = {
  too_late: 'La notification est déjà partie : l\'heure du tirage ne change plus.',
  bad_draw_time: `Heure du tirage refusée par le serveur : un jour à venir, entre ${DRAW_MIN} et ${DRAW_MAX} (heure de Paris).`,
  post_not_found: 'Publication introuvable : choisissez une publication de News Gang encore en ligne.',
  done: 'Le tirage est déjà fait : le concours ne se modifie plus.',
  too_early: 'Trop tôt : le tirage se lance à l\'heure annoncée, pas avant.',
  no_entries: 'Aucune participation valable : rien à tirer.',
  in_check: 'Un tirage attend sa vérification : tranchez-le d\'abord (Conforme ou Retirer).',
  decided: 'Ce tirage est déjà tranché : la page se met à jour.',
  checks_required: 'Cochez l\'abonnement et les identifications avant de confirmer.',
  disabled: 'Le jeu concours est coupé sur le serveur (CONTEST=off).',
};

/** Code d'erreur des routes du concours (`{ error, code }`). */
export const errorCode = (err) => err?.data?.code || err?.code || null;

/** Codes dont le message du serveur passe en premier (il dit pourquoi : notification partie, tour déjà tiré…). */
const SERVER_FIRST = new Set(['too_late']);

/** Message d'une erreur : code connu → message clair ; sinon `fallback` traduit par `translate` (adminErrorMessage). */
export function contestAdminError(err, fallback, translate) {
  const code = errorCode(err);
  const server = typeof err?.data?.error === 'string' ? err.data.error.trim() : '';
  if (code && SERVER_FIRST.has(code) && server) return server;
  if (code && CODE_MESSAGES[code]) return CODE_MESSAGES[code];
  return translate ? translate(err, fallback) : fallback;
}

// ─── Participants ───────────────────────────────────────────────────

/** Minuscules sans accents. */
export const fold = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Vrai si la participation correspond à la recherche (nom, email, pseudo, ticket « 215 », « 0215 », « N° 0215 »). */
export function matchesSearch(entry, query) {
  const q = fold(query).trim();
  if (!q) return true;
  const ticket = /^(?:n°|no|#)?\s*0*(\d+)$/.exec(q.replace(/\s+/g, ' '));
  if (ticket) return Number(ticket[1]) === Number(entry.ticket);
  const needle = q.replace(/^@+/, '');
  const hay = fold([entry.name, entry.email, entry.instagram, formatTicket(entry.ticket)].filter(Boolean).join(' '));
  return hay.includes(needle);
}

/** Filtres de la liste des participants. */
export const ENTRY_FILTERS = [
  { key: 'all', label: 'Tous' },
  { key: 'eligible', label: 'Valables' },
  { key: 'no_instagram', label: 'Sans pseudo' },
  { key: 'excluded', label: 'Écartés' },
];

export function matchesFilter(entry, filter) {
  if (filter === 'eligible') return entry.eligible === true;
  if (filter === 'excluded') return entry.excluded === true;
  if (filter === 'no_instagram') return !entry.instagram;
  return true;
}
