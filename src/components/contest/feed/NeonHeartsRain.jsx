import React, { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useReducedMotion } from 'framer-motion';
import './contestFeed.css';

const COLORS = ['#ff4fbd', '#ff2aa1', '#ffb3e0', '#a855f7', '#ff7ccc'];
const HEART = 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z';
const DURATION_MS = 3600;

/** Petit générateur déterministe (la pluie ne dépend pas de Math.random : même rendu à chaque passage). */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Pluie de cœurs néon après une participation : portail dans `body`, au-dessus de tout, sans
 * toucher (`pointer-events: none`), invisible des lecteurs d'écran. `transform` et `opacity`
 * seulement ; « réduire les animations » : quelques cœurs qui apparaissent sur place et s'effacent.
 * Se retire seule (`onDone`) à la fin.
 */
export default function NeonHeartsRain({ seed = 1, onDone }) {
  const reduce = useReducedMotion();

  const hearts = useMemo(() => {
    const rnd = seeded(seed * 7919 + 17);
    const count = reduce ? 6 : 26;
    return Array.from({ length: count }, (_, i) => {
      const size = 16 + Math.round(rnd() * 22);
      return {
        i,
        size,
        color: COLORS[i % COLORS.length],
        left: `${Math.round(rnd() * 92)}%`,
        top: `${18 + Math.round(rnd() * 50)}%`,
        delay: Math.round(rnd() * (reduce ? 500 : 1100)),
        duration: 2000 + Math.round(rnd() * 1300),
        dx: `${Math.round((rnd() - 0.5) * 90)}px`,
        r0: `${Math.round((rnd() - 0.5) * 50)}deg`,
        r1: `${Math.round((rnd() - 0.5) * 120)}deg`,
        scale: (0.8 + rnd() * 0.5).toFixed(2),
      };
    });
  }, [seed, reduce]);

  // La fiche se redessine chaque seconde (compte à rebours) : la fin ne dépend pas de `onDone`
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    const t = setTimeout(() => doneRef.current?.(), DURATION_MS + 600);
    return () => clearTimeout(t);
  }, []);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div aria-hidden="true" data-testid="pluie-coeurs" className="fixed inset-0 z-[80] pointer-events-none overflow-hidden">
      {hearts.map((h) => (
        <svg
          key={h.i}
          width={h.size}
          height={h.size}
          viewBox="0 0 24 24"
          className={reduce ? 'jc-heart-still' : 'jc-heart'}
          style={{
            left: h.left,
            top: reduce ? h.top : undefined,
            filter: `drop-shadow(0 0 6px ${h.color})`,
            '--jc-delay': `${h.delay}ms`,
            '--jc-d': `${h.duration}ms`,
            '--jc-dx': h.dx,
            '--jc-r0': h.r0,
            '--jc-r1': h.r1,
            '--jc-s': h.scale,
          }}
        >
          <path d={HEART} fill={h.color} />
        </svg>
      ))}
    </div>,
    document.body,
  );
}
