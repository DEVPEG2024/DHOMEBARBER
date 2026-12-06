import React, { useState } from 'react';
import { formatTicket } from '@/lib/contest';
import { BARLOW, CARD_H, CARD_W, NEON, cleanInitials, swatchOf } from './liveUtils';

/**
 * Carte du défilé : photo de profil (ou initiales, ou silhouette) et numéro de ticket. **Jamais de
 * nom** (contrat, section 1). Carte fantôme (`ghost`, petite bande) : neutre, vide, sans numéro.
 * États : `mine` (entourée de blanc), `win` (agrandie, en or), `dim` (voisines éteintes à l'arrêt).
 */
function LiveCard({ card, index = null, mine = false, win = false, dim = false }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const initials = cleanInitials(card?.initials);
  const isGhost = !!card?.ghost;
  const sw = isGhost ? { bg: 'rgba(255,255,255,0.05)', fg: 'transparent' } : swatchOf(card, index);
  const photo = !photoFailed && card?.photo_url ? card.photo_url : null;

  let border = isGhost ? '1.5px solid rgba(255,255,255,0.1)' : '1.5px solid rgba(255,255,255,0.2)';
  let shadow = 'none';
  if (win) {
    border = `3px solid ${NEON.or}`;
    shadow = '0 0 30px rgba(255,211,107,0.9)';
  } else if (mine) {
    border = '2px solid #ffffff';
    shadow = '0 0 16px rgba(255,255,255,0.7)';
  }

  return (
    <div
      className="cl-card relative flex shrink-0 flex-col overflow-hidden"
      data-ticket={isGhost ? undefined : card?.ticket ?? ''}
      data-cl-ghost={isGhost ? '' : undefined}
      data-cl-winner={win ? '' : undefined}
      style={{
        width: CARD_W,
        height: CARD_H,
        borderRadius: 14,
        background: NEON.nuit3,
        border,
        boxShadow: shadow,
        boxSizing: 'border-box',
        opacity: dim ? 0.3 : 1,
        transform: win ? 'scale(1.28)' : dim ? 'scale(0.92)' : 'none',
        zIndex: win ? 2 : 1,
      }}
    >
      <div
        className="cl-face flex shrink-0 items-center justify-center overflow-hidden"
        style={{ height: win ? 89 : 92, background: sw.bg, color: sw.fg }}
      >
        {isGhost ? null : photo ? (
          <img
            src={photo}
            alt=""
            draggable={false}
            loading="eager"
            decoding="async"
            onError={() => setPhotoFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : initials ? (
          <span className="text-[26px] font-extrabold leading-none tracking-[0.02em]">{initials}</span>
        ) : (
          <svg width="40" height="40" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21a8 8 0 0 1 16 0Z" />
          </svg>
        )}
      </div>
      <div
        className="cl-num flex flex-1 items-center justify-center whitespace-nowrap"
        style={win
          ? { ...BARLOW, background: NEON.or, color: '#2a1a00', fontSize: 17, lineHeight: 1 }
          : { fontSize: 12, fontWeight: 800, color: '#ffffff' }}
      >
        {card?.ghost ? '' : formatTicket(card?.ticket)}
      </div>
    </div>
  );
}

export default React.memo(LiveCard);
