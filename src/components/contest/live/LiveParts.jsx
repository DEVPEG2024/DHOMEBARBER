import React, { useEffect, useState } from 'react';
import { Check, Eye, Trophy, X } from 'lucide-react';
import { formatTicket } from '@/lib/contest';
import { BARLOW, NEON } from './liveUtils';
import './contestLive.css';

/**
 * Morceaux de l'écran du tirage en direct : cadre plein écran (affiche floutée, en-tête), barre de
 * mon ticket, coches de la vérification, lames néon du gagnant, bandeau.
 */

/**
 * Cadre plein écran, hors des mises en page : fond = l'affiche floutée sous un voile (dégradé néon
 * sans affiche), zones sûres, aucune largeur fixe (320 px sans défilement horizontal). La droite de
 * l'en-tête laisse la place au bouton musique de l'app (32 px en haut à droite).
 */
export function LiveShell({ poster = null, header = null, children, veil = 0.64, decor = null }) {
  const [posterFailed, setPosterFailed] = useState(false);
  // Fond du document accordé à la page : pas de bande claire au rebond du défilement (iPhone)
  useEffect(() => {
    const body = document.body;
    const previous = body.style.backgroundColor;
    body.style.backgroundColor = NEON.nuit;
    return () => { body.style.backgroundColor = previous; };
  }, []);

  const showPoster = poster && !posterFailed;
  return (
    <div
      className="relative min-h-[100dvh] overflow-x-clip font-inter text-white"
      style={{ background: NEON.nuit, colorScheme: 'dark' }}
    >
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        {showPoster ? (
          <img
            src={poster}
            alt=""
            onError={() => setPosterFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
            style={{ filter: 'blur(22px) saturate(1.4)', opacity: 0.42, transform: 'scale(1.15)' }}
          />
        ) : (
          <div
            className="absolute inset-0"
            style={{
              background: `radial-gradient(120% 60% at 15% 0%, rgba(255,42,161,0.35), transparent 60%),
                radial-gradient(110% 55% at 100% 35%, rgba(168,85,247,0.32), transparent 62%),
                radial-gradient(120% 60% at 30% 100%, rgba(56,189,248,0.16), transparent 60%),
                linear-gradient(180deg, ${NEON.nuit2}, ${NEON.nuit})`,
            }}
          />
        )}
        <div className="absolute inset-0" style={{ background: `rgba(11,4,20,${veil})` }} />
      </div>
      {decor}
      <div
        className="relative z-[1] mx-auto flex w-full max-w-[480px] flex-col items-center gap-[18px] text-center"
        style={{
          paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)',
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 24px)',
        }}
      >
        {header}
        {children}
      </div>
    </div>
  );
}

/**
 * En-tête : croix « Quitter le direct » (retour au fil), pastille d'état au centre, nombre de
 * personnes qui regardent. 52 px libres à droite pour le bouton musique.
 */
export function LiveHeader({ onClose, pill = 'live', viewers = null }) {
  return (
    <div className="flex w-full items-center gap-2 pl-4 pr-[52px]">
      <button
        type="button"
        onClick={onClose}
        aria-label="Quitter le direct"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)', outlineColor: NEON.rose }}
      >
        <X className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
      </button>
      <div className="flex min-w-0 flex-1 justify-center">
        {pill && <StatePill kind={pill} />}
      </div>
      {Number.isFinite(viewers) ? (
        <span
          className="flex h-[30px] shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold"
          style={{ background: 'rgba(255,255,255,0.1)' }}
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          {viewers}
          <span className="sr-only min-[380px]:not-sr-only"> regardent</span>
        </span>
      ) : null}
    </div>
  );
}

function StatePill({ kind }) {
  if (kind === 'winner') {
    return (
      <span
        className="flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-extrabold tracking-[0.06em] min-[360px]:px-3 min-[360px]:tracking-[0.1em]"
        style={{ background: NEON.or, color: '#2a1a00', boxShadow: '0 0 18px rgba(255,211,107,0.8)' }}
      >
        <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
        GAGNANT CONFIRMÉ
      </span>
    );
  }
  if (kind === 'soon') {
    return (
      <span
        className="flex h-[30px] items-center whitespace-nowrap rounded-full px-3 text-xs font-extrabold tracking-[0.12em]"
        style={{ background: 'rgba(255,79,189,0.16)', border: `1px solid ${NEON.rose}`, color: NEON.roseClair }}
      >
        TIRAGE À VENIR
      </span>
    );
  }
  return (
    <span
      className="flex h-[30px] items-center gap-[7px] whitespace-nowrap rounded-full px-3 text-xs font-extrabold tracking-[0.12em]"
      style={{ background: NEON.roseFonce, boxShadow: '0 0 18px rgba(255,42,161,0.8)' }}
    >
      <span className="cl-live-dot h-2 w-2 rounded-full bg-white" style={{ boxShadow: '0 0 8px #ffffff' }} aria-hidden="true" />
      EN DIRECT
    </span>
  );
}

/** Barre de mon ticket (« Ta carte est dans le défilé », « C'est ta carte ! »…). */
export function TicketBar({ text, ticket, tone = 'solid', className = '' }) {
  const solid = tone === 'solid';
  return (
    <div
      className={`flex w-[calc(100%-32px)] items-center justify-between gap-2.5 rounded-[14px] px-3.5 py-3 text-left ${className}`}
      style={solid
        ? { background: NEON.roseFonce, boxShadow: '0 0 22px rgba(255,42,161,0.55)' }
        : { background: 'rgba(255,42,161,0.18)', border: `1.5px solid ${NEON.rose}` }}
    >
      <span className="min-w-0 text-[13px] font-bold">{text}</span>
      {ticket != null && (
        <span className="shrink-0 whitespace-nowrap text-[26px] leading-none" style={BARLOW}>{formatTicket(ticket)}</span>
      )}
    </div>
  );
}

/**
 * Vérification en direct par le salon : coches vues par tous, qui s'allument à l'écriture de
 * l'admin (`round.checks`). `true` : validé ; `false` : non conforme ; `null` : en cours. La réaction
 * est déjà vérifiée par l'app (pas de coche) ; `minTags = 0` : pas de coche des identifications.
 */
export function Checks({ checks, handle, minTags = 3, reduced = false }) {
  const withTags = minTags > 0;
  const items = [
    { key: 'follow', label: handle ? `Abonné à @${handle}` : 'Abonné au compte Instagram du salon', value: checks?.follow ?? null },
  ];
  if (withTags) {
    items.push({ key: 'tags', label: `${minTags} identification${minTags > 1 ? 's' : ''} sous le post`, value: checks?.tags ?? null });
  }
  return (
    <section
      aria-labelledby="cl-verif-titre"
      className={`flex w-[calc(100%-32px)] flex-col gap-2.5 rounded-2xl p-3.5 text-left ${reduced ? '' : 'cl-appear'}`}
      style={{ border: '1px solid rgba(255,79,189,0.5)', background: 'rgba(18,6,31,0.78)' }}
    >
      <h2 id="cl-verif-titre" className="text-sm font-extrabold leading-snug" style={{ color: NEON.roseClair }}>
        {withTags ? 'Le salon vérifie en direct l’abonnement et les identifications' : 'Le salon vérifie en direct l’abonnement'}
      </h2>
      <ul aria-live="polite" className="flex flex-col gap-2 text-sm font-semibold">
        {items.map((it) => (
          <li key={it.key} className="flex items-center gap-2.5" style={{ color: it.value === true ? '#ffffff' : NEON.texte2 }}>
            <CheckMark value={it.value} reduced={reduced} />
            <span className="min-w-0">
              {it.label}
              {it.value === null && <span aria-hidden="true">… en cours</span>}
              <span className="sr-only">
                {it.value === true ? ' : validé' : it.value === false ? ' : non conforme' : ' : en cours de vérification'}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CheckMark({ value, reduced }) {
  if (value === true) {
    return (
      <span
        key="on"
        className={`grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full ${reduced ? '' : 'cl-check-on'}`}
        style={{ background: NEON.roseVif, boxShadow: '0 0 12px rgba(255,42,161,0.7)' }}
      >
        <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
      </span>
    );
  }
  if (value === false) {
    return (
      <span key="off" className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full" style={{ background: 'rgba(255,255,255,0.14)' }}>
        <X className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
      </span>
    );
  }
  return (
    <span
      key="wait"
      aria-hidden="true"
      className="h-[26px] w-[26px] shrink-0 rounded-full"
      style={{ border: `2px dashed ${NEON.rose}`, boxSizing: 'border-box' }}
    />
  );
}

/** Bandeau d'information (tour retiré, connexion instable). */
export function Banner({ title, text = null, tone = 'rose', reduced = false }) {
  const gold = tone === 'or';
  return (
    <div
      role="status"
      className={`w-[calc(100%-32px)] rounded-[14px] px-3.5 py-2.5 text-left ${reduced ? '' : 'cl-appear'}`}
      style={{
        background: gold ? 'rgba(255,211,107,0.14)' : 'rgba(255,42,161,0.16)',
        border: `1.5px solid ${gold ? NEON.or : NEON.rose}`,
      }}
    >
      <p className="text-[13px] font-extrabold" style={{ color: gold ? NEON.or : '#ffffff' }}>{title}</p>
      {text && <p className="mt-0.5 text-xs" style={{ color: NEON.texte2 }}>{text}</p>}
    </div>
  );
}

const BLADES = [
  { left: '6%', w: 34, c: NEON.rose, rot: -30, dur: 3.4, delay: 0, drift: 30, top: 80 },
  { left: '78%', w: 30, c: NEON.or, rot: 25, dur: 3.9, delay: -1.2, drift: -24, top: 120 },
  { left: '3%', w: 28, c: NEON.violet, rot: 60, dur: 4.4, delay: -2.6, drift: 40, top: 200 },
  { left: '90%', w: 32, c: NEON.rose, rot: -55, dur: 3.1, delay: -0.6, drift: -36, top: 250 },
  { left: '2%', w: 30, c: NEON.or, rot: -12, dur: 4.1, delay: -3.1, drift: 22, top: 360 },
  { left: '88%', w: 28, c: NEON.violet, rot: 35, dur: 3.6, delay: -1.9, drift: -18, top: 420 },
  { left: '48%', w: 26, c: '#ffffff', rot: 80, dur: 4.8, delay: -0.3, drift: 12, top: 60 },
  { left: '18%', w: 32, c: NEON.rose, rot: 40, dur: 3.7, delay: -2.2, drift: -30, top: 540 },
  { left: '70%', w: 30, c: NEON.or, rot: -40, dur: 4.3, delay: -3.6, drift: 26, top: 580 },
  { left: '34%', w: 24, c: NEON.violet, rot: 15, dur: 5.0, delay: -1.5, drift: -14, top: 300 },
];

/**
 * Lames néon du gagnant : tombent en tournant (transform et opacity) ; immobiles et semées sur
 * l'écran avec « réduire les animations ».
 */
export function NeonBlades({ reduced = false }) {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden" style={{ zIndex: 0 }}>
      {BLADES.map((b, i) => (
        <span
          key={i}
          className={reduced ? 'absolute' : 'cl-blade-fall absolute top-0'}
          style={{
            left: b.left,
            top: reduced ? b.top : 0,
            width: b.w,
            height: Math.round(b.w * 0.3),
            borderRadius: 3,
            background: b.c,
            boxShadow: `0 0 10px ${b.c === '#ffffff' ? NEON.rose : b.c}`,
            transform: reduced ? `rotate(${b.rot}deg)` : undefined,
            '--cl-rot': `${b.rot}deg`,
            '--cl-dur': `${b.dur}s`,
            '--cl-delay': `${b.delay}s`,
            '--cl-drift': `${b.drift}px`,
          }}
        />
      ))}
    </div>
  );
}

/** Bouton néon plein (« Retour au fil »…). */
export function NeonButton({ children, onClick, tone = 'solid' }) {
  const solid = tone === 'solid';
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-[52px] w-[calc(100%-32px)] items-center justify-center gap-2 rounded-2xl text-[15px] font-extrabold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      style={solid
        ? { background: NEON.roseFonce, boxShadow: '0 0 24px rgba(255,42,161,0.6)', outlineColor: NEON.roseClair }
        : { background: 'rgba(255,79,189,0.14)', border: `1.5px solid ${NEON.rose}`, outlineColor: NEON.roseClair }}
    >
      {children}
    </button>
  );
}
