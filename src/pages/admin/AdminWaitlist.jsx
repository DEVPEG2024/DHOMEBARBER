/**
 * Liste d'attente (Admin, 1er janv. 2027, contrat : docs/fonctions/liste-attente.md).
 *
 * Qui attend une place, chez quel barber, pour quoi et jusqu'à quand, avec le téléphone du client.
 * Lecture seule : les inscrits sont prévenus par le serveur et le premier qui confirme a le rendez-vous,
 * le salon n'a rien à valider ici. Onglet « Terminées » : 30 derniers jours (purge du serveur).
 */
import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BellRing, Hourglass, Mail, Phone } from 'lucide-react';
import LoadError, { queryFailed } from '@/components/shared/LoadError';
import { formatParisDateTime } from '@/lib/giftCardDebit';
import { fetchAdminWaitlist, waitlistKeys, windowLabel } from '@/lib/waitlist';

const TABS = [
  { key: 'active', label: 'En attente', empty: "Personne n'est en liste d'attente." },
  { key: 'ended', label: 'Terminées', empty: 'Aucune inscription terminée depuis 30 jours.' },
];
const OUTCOMES = {
  booked: { label: 'RDV pris', tone: 'bg-green-500/15 text-green-300' },
  left: { label: 'Retiré de la liste', tone: 'bg-white/5 text-muted-foreground' },
  expired: { label: 'Date passée', tone: 'bg-amber-500/15 text-amber-300' },
};
const NO_BARBER = 'Barber supprimé';
const barberOf = (e) => e.employee_name || NO_BARBER;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const telHref = (phone) => `tel:${String(phone).replace(/[^\d+]/g, '')}`;
const pill = (on) => `min-h-11 rounded-full px-4 text-[13px] font-semibold transition-colors ${
  on ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-muted-foreground hover:text-foreground'
}`;

function Row({ entry }) {
  const outcome = OUTCOMES[entry.status];
  const name = entry.client_name || 'Client';
  const slot = entry.last_slot;
  const what = [barberOf(entry), (entry.service_names || []).join(' + '), entry.duration ? `${entry.duration} min` : ''];
  return (
    <li className="min-w-0 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words text-[15px] font-bold text-foreground">{name}</p>
        {outcome && <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${outcome.tone}`}>{outcome.label}</span>}
      </div>
      <p className="mt-0.5 break-words text-[13px] text-muted-foreground">{what.filter(Boolean).join(' · ')}</p>
      <p className="mt-2 text-sm font-semibold text-foreground">{capital(windowLabel(entry.from_date, entry.until_date))}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Inscription : {formatParisDateTime(entry.created_at)}
        {outcome && entry.ended_at ? ` · fin : ${formatParisDateTime(entry.ended_at)}` : ''}
      </p>
      {slot?.date && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-foreground">
          <BellRing className="mt-px h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span>Dernière place annoncée : {windowLabel(slot.date, slot.date)} à {slot.time}</span>
        </p>
      )}
      {!outcome && entry.client_phone && (
        <a href={telHref(entry.client_phone)} aria-label={`Appeler ${name}`}
          className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border text-[13px] font-semibold text-foreground hover:border-primary/40">
          <Phone className="h-4 w-4 text-primary" aria-hidden="true" />
          {entry.client_phone}
        </a>
      )}
      {!outcome && !entry.client_phone && entry.client_email && (
        <a href={`mailto:${entry.client_email}`} aria-label={`Écrire à ${name}`}
          className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-3 text-[13px] font-semibold text-foreground hover:border-primary/40">
          <Mail className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 truncate">{entry.client_email}</span>
        </a>
      )}
    </li>
  );
}

export default function AdminWaitlist() {
  const [tab, setTab] = useState('active');
  const [barber, setBarber] = useState(null);
  const listQ = useQuery({ queryKey: waitlistKeys.admin, queryFn: fetchAdminWaitlist, refetchInterval: 60 * 1000 });
  const rows = useMemo(() => listQ.data?.[tab] || [], [listQ.data, tab]);
  const barbers = useMemo(() => {
    const counts = new Map();
    for (const e of rows) counts.set(barberOf(e), (counts.get(barberOf(e)) || 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr'));
  }, [rows]);
  // Le barber filtré n'a plus d'inscrit (relecture, autre onglet) : toute la liste, jamais un faux vide
  const filter = barbers.some(([name]) => name === barber) ? barber : null;
  const list = filter ? rows.filter((e) => barberOf(e) === filter) : rows;
  const failed = queryFailed(listQ);

  return (
    <div>
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
          <Hourglass className="h-5 w-5 text-primary" aria-hidden="true" />
          Liste d'attente
        </h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Prévenus dès qu'une place se libère chez leur barber ; le premier qui confirme a le rendez-vous
        </p>
      </div>

      <div role="tablist" aria-label="Liste d'attente" className="mb-3 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={pill(tab === t.key)}>
            {t.label}{listQ.data && t.key === 'active' ? ` (${listQ.data.active.length})` : ''}
          </button>
        ))}
      </div>

      {barbers.length > 1 && (
        <div role="group" aria-label="Filtrer par barber" className="mb-5 flex flex-wrap gap-2">
          <button type="button" aria-pressed={!filter} onClick={() => setBarber(null)} className={pill(!filter)}>Tous</button>
          {barbers.map(([name, count]) => (
            <button key={name} type="button" aria-pressed={filter === name} onClick={() => setBarber(name)} className={pill(filter === name)}>
              {name} ({count})
            </button>
          ))}
        </div>
      )}

      {failed ? (
        <LoadError what="la liste d'attente" error={listQ.error} onRetry={listQ.refetch} retrying={listQ.isFetching} />
      ) : listQ.isPending ? (
        <div className="flex justify-center py-20">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
        </div>
      ) : list.length === 0 ? (
        <div className="py-16 text-center text-muted-foreground">
          <Hourglass className="mx-auto mb-2 h-10 w-10 opacity-30" aria-hidden="true" />
          <p className="text-sm">{TABS.find((t) => t.key === tab).empty}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {list.map((entry) => <Row key={entry.id} entry={entry} />)}
        </ul>
      )}
    </div>
  );
}
