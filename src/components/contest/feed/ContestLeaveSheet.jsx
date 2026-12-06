import React from 'react';
import { Loader2 } from 'lucide-react';
import NeonSheet from './NeonSheet';
import { JC } from './contestFeedUtils';

/**
 * Confirmation de « Me retirer du jeu » (contrat, section 7.7) : la réaction du compte sur la
 * publication du jeu est retirée, son pseudo et son accord au règlement effacés ; son numéro de
 * ticket lui reste s'il revient avant le tirage. Erreurs dans la fenêtre, jamais en toast.
 */
export default function ContestLeaveSheet({ ticketLabel, pending = false, serverError = null, onConfirm, onClose }) {
  return (
    <NeonSheet title="Me retirer du jeu ?" onClose={onClose} closeDisabled={pending}>
      <div className="flex flex-col gap-3.5">
        <p className="m-0 text-[14px] leading-[1.5]" style={{ color: JC.texte }}>
          Ton like sur la publication du jeu est retiré et ton pseudo Instagram effacé : tu ne seras pas
          dans le tirage. Tu peux revenir avant le tirage, avec le même numéro ({ticketLabel}).
        </p>
        {serverError && (
          <p
            role="alert"
            className="m-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold"
            style={{ background: 'rgba(248,113,113,0.12)', border: '1px solid rgba(248,113,113,0.5)', color: '#fecaca' }}
          >
            {serverError}
          </p>
        )}
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          className="h-[52px] rounded-[14px] text-[15px] font-extrabold flex items-center justify-center gap-2 disabled:opacity-70"
          style={{ background: '#b91c1c', color: '#fff' }}
        >
          {pending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {pending ? 'Envoi…' : 'Oui, me retirer du jeu'}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className="h-[52px] rounded-[14px] text-white text-[15px] font-extrabold flex items-center justify-center"
          style={{ border: `1.5px solid ${JC.rose}`, background: 'rgba(255,79,189,0.1)' }}
        >
          Garder ma participation
        </button>
      </div>
    </NeonSheet>
  );
}
