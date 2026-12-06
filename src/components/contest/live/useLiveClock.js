/**
 * Tirage en direct : heure du serveur stable, instant précis d'un passage (arrêt du défilé), bande
 * gardée d'une lecture à l'autre, écran gardé allumé.
 */
import { useEffect, useRef, useState } from 'react';
import { serverOffset } from '@/lib/contest';

const SAMPLES = 8;

/**
 * Décalage avec l'heure du serveur, lissé : chaque réponse (`server_now`, reçue à `receivedAt`) donne
 * une mesure retardée par le trajet ; on garde la plus grande des 8 dernières (la moins retardée).
 * Le décalage ne change que s'il bouge de plus de 40 ms (pas de rendu pour rien toutes les 1,5 s).
 */
export function useStableOffset(serverNowIso, receivedAt) {
  // Calculé pendant le rendu (et non dans un effet) : le défilé qui démarre à la première lecture
  // part déjà de la bonne heure, même si l'horloge du téléphone a des secondes d'écart
  const store = useRef({ last: '', samples: [], offset: null });
  const key = serverNowIso && receivedAt ? `${serverNowIso}|${receivedAt}` : '';
  if (key && store.current.last !== key) {
    const s = store.current;
    s.last = key;
    s.samples = [...s.samples, serverOffset(serverNowIso, receivedAt)].slice(-SAMPLES);
    const best = Math.max(...s.samples);
    if (s.offset === null || Math.abs(s.offset - best) > 40) s.offset = best;
  }
  return store.current.offset ?? 0;
}

/**
 * Vrai dès que l'heure du serveur atteint `targetMs` (minuterie posée pour l'instant exact, pas le
 * tic de la seconde). `targetMs` absent : faux.
 */
export function useServerReached(targetMs, offsetMs) {
  const [, force] = useState(0);
  const reached = Number.isFinite(targetMs) && Date.now() + offsetMs >= targetMs;
  useEffect(() => {
    if (!Number.isFinite(targetMs) || reached) return undefined;
    const wait = Math.max(0, targetMs - (Date.now() + offsetMs));
    // Plafond : les minuteries très longues (concours dans 18 jours) se reposent d'elles-mêmes
    const t = setTimeout(() => force((n) => n + 1), Math.min(wait + 5, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [targetMs, offsetMs, reached]);
  return reached;
}

/**
 * Bande du serveur (40 participations au hasard, rafraîchie chaque minute) gardée telle qu'on l'a
 * vue la première fois pour ce concours : les cartes à l'arrêt ne changent pas sous les yeux.
 */
export function useStableBand(contestId, band) {
  const ref = useRef({ id: null, band: [] });
  const list = Array.isArray(band) ? band : [];
  if (ref.current.id !== contestId) ref.current = { id: contestId, band: list };
  else if (!ref.current.band.length && list.length) ref.current = { id: contestId, band: list };
  return ref.current.band;
}

/**
 * Écran gardé allumé pendant le direct (`navigator.wakeLock` quand il existe), repris au retour au
 * premier plan. Essai silencieux : refusé ou absent, rien ne change.
 */
export function useWakeLock(active) {
  const lockRef = useRef(null);
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !navigator.wakeLock) return undefined;
    let wanted = true;
    const request = async () => {
      if (!wanted || lockRef.current || document.hidden) return;
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (!wanted) { lock.release().catch(() => {}); return; }
        lockRef.current = lock;
        lock.addEventListener?.('release', () => { if (lockRef.current === lock) lockRef.current = null; });
      } catch {
        lockRef.current = null;
      }
    };
    const onVisible = () => { if (!document.hidden) request(); };
    request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      wanted = false;
      document.removeEventListener('visibilitychange', onVisible);
      const lock = lockRef.current;
      lockRef.current = null;
      try { lock?.release?.()?.catch?.(() => {}); } catch { /* déjà relâché */ }
    };
  }, [active]);
}
