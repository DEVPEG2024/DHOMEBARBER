import React, { useState } from 'react';
import { JC, KAUSHAN, BARLOW } from './contestFeedUtils';

/**
 * Affiche du concours (carrée, donnée par le serveur : `contest.poster_url`). Sans affiche, ou si
 * l'image ne charge pas : fond néon dégradé avec le titre.
 *
 * @param {object} props
 * @param {object} props.contest
 * @param {string} [props.className]  taille (carré plein par défaut)
 * @param {boolean} [props.decorative]  image décorative (texte alternatif vide)
 * @param {boolean} [props.compact]  vignette : titre plus petit sur le fond de repli
 * @param {boolean} [props.plain]  fond de repli sans texte (bandeau sous un autre titre)
 */
export default function ContestPoster({ contest, className = 'w-full aspect-square', decorative = false, compact = false, plain = false, style }) {
  const [failed, setFailed] = useState(false);
  const url = contest?.poster_url;
  const alt = decorative ? '' : `Affiche du jeu concours D'Home Barber : ${contest?.title || 'lot à gagner'}`;

  if (url && !failed) {
    return (
      <img
        src={url}
        alt={alt}
        decoding="async"
        onError={() => setFailed(true)}
        className={`${className} block object-cover`}
        style={style}
      />
    );
  }

  return (
    <div
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : alt}
      aria-hidden={decorative ? 'true' : undefined}
      className={`${className} relative overflow-hidden flex flex-col items-center justify-center text-center px-4`}
      style={{
        ...style,
        background: `radial-gradient(120% 80% at 20% 0%, rgba(168,85,247,0.55) 0%, transparent 60%),
          radial-gradient(100% 70% at 90% 100%, rgba(255,42,161,0.6) 0%, transparent 65%),
          linear-gradient(165deg, ${JC.nuit3} 0%, ${JC.nuit} 55%, #2a0a3a 100%)`,
      }}
    >
      {/* Horizon néon façon affiche : deux lignes de lueur, sans image */}
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-[22%] h-px"
        style={{ background: JC.rose, boxShadow: `0 0 14px 3px ${JC.rose}` }}
      />
      <span
        aria-hidden="true"
        className="absolute inset-x-[12%] bottom-[16%] h-px opacity-70"
        style={{ background: JC.violet, boxShadow: `0 0 12px 2px ${JC.violet}` }}
      />
      {!compact && !plain && (
        <span
          aria-hidden="true"
          className="relative text-[clamp(22px,8vw,34px)] leading-none text-white"
          style={{ ...KAUSHAN, textShadow: `0 0 14px ${JC.rose}` }}
        >
          Jeu concours
        </span>
      )}
      {!plain && <span
        aria-hidden="true"
        className={`relative mt-1 uppercase leading-[0.95] ${compact ? 'text-[18px]' : 'text-[clamp(30px,11vw,52px)]'}`}
        style={{ ...BARLOW, color: JC.rose, textShadow: `0 0 16px rgba(255,79,189,0.85)` }}
      >
        {contest?.title || 'Jeu concours'}
      </span>}
    </div>
  );
}
