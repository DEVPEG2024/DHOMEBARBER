import React from 'react';
import { formatTicket } from '@/lib/contest';
import { JC, BARLOW, drawDayShort, drawHourLabel } from './contestFeedUtils';

/**
 * Ticket du participant : « Ton ticket N° 0215 », son @pseudo, et le talon du tirage (jour, heure
 * de Paris). Le numéro est le titre de la fiche (`headingId`).
 */
export default function ContestTicket({ ticket, instagram, drawAt, headingId }) {
  return (
    <div
      className="relative flex rounded-2xl overflow-hidden"
      style={{ border: `1.5px solid ${JC.rose}`, background: 'rgba(255,79,189,0.1)', boxShadow: '0 0 18px rgba(255,79,189,0.35)' }}
    >
      <div className="flex-1 min-w-0 px-3.5 py-3">
        <p className="m-0 text-[11px] font-extrabold tracking-[0.16em] uppercase" style={{ color: JC.roseClair }}>Ton ticket</p>
        <h2
          id={headingId}
          className="mt-0.5 mb-0 text-[clamp(32px,11vw,42px)] leading-none text-white whitespace-nowrap"
          style={{ ...BARLOW, textShadow: '0 0 12px rgba(255,79,189,0.9)' }}
        >
          {formatTicket(ticket)}
        </h2>
        {instagram
          ? <p className="mt-1 mb-0 text-[12px] font-semibold truncate" style={{ color: JC.texte2 }}>@{instagram}</p>
          : <p className="mt-1 mb-0 text-[12px] font-semibold" style={{ color: '#fff3d0' }}>Pseudo Instagram à ajouter</p>}
      </div>
      <div
        className="relative w-24 shrink-0 flex flex-col items-center justify-center gap-0.5 text-center p-2"
        style={{ borderLeft: '2px dashed rgba(255,79,189,0.55)' }}
      >
        {/* Encoches du talon */}
        <span aria-hidden="true" className="absolute -top-[11px] -left-3 w-[22px] h-[22px] rounded-full" style={{ background: JC.nuit2 }} />
        <span aria-hidden="true" className="absolute -bottom-[11px] -left-3 w-[22px] h-[22px] rounded-full" style={{ background: JC.nuit2 }} />
        <span className="text-[10px] font-extrabold tracking-[0.14em] uppercase" style={{ color: JC.roseClair }}>Tirage</span>
        <span className="text-[22px] leading-none text-white" style={BARLOW}>{drawDayShort(drawAt)}</span>
        <span className="text-[12px] font-bold" style={{ color: JC.texte2 }}>{drawHourLabel(drawAt)}</span>
      </div>
    </div>
  );
}
