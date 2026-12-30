/** Mes rendez-vous, onglet « À venir » : listes d'attente en cours du client, avec « Me retirer ». */
import React from 'react';
import { BellRing } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useMyWaitlist, windowLabel } from '@/lib/waitlist';
import { WaitlistPushHint, useLeaveWaitlist } from '@/components/booking/WaitlistCard';

export default function WaitlistMine() {
  const { user } = useAuth();
  const { data } = useMyWaitlist(user);
  const leave = useLeaveWaitlist(user);
  if (!Array.isArray(data) || data.length === 0) return null;
  return (
    <section aria-labelledby="waitlist-mine-title" className="mb-5 rounded-2xl border border-border bg-card p-4">
      <h2 id="waitlist-mine-title" className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
        <BellRing className="h-4 w-4 text-primary" aria-hidden="true" />
        Liste d'attente
      </h2>
      <ul>
        {data.map((e) => (
          <li key={e.id} className="flex items-center justify-between gap-3 border-b border-border py-2 last:border-0">
            <span className="min-w-0 text-xs leading-relaxed text-muted-foreground">
              <span className="font-semibold text-foreground">{e.employee_name}</span>, {windowLabel(e.from_date, e.until_date)}
            </span>
            <button type="button" onClick={() => leave.mutate(e.id)} disabled={leave.isPending}
              aria-label={`Me retirer de la liste d'attente de ${e.employee_name}, ${windowLabel(e.from_date, e.until_date)}`}
              className="min-h-[44px] shrink-0 text-xs font-semibold text-primary disabled:opacity-60">
              Me retirer
            </button>
          </li>
        ))}
      </ul>
      <WaitlistPushHint />
    </section>
  );
}
