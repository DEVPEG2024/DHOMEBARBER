import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import LiveCard from './LiveCard';
import {
  BARLOW, BLUR_UNTIL, NEON, REST_CENTER, SPIN_EASING, STREAKS_UNTIL, WIN_INDEX, offsetFor,
} from './liveUtils';
import './contestLive.css';

const BAND_H = 196;

/**
 * Bande des cartes sous le repère néon (triangles + trait au centre).
 *
 *   mode 'rest' : à l'arrêt, carte `REST_CENTER` sous le repère (attente)
 *   mode 'spin' : défile de `REST_CENTER` jusqu'à `WIN_INDEX` entre `drawnAt` et `revealAt` (heure
 *                 du serveur = `Date.now() + offsetMs`) ; arrivé en cours de route, l'animation
 *                 reprend au bon endroit. Animation Web sur `transform` seulement, annulée au
 *                 démontage. Animations réduites : la bande reste à l'arrêt, atténuée, sous une
 *                 carte « ? » (jamais une carte quelconque immobile sous le repère).
 *   mode 'stop' : carte `WIN_INDEX` sous le repère, en or, voisines éteintes.
 *
 * La position de la bande n'est jamais écrite par React (style posé à la main) : les rendus de la
 * page toutes les secondes ne touchent pas au défilé.
 */
export default function LiveBand({
  cards, mode, spinKey = '', drawnAt = 0, revealAt = 0, offsetMs = 0, reduced = false,
  myTicket = null, label,
}) {
  const stripRef = useRef(null);
  // 2 : flou + traits de vitesse ; 1 : traits seulement ; 0 : rien
  const [speed, setSpeed] = useState(0);
  const spinning = mode === 'spin' && !reduced;

  useLayoutEffect(() => {
    const el = stripRef.current;
    if (!el) return undefined;
    const at = (i) => `translate3d(${offsetFor(i)}px, 0, 0)`;
    if (!spinning) {
      el.style.transform = at(mode === 'stop' ? WIN_INDEX : REST_CENTER);
      setSpeed(0);
      return undefined;
    }
    const total = Math.max(1, revealAt - drawnAt);
    const elapsed = Math.min(total, Math.max(0, Date.now() + offsetMs - drawnAt));
    // Position finale posée dessous : l'animation finie, la bande y reste
    el.style.transform = at(WIN_INDEX);
    if (elapsed >= total || typeof el.animate !== 'function') {
      setSpeed(0);
      return undefined;
    }
    const anim = el.animate(
      [{ transform: at(REST_CENTER) }, { transform: at(WIN_INDEX) }],
      { duration: total, easing: SPIN_EASING },
    );
    try { anim.currentTime = elapsed; } catch { /* navigateur ancien : part du début */ }

    const timers = [];
    const progress = elapsed / total;
    setSpeed(progress < BLUR_UNTIL ? 2 : progress < STREAKS_UNTIL ? 1 : 0);
    if (progress < BLUR_UNTIL) timers.push(setTimeout(() => setSpeed(1), (BLUR_UNTIL - progress) * total));
    if (progress < STREAKS_UNTIL) timers.push(setTimeout(() => setSpeed(0), (STREAKS_UNTIL - progress) * total));
    return () => {
      timers.forEach(clearTimeout);
      try { anim.cancel(); } catch { /* déjà fini */ }
    };
  }, [spinning, mode, spinKey, drawnAt, revealAt, offsetMs]);

  // Sécurité : jamais de flou resté posé hors du défilé
  useEffect(() => { if (!spinning) setSpeed(0); }, [spinning]);

  const stopped = mode === 'stop';
  // Animations réduites pendant le défilé : aucune carte quelconque immobile sous le repère ; bande
  // atténuée et carte « ? » au centre jusqu'à l'arrêt
  const veiled = mode === 'spin' && reduced;
  const accent = stopped ? NEON.or : NEON.rose;
  const classes = [
    'relative w-full overflow-hidden',
    reduced ? '' : 'cl-band-anim',
    speed === 2 ? 'cl-band-blur' : '',
  ].join(' ');

  return (
    <div
      role="img"
      aria-label={label}
      className={classes}
      style={{
        height: BAND_H,
        borderTop: `2px solid ${stopped ? NEON.or : mode === 'spin' ? NEON.rose : 'rgba(255,79,189,0.6)'}`,
        borderBottom: `2px solid ${stopped ? NEON.or : mode === 'spin' ? NEON.rose : 'rgba(255,79,189,0.6)'}`,
        background: 'rgba(18,6,31,0.8)',
        boxShadow: stopped ? '0 0 30px rgba(255,211,107,0.4)' : mode === 'spin' ? '0 0 26px rgba(255,79,189,0.45)' : 'none',
      }}
    >
      <div
        ref={stripRef}
        aria-hidden="true"
        className="absolute inset-y-0 left-1/2 flex items-center gap-[10px]"
        style={{ willChange: spinning ? 'transform' : undefined, opacity: veiled ? 0.18 : 1 }}
      >
        {cards.map((card, i) => (
          <LiveCard
            key={card.key || i}
            card={card}
            index={i}
            mine={!!myTicket && card.ticket === myTicket && !(stopped && i === WIN_INDEX)}
            win={stopped && i === WIN_INDEX}
            dim={stopped && i !== WIN_INDEX}
          />
        ))}
      </div>

      {/* Bords fondus : les cartes entrent et sortent dans la nuit */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-10" style={{ background: 'linear-gradient(90deg, rgba(18,6,31,0.95), rgba(18,6,31,0))', zIndex: 3 }} />
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-10" style={{ background: 'linear-gradient(270deg, rgba(18,6,31,0.95), rgba(18,6,31,0))', zIndex: 3 }} />

      {speed > 0 && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ zIndex: 4 }}>
          <span className="cl-streak" style={{ top: 50, width: 140, background: 'rgba(255,255,255,0.4)' }} />
          <span className="cl-streak" style={{ top: 104, width: 170, background: 'rgba(255,255,255,0.3)', animationDelay: '-0.12s' }} />
          <span className="cl-streak" style={{ top: 146, width: 120, background: 'rgba(255,79,189,0.55)', animationDelay: '-0.23s' }} />
        </span>
      )}

      {/* Repère néon : deux triangles et, sauf à l'arrêt sur le gagnant, un trait au centre */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0"
        style={{ zIndex: 5, marginLeft: -12, width: 0, height: 0, borderLeft: '12px solid transparent', borderRight: '12px solid transparent', borderTop: `16px solid ${accent}`, filter: `drop-shadow(0 0 6px ${accent})` }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-1/2"
        style={{ zIndex: 5, marginLeft: -12, width: 0, height: 0, borderLeft: '12px solid transparent', borderRight: '12px solid transparent', borderBottom: `16px solid ${accent}`, filter: `drop-shadow(0 0 6px ${accent})` }}
      />
      {veiled && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 grid place-items-center"
          style={{
            zIndex: 4,
            width: 92,
            height: 120,
            marginLeft: -46,
            marginTop: -60,
            borderRadius: 14,
            border: `2px dashed ${NEON.rose}`,
            background: 'rgba(18,6,31,0.85)',
            boxShadow: '0 0 18px rgba(255,79,189,0.45)',
          }}
        >
          <span style={{ ...BARLOW, fontSize: 54, lineHeight: 1, color: NEON.rose, textShadow: '0 0 12px rgba(255,79,189,0.8)' }}>?</span>
        </span>
      )}
      {!stopped && !veiled && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2"
          style={{
            zIndex: 5,
            top: 16,
            bottom: 16,
            width: mode === 'spin' ? 3 : 2,
            marginLeft: mode === 'spin' ? -1.5 : -1,
            background: mode === 'spin' ? NEON.rose : 'rgba(255,79,189,0.55)',
            boxShadow: mode === 'spin' ? `0 0 12px ${NEON.rose}` : 'none',
          }}
        />
      )}
    </div>
  );
}
