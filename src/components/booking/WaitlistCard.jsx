/**
 * Liste d'attente d'un barber (écran Créneau) : « Me prévenir si une place se libère », puis l'état
 * inscrit avec « Me retirer ». `compact` : version d'un seul jour complet, sous son message.
 * L'inscription ne vaut que par la notification : éteintes sur cet appareil, on propose de les activer.
 */
import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BellRing, Check } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import { hapticFeedback } from '@/lib/capacitor';
import { track } from '@/lib/analytics';
import { friendlyError } from '@/components/shared/LoadError';
import { getPushPermission, subscribeToPush } from '@/lib/pushNotifications';
import { barberFirstName } from '@/lib/lastMinute';
import { entryCovering, joinWaitlist, leaveWaitlist, useMyWaitlist, waitlistKeys, windowLabel } from '@/lib/waitlist';

/** Notifications de cet appareil pour un inscrit : rien si elles marchent, sinon quoi faire. */
export function WaitlistPushHint() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    getPushPermission().then((s) => { if (live) setState(s); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const activate = async () => {
    hapticFeedback();
    setBusy(true);
    try {
      await subscribeToPush();
      setState('granted');
      toast.success('Notifications activées');
    } catch (err) {
      const next = await getPushPermission().catch(() => null);
      setState(next);
      if (next !== 'denied') toast.error(friendlyError(err, "Impossible d'activer les notifications. Réessayez."));
    } finally {
      setBusy(false);
    }
  };
  if (!state || state === 'granted') return null;
  if (state === 'prompt' || state === 'optout') {
    return (
      <div className="mt-3">
        <p className="text-xs leading-relaxed text-amber-200/90">Les notifications sont éteintes sur cet appareil : sans elles, vous ne serez pas prévenu.</p>
        <button type="button" onClick={activate} disabled={busy}
          className="mt-2 min-h-[44px] w-full rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60">
          {busy ? 'Activation…' : 'Activer les notifications'}
        </button>
      </div>
    );
  }
  return (
    <p className="mt-3 text-xs leading-relaxed text-amber-200/90">
      {state === 'denied'
        ? 'Les notifications sont bloquées sur cet appareil : autorisez-les dans ses réglages pour être prévenu.'
        : "Ce navigateur ne reçoit pas les notifications : ouvrez l'application D'Home Barber avec le même compte pour être prévenu."}
    </p>
  );
}

/** Retrait de la liste, partagé avec Mes rendez-vous. */
export function useLeaveWaitlist(user) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => leaveWaitlist(id),
    onSuccess: (_, id) => {
      hapticFeedback();
      queryClient.setQueryData(waitlistKeys.mine(user?.email), (list) => (Array.isArray(list) ? list.filter((e) => String(e.id) !== String(id)) : list));
      queryClient.invalidateQueries({ queryKey: ['waitlist'] });
      toast.success("Vous n'êtes plus sur la liste d'attente");
    },
    onError: (err) => toast.error(friendlyError(err, 'Impossible de vous retirer de la liste. Réessayez.')),
  });
}

export default function WaitlistCard({ employee, serviceIds, from, until, compact = false }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const mine = useMyWaitlist(user);
  const entry = entryCovering(mine.data, { employeeId: employee.id, serviceIds, from, until });
  const barber = barberFirstName(employee);
  const when = windowLabel(from, until);

  const join = useMutation({
    mutationFn: () => joinWaitlist({ employeeId: employee.id, serviceIds, from, until }),
    onSuccess: (data) => {
      hapticFeedback();
      track('waitlist_join', { compact });
      if (data?.entry) {
        queryClient.setQueryData(waitlistKeys.mine(user?.email), (list) => [
          data.entry, ...(Array.isArray(list) ? list : []).filter((e) => String(e.id) !== String(data.entry.id)),
        ]);
      }
      queryClient.invalidateQueries({ queryKey: ['waitlist'] });
    },
    onError: (err) => toast.error(friendlyError(err, "Impossible de vous inscrire sur la liste d'attente. Réessayez.")),
  });
  const leave = useLeaveWaitlist(user);

  // Inscriptions pas encore lues : le bouton attend, il ne propose pas une seconde inscription
  const checking = !!user?.email && mine.isPending && mine.fetchStatus === 'fetching';

  if (entry) {
    return (
      <div role="status" className={`rounded-2xl border border-primary/30 bg-primary/10 p-4 text-left ${compact ? 'mt-4' : ''}`}>
        <p className="flex items-start gap-2 text-sm font-semibold text-foreground">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          Vous êtes sur la liste d'attente de {barber}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Notification dès qu'une place se libère {windowLabel(entry.from_date, entry.until_date)}. Le premier qui confirme a le rendez-vous.
        </p>
        <WaitlistPushHint />
        <button type="button" onClick={() => leave.mutate(entry.id)} disabled={leave.isPending}
          className="mt-1 min-h-[44px] text-xs font-semibold text-muted-foreground underline underline-offset-2 disabled:opacity-60">
          Me retirer de la liste
        </button>
      </div>
    );
  }

  const button = (
    <button type="button" onClick={() => join.mutate()} disabled={join.isPending || checking}
      className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/15 px-4 text-sm font-semibold text-primary transition-colors hover:bg-primary/25 disabled:opacity-60">
      <BellRing className="h-4 w-4 shrink-0" aria-hidden="true" />
      {join.isPending ? 'Inscription…' : compact ? 'Me prévenir si une place se libère ce jour-là' : "M'inscrire sur la liste d'attente"}
    </button>
  );
  if (compact) return button;
  return (
    <section aria-labelledby="waitlist-title" className="rounded-2xl border border-border bg-card p-4">
      <h2 id="waitlist-title" className="text-[15px] font-semibold text-foreground">Plus tôt avec {barber} ?</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        Si une place se libère {when}, vous recevez une notification. Le premier qui confirme a le rendez-vous.
      </p>
      {button}
    </section>
  );
}
