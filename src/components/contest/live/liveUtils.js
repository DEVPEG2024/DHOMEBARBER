/**
 * Tirage en direct du jeu concours (« le défilé des profils », contrat
 * docs/fonctions/concours-contrat.md, section 6) : règles d'affichage pures, sans React.
 * Les règles communes (heure du serveur, numéro de ticket, compte à rebours) restent dans
 * `src/lib/contest.js` et ne sont jamais recopiées ici.
 */
import { countdownParts } from '@/lib/contest';

/** Couleurs de l'affiche (néon « Vice City »). */
export const NEON = {
  nuit: '#0b0414',
  nuit2: '#12061f',
  nuit3: '#1a0830',
  rose: '#ff4fbd',
  roseVif: '#ff2aa1',
  /** Fond des petits textes blancs (contraste ~5:1, au lieu de #ff2aa1 trop clair). */
  roseFonce: '#d4147f',
  roseClair: '#ffb3e0',
  rose2: '#ff7ccc',
  violet: '#a855f7',
  or: '#ffd36b',
  cyan: '#38bdf8',
  texte: '#f3e8ff',
  texte2: '#e9d5ff',
};

/** Titres manuscrits (Kaushan Script) et gros chiffres (Barlow Condensed 800 italique). */
export const KAUSHAN = { fontFamily: "'Kaushan Script', cursive", fontWeight: 400 };
export const BARLOW = { fontFamily: "'Barlow Condensed', 'Arial Narrow', Inter, sans-serif", fontStyle: 'italic', fontWeight: 800 };

// ─── Bande ──────────────────────────────────────────────────────────

/** Carte : 92 × 120 px, 10 px entre deux cartes. */
export const CARD_W = 92;
export const CARD_H = 120;
export const CARD_GAP = 10;
export const PITCH = CARD_W + CARD_GAP;
/** Défilé : 60 cartes, la carte du ticket tiré à l'index 50 (contrat). */
export const STRIP_LEN = 60;
export const WIN_INDEX = 50;
/** Bande à l'arrêt : 9 cartes, celle du centre à l'index 4 (ma carte si je participe). */
export const REST_LEN = 9;
export const REST_CENTER = 4;
/**
 * Courbe du défilé : décélération cubique (1 − (1 − t)³). Très vite au départ (~15 cartes / s pour
 * 9 s), presque deux cartes dans les 3 dernières secondes, quelques pixels dans la dernière.
 */
export const SPIN_EASING = 'cubic-bezier(0.33, 1, 0.68, 1)';
/** Part de la durée avec flou léger, puis avec traits de vitesse seulement. */
export const BLUR_UNTIL = 0.28;
export const STREAKS_UNTIL = 0.45;

/** Décalage (px) de la bande pour centrer la carte `index` sous le repère (bande posée à `left: 50%`). */
export const offsetFor = (index) => -(index * PITCH + CARD_W / 2);

const SWATCHES = [
  { bg: '#38bdf8', fg: '#062a3a' },
  { bg: '#ffd36b', fg: '#2a1a00' },
  { bg: '#ff4fbd', fg: '#2a0a1f' },
  { bg: '#a855f7', fg: '#ffffff' },
  { bg: '#f5f0ff', fg: '#3b0764' },
  { bg: '#ff2aa1', fg: '#ffffff' },
];
const SILHOUETTE = { bg: '#3b2a4f', fg: '#e9d5ff' };

/**
 * Couleurs d'une carte : d'après sa place dans la bande (`index`, jamais deux couleurs pareilles
 * côte à côte), sinon d'après son numéro. Silhouette sans initiales.
 */
export function swatchOf(card, index = null) {
  const initials = cleanInitials(card?.initials);
  if (!initials) return SILHOUETTE;
  const n = Number.isInteger(index) ? index : Math.abs(Math.trunc(Number(card?.ticket) || 0));
  return SWATCHES[n % SWATCHES.length];
}

/** Initiales affichables (2 lettres au plus), '' si rien d'utilisable. */
export function cleanInitials(raw) {
  const s = String(raw || '').replace(/[^\p{L}\p{N}]/gu, '').toUpperCase().slice(0, 2);
  return s;
}

/**
 * Initiales comme le serveur : premier et dernier mot (« Jean Pierre Dupont » → « JD »), pour ma
 * carte quand la bande du serveur ne la contient pas.
 */
export function initialsOfName(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  return cleanInitials((words[0][0] || '') + (words.length > 1 ? words[words.length - 1][0] || '' : ''));
}

/** « Mehdi B. » → « Mehdi ». */
export function firstNameOf(name) {
  const first = String(name || '').trim().split(/\s+/)[0] || '';
  return first;
}

/** Générateur pseudo-aléatoire déterministe (mulberry32) d'une graine texte. */
function randomFrom(seedText) {
  let h = 1779033703 ^ String(seedText || '').length;
  for (const ch of String(seedText || '')) {
    h = Math.imul(h ^ ch.charCodeAt(0), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(list, seedText) {
  const out = [...list];
  const rnd = randomFrom(seedText);
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Carte sans personne derrière (bande vide ou trop courte) : silhouette neutre, sans numéro. */
const ghost = (key) => ({ ticket: null, initials: '', photo_url: null, ghost: true, key });

/**
 * Cartes connues : `band` du serveur sans doublon (jamais de nom), plus ma carte si elle n'y est pas
 * (`mine` : `{ ticket, initials, photo_url }`).
 */
export function poolOf(band, mine = null) {
  const seen = new Set();
  const pool = [];
  for (const c of Array.isArray(band) ? band : []) {
    const ticket = Math.trunc(Number(c?.ticket));
    if (!Number.isFinite(ticket) || ticket <= 0 || seen.has(ticket)) continue;
    seen.add(ticket);
    pool.push({ ticket, initials: cleanInitials(c?.initials), photo_url: typeof c?.photo_url === 'string' && c.photo_url ? c.photo_url : null });
  }
  const myTicket = Math.trunc(Number(mine?.ticket));
  if (Number.isFinite(myTicket) && myTicket > 0 && !seen.has(myTicket)) {
    pool.push({ ticket: myTicket, initials: cleanInitials(mine.initials), photo_url: mine.photo_url || null });
  }
  return pool;
}

/** Au moins 5 entrées par tour de boucle : une petite bande est complétée de cartes fantômes. */
const MIN_CYCLE = 5;

/**
 * Remplit `out[from…to[` en boucle sur `candidates`, complétés de cartes fantômes quand il y en a
 * moins de 5 (une bande d'une ou deux personnes ne répète pas la même carte à la file). Jamais la
 * même carte à moins de 3 places d'une autre identique quand il y a le choix (les deux voisines du
 * gagnant ne sont jamais la même).
 */
function fill(out, from, to, candidates, keyPrefix) {
  const cycle = [...candidates];
  for (let g = 0; cycle.length < MIN_CYCLE; g += 1) cycle.push({ ghost: true, ticket: null, g });
  const real = candidates.length;
  const reach = real >= 3 ? 2 : 1;
  const clashes = (i, pick) => {
    if (pick.ticket == null) return false;
    for (let d = 1; d <= reach; d += 1) {
      if (out[i - d]?.ticket === pick.ticket || out[i + d]?.ticket === pick.ticket) return true;
    }
    return false;
  };
  let k = 0;
  for (let i = from; i < to; i += 1) {
    let pick = cycle[k % cycle.length];
    let tries = 0;
    while (tries < cycle.length && clashes(i, pick)) {
      k += 1;
      tries += 1;
      pick = cycle[k % cycle.length];
    }
    out[i] = pick.ticket == null ? ghost(`${keyPrefix}${i}`) : { ...pick, key: `${keyPrefix}${i}` };
    k += 1;
  }
}

/**
 * Bande à l'arrêt (attente) : 9 cartes, ma carte au centre si je participe (une seule fois),
 * toujours les mêmes pour un concours (graine = id du concours).
 */
export function buildRestStrip(pool, myTicket, seed) {
  const out = new Array(REST_LEN);
  const mineCard = myTicket ? pool.find((c) => c.ticket === myTicket) : null;
  if (mineCard) out[REST_CENTER] = { ...mineCard, key: `r${REST_CENTER}` };
  const others = shuffled(pool.filter((c) => c !== mineCard), `${seed}:rest`);
  if (mineCard) {
    fill(out, 0, REST_CENTER, others, 'r');
    fill(out, REST_CENTER + 1, REST_LEN, [...others].reverse(), 'r');
  } else {
    fill(out, 0, REST_LEN, others, 'r');
  }
  return out;
}

/**
 * Défilé : 60 cartes. Les 9 premières = la bande à l'arrêt (le départ se fait sans saut), la carte du
 * ticket tiré à l'index 50 et **nulle part ailleurs** (si elle était dans la bande à l'arrêt, elle y
 * devient une carte fantôme : la bande file déjà à toute vitesse quand on la voit), ma carte une
 * seule fois (celle de la bande à l'arrêt, ou celle du gagnant), les autres tirées de `pool`
 * (graine = id du tour). `winner` : `{ ticket, initials, photo_url }` (on reprend initiales et photo
 * de la bande quand le serveur n'en donne pas).
 */
export function buildSpinStrip(rest, pool, winner, seed, myTicket = null) {
  const out = new Array(STRIP_LEN);
  const wTicket = Math.trunc(Number(winner?.ticket));
  for (let i = 0; i < REST_LEN && i < rest.length; i += 1) {
    out[i] = rest[i].ticket != null && rest[i].ticket === wTicket ? ghost(`s${i}`) : { ...rest[i], key: `s${i}` };
  }
  const fromBand = pool.find((c) => c.ticket === wTicket) || null;
  out[WIN_INDEX] = {
    ticket: Number.isFinite(wTicket) ? wTicket : null,
    initials: cleanInitials(winner?.initials) || fromBand?.initials || '',
    photo_url: winner?.photo_url || fromBand?.photo_url || null,
    key: `s${WIN_INDEX}`,
    winner: true,
  };
  const candidates = shuffled(pool.filter((c) => c.ticket !== wTicket && c.ticket !== myTicket), `${seed}:spin`);
  fill(out, REST_LEN, WIN_INDEX, candidates, 's');
  fill(out, WIN_INDEX + 1, STRIP_LEN, [...candidates].reverse(), 's');
  return out;
}

// ─── États ──────────────────────────────────────────────────────────

/**
 * État de l'écran d'après la vue `live` et l'heure du serveur.
 *   waiting   : avant `draw_at` (compte à rebours)
 *   starting  : heure passée, aucun tour (« Le tirage va commencer… »)
 *   empty     : heure passée, aucune participation valable (aucun tour, ou dernier tour retiré)
 *   spin      : un tour tiré, avant `reveal_at` (défilé)
 *   check     : arrêté sur le gagnant, le salon vérifie (`checking`)
 *   winner    : gagnant confirmé
 *   rejected  : dernier tour retiré sans nouveau tour (plus personne à tirer pour l'instant)
 *   cancelled : concours annulé ; closed : terminé sans tour lisible
 * `revealed` : l'heure du serveur a passé `reveal_at` (minuterie précise, pas le tic de la seconde).
 */
export function stageOf(live, nowMs, revealed) {
  const contest = live?.contest || null;
  const round = live?.round || null;
  if (!contest) return 'closed';
  if (contest.status === 'cancelled') return 'cancelled';
  const nobody = Number(live?.participants) === 0;
  if (!round) {
    if (contest.status === 'done') return 'closed';
    const draw = Date.parse(contest.draw_at || '');
    if (Number.isFinite(draw) && nowMs < draw) return 'waiting';
    return nobody ? 'empty' : 'starting';
  }
  if (round.status === 'rejected') return nobody ? 'empty' : 'rejected';
  if (!revealed) return 'spin';
  if (round.status === 'confirmed' || contest.status === 'done') return 'winner';
  return 'check';
}

/** Tour précédent retiré (bandeau « Participation non conforme : nouveau tirage »). */
export function previousRejectedOf(live) {
  const round = live?.round;
  if (!round || !(Number(round.round) > 1)) return null;
  const rounds = Array.isArray(live?.rounds) ? live.rounds : [];
  return rounds.find((r) => Number(r?.round) === Number(round.round) - 1 && r?.status === 'rejected') || null;
}

/** Instants (ms) du tour : début du défilé, arrêt. Repli : `reveal_at − spinMs`. */
export function spinWindowOf(round, spinMs) {
  const reveal = Date.parse(round?.reveal_at || '');
  if (!Number.isFinite(reveal)) return null;
  let drawn = Date.parse(round?.drawn_at || '');
  if (!Number.isFinite(drawn) || drawn >= reveal) drawn = reveal - spinMs;
  return { drawn, reveal };
}

const pad = (n) => String(n).padStart(2, '0');

/**
 * Compte à rebours : « 04:32 » sous l'heure, « 02:04:32 » le jour même, « 18 j 06 h » avant.
 * `long` : texte complet pour les lecteurs d'écran.
 */
export function countdownText(ms) {
  const { days, hours, minutes, seconds } = countdownParts(ms);
  if (days > 0) {
    return { short: `${days} j ${pad(hours)} h`, long: `${days} jour${days > 1 ? 's' : ''} et ${hours} heure${hours > 1 ? 's' : ''}` };
  }
  if (hours > 0) {
    return { short: `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`, long: `${hours} h ${minutes} min ${seconds} s` };
  }
  return { short: `${pad(minutes)}:${pad(seconds)}`, long: `${minutes} min ${seconds} s` };
}

/** « 214 participants », « 1 participant ». */
export const participantsText = (n) => {
  const v = Math.max(0, Math.trunc(Number(n) || 0));
  return `${v} participant${v > 1 ? 's' : ''}`;
};
