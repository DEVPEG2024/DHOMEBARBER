import React, { useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { RefreshCw, X } from 'lucide-react';
import { isNative, hapticFeedback } from '@/lib/capacitor';
import { applyReadyUpdate, getReadyUpdate, subscribeReadyUpdate } from '@/lib/liveUpdate';

/**
 * « Nouvelle version prête » (31 déc. 2026) : dans les apps, quand une version reçue à distance est
 * téléchargée. « Actualiser » la prend tout de suite ; sans rien toucher, elle est prise au prochain
 * passage en arrière-plan, comme avant. La croix la cache jusqu'à la version suivante ou au
 * prochain lancement.
 *
 * Seulement sur des pages où l'on ne perd rien à recharger (liste ci-dessous, chemins exacts) :
 * jamais pendant une réservation, un match, un achat ni l'encaissement d'un rendez-vous. Sous les
 * fenêtres de l'app (z-40), au-dessus de la barre du bas, caché clavier ouvert (`booking-bar`).
 */
const PAGES = ['/', '/appointments', '/feed', '/profile', '/events', '/notifications', '/favorites', '/jeux', '/admin', '/admin/me'];

export default function LiveUpdateNotice() {
  const version = useSyncExternalStore(subscribeReadyUpdate, getReadyUpdate);
  const { pathname } = useLocation();
  const [closed, setClosed] = useState(null);
  const [state, setState] = useState('idle'); // idle | busy | failed

  if (!isNative || !version || closed === version || !PAGES.includes(pathname)) return null;

  const apply = async () => {
    setState('busy');
    hapticFeedback();
    try {
      await applyReadyUpdate();
    } catch {
      setState('failed');
    }
  };

  return (
    <div
      role="status"
      className="booking-bar fixed inset-x-0 z-40 mx-auto max-w-lg px-4"
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 96px)' }}
    >
      <div className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-card p-3 shadow-xl shadow-black/40">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-foreground">Nouvelle version prête</p>
          <p className="text-xs text-muted-foreground">
            {state === 'failed' ? 'Ferme l’app puis rouvre-la pour l’avoir.' : 'L’app se recharge en un instant.'}
          </p>
        </div>
        {state !== 'failed' && (
          <button
            type="button"
            onClick={apply}
            disabled={state === 'busy'}
            className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${state === 'busy' ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
            Actualiser
          </button>
        )}
        <button
          type="button"
          onClick={() => setClosed(version)}
          aria-label="Fermer"
          className="flex h-11 w-8 shrink-0 items-center justify-center text-muted-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
