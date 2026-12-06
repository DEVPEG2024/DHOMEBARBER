/**
 * Participants du jeu concours (Admin → Concours ; contrat docs/fonctions/concours-contrat.md,
 * section 4 : `GET /contests/:id/entries`, `PATCH /contests/:id/entries/:entryId`).
 * Compteurs, recherche (nom, email, @pseudo, ticket), filtres ; tableau sur grand écran, cartes sur
 * téléphone (aucun défilement de la page) ; « Écarter » (motif) / « Réintégrer ». Une participation
 * en cours de vérification ne s'écarte pas (409 `in_check`).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Ban, Instagram, Search, UserCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import OutLink from './ExternalLink';
import LoadError, { queryFailed } from '@/components/shared/LoadError';
import { adminErrorMessage } from '@/lib/adminErrors';
import { CONTEST_KEY, formatTicket, instagramProfileUrl, updateContestEntry } from '@/lib/contest';
import {
  ENTRY_FILTERS, REASON_MAX, contestAdminError, matchesFilter, matchesSearch, shortStamp,
} from './contestAdminFormat';

const PAGE = 50;
const WIDE_QUERY = '(min-width: 1024px)';

/** Grand écran (tableau) ou téléphone (cartes), suivi au redimensionnement. */
function useWide() {
  const read = () => {
    try { return typeof window !== 'undefined' && !!window.matchMedia?.(WIDE_QUERY).matches; } catch { return false; }
  };
  const [wide, setWide] = useState(read);
  useEffect(() => {
    let mq;
    try { mq = window.matchMedia(WIDE_QUERY); } catch { return undefined; }
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return wide;
}

function Chip({ tone = 'muted', children, title }) {
  const tones = {
    green: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500',
    red: 'border-red-500/30 bg-red-500/10 text-red-500',
    amber: 'border-amber-500/30 bg-amber-500/10 text-amber-500',
    pink: 'border-[#ff4fbd]/40 bg-[#ff4fbd]/10 text-[#e0399f] dark:text-[#ff9bd6]',
    muted: 'border-border bg-secondary text-muted-foreground',
  };
  return (
    <span title={title} className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tones[tone] || tones.muted}`}>
      {children}
    </span>
  );
}

/**
 * Pastilles d'état d'une participation (`reaction` : dire « Réaction retirée », sauf dans le tableau qui
 * a sa colonne). `hideRound` : tour en plein défilé, dont la pastille « Tiré » attend l'arrêt (l'écran
 * de l'ordinateur du salon peut être vu du public).
 */
function StatusChips({ entry, reaction = true, hideRound = null }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {entry.excluded
        ? <Chip tone="red">Écarté</Chip>
        : entry.eligible
          ? <Chip tone="green">Valable</Chip>
          : !entry.liked && reaction
            ? <Chip tone="amber" title="La réaction sur la publication du concours a été retirée">Réaction retirée</Chip>
            : <Chip>Non valable</Chip>}
      {entry.drawn_round && Number(entry.drawn_round) !== hideRound ? <Chip tone="pink">Tiré · tour {entry.drawn_round}</Chip> : null}
    </span>
  );
}

function InstagramCell({ entry }) {
  if (!entry.instagram) return <Chip tone="amber">Sans pseudo</Chip>;
  return (
    <OutLink
      href={entry.instagram_url || instagramProfileUrl(entry.instagram)}
      className="inline-flex max-w-full items-center gap-1 font-medium text-primary hover:underline"
    >
      <Instagram className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 truncate">@{entry.instagram}</span>
    </OutLink>
  );
}

function EntryAction({ entry, inCheck, busy, onExclude, onRestore }) {
  if (inCheck) return <span className="text-[11px] font-semibold text-[#e0399f] dark:text-[#ff9bd6]">En vérification</span>;
  const label = `${entry.excluded ? 'Réintégrer' : 'Écarter'} ${formatTicket(entry.ticket)}`;
  return entry.excluded ? (
    <button
      type="button"
      onClick={() => onRestore(entry)}
      disabled={busy}
      aria-label={label}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
    >
      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> Réintégrer
    </button>
  ) : (
    <button
      type="button"
      onClick={() => onExclude(entry)}
      disabled={busy}
      aria-label={label}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-red-500/30 px-2.5 text-xs font-semibold text-red-500 hover:bg-red-500/10 disabled:opacity-50"
    >
      <Ban className="h-3.5 w-3.5" aria-hidden="true" /> Écarter
    </button>
  );
}

function Stat({ label, value }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-secondary/30 px-3 py-2">
      <p className="truncate text-[11px] text-muted-foreground">{label}</p>
      <p className="font-display text-xl font-bold tabular-nums leading-tight text-foreground">{value ?? '—'}</p>
    </div>
  );
}

/**
 * `contest` : le concours ; `query` : requête de `GET /contests/:id/entries` ; `round` : dernier tour
 * (une participation en vérification ne s'écarte pas) ; `stats` : compteurs de `GET /contests/admin`.
 */
export default function ContestEntries({ contest, query, round, stats, spinning = false }) {
  const queryClient = useQueryClient();
  const wide = useWide();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [shown, setShown] = useState(PAGE);
  const [excluding, setExcluding] = useState(null); // participation à écarter
  const [reason, setReason] = useState('');
  const [busyId, setBusyId] = useState(null);

  const entries = useMemo(() => (Array.isArray(query.data?.entries) ? query.data.entries.filter((e) => e && e.id) : []), [query.data]);
  const list = useMemo(
    () => entries.filter((e) => matchesFilter(e, filter) && matchesSearch(e, search)),
    [entries, filter, search],
  );
  useEffect(() => { setShown(PAGE); }, [search, filter]);

  // Pendant le défilé, rien ne désigne le ticket tiré : ni « En vérification », ni « Tiré », et toutes
  // les actions attendent l'arrêt (une seule ligne grisée suffirait à le trahir)
  const inCheckTicket = round?.status === 'checking' && !spinning ? Number(round.ticket) : null;
  const hideRound = spinning && round ? Number(round.round) : null;
  const editable = contest.status === 'open';

  const mutation = useMutation({
    mutationFn: ({ entry, excluded, why }) => updateContestEntry(contest.id, entry.id, excluded ? { excluded: true, ...(why ? { reason: why } : {}) } : { excluded: false }),
    onMutate: ({ entry }) => setBusyId(entry.id),
    onSuccess: (_res, { entry, excluded }) => {
      toast.success(excluded ? `${formatTicket(entry.ticket)} écarté du tirage` : `${formatTicket(entry.ticket)} réintégré`);
      setExcluding(null);
      queryClient.invalidateQueries({ queryKey: CONTEST_KEY });
    },
    onError: (err) => toast.error(contestAdminError(err, 'Enregistrement impossible. Réessayez.', adminErrorMessage)),
    onSettled: () => setBusyId(null),
  });

  const openExclude = (entry) => { setReason(''); setExcluding(entry); };
  const restore = (entry) => mutation.mutate({ entry, excluded: false });

  const total = query.data?.total ?? stats?.entries_total ?? null;
  const eligible = query.data?.eligible ?? stats?.participants ?? null;
  const noHandle = query.data ? entries.filter((e) => !e.instagram).length : stats?.without_instagram ?? null;
  const visible = list.slice(0, shown);

  let body;
  if (queryFailed(query)) {
    body = <LoadError what="les participants" error={query.error} onRetry={query.refetch} retrying={query.isFetching} compact />;
  } else if (query.isPending) {
    body = (
      <div className="space-y-2" aria-busy="true">
        {[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl border border-border bg-secondary/30" />)}
      </div>
    );
  } else if (entries.length === 0) {
    body = (
      <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
        Aucune participation pour l’instant. Chaque ❤️ sur la publication du concours donne un ticket.
      </p>
    );
  } else if (list.length === 0) {
    body = (
      <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
        {search.trim() ? `Aucun participant ne correspond à « ${search.trim()} ».` : 'Aucun participant dans ce filtre.'}
      </p>
    );
  } else if (wide) {
    body = (
      <div className="min-w-0 overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[820px] border-collapse text-[13px]">
          <caption className="sr-only">Participants du concours</caption>
          <thead className="bg-secondary/40 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 font-semibold">Ticket</th>
              <th scope="col" className="px-3 py-2 font-semibold">Nom</th>
              <th scope="col" className="px-3 py-2 font-semibold">Email</th>
              <th scope="col" className="px-3 py-2 font-semibold">Instagram</th>
              <th scope="col" className="px-3 py-2 font-semibold">Réaction</th>
              <th scope="col" className="px-3 py-2 font-semibold">État</th>
              {editable && <th scope="col" className="px-3 py-2 text-right font-semibold">Action</th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((e) => (
              <tr key={e.id} className={`border-t border-border align-top ${e.excluded ? 'bg-red-500/[0.04]' : ''}`}>
                <td className="whitespace-nowrap px-3 py-2.5 font-bold tabular-nums text-foreground">{formatTicket(e.ticket)}</td>
                <td className="max-w-[200px] px-3 py-2.5">
                  <span className="block truncate font-medium text-foreground">{e.name || 'Compte sans nom'}</span>
                  {e.created_at && <span className="block text-[11px] text-muted-foreground">{shortStamp(e.created_at)}</span>}
                </td>
                <td className="max-w-[230px] px-3 py-2.5">
                  <a href={`mailto:${e.email}`} className="block truncate text-muted-foreground hover:text-foreground">{e.email}</a>
                </td>
                <td className="max-w-[180px] px-3 py-2.5"><InstagramCell entry={e} /></td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  {e.liked ? <span className="text-foreground"><span aria-hidden="true">❤️ </span>Oui</span> : <span className="text-amber-500">Retirée</span>}
                </td>
                <td className="px-3 py-2.5">
                  <StatusChips entry={e} reaction={false} hideRound={hideRound} />
                  {e.excluded && e.excluded_reason && <span className="mt-1 block max-w-[220px] break-words text-[11px] text-muted-foreground">{e.excluded_reason}</span>}
                </td>
                {editable && (
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    <EntryAction entry={e} inCheck={inCheckTicket === Number(e.ticket)} busy={spinning || busyId === e.id} onExclude={openExclude} onRestore={restore} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  } else {
    body = (
      <ul className="flex flex-col gap-2" aria-label="Participants du concours">
        {visible.map((e) => (
          <li key={e.id} className={`min-w-0 rounded-xl border p-3 ${e.excluded ? 'border-red-500/30 bg-red-500/[0.04]' : 'border-border bg-secondary/20'}`}>
            <div className="flex min-w-0 items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex min-w-0 items-baseline gap-2">
                  <span className="shrink-0 font-bold tabular-nums text-foreground">{formatTicket(e.ticket)}</span>
                  <span className="min-w-0 truncate text-sm font-medium text-foreground">{e.name || 'Compte sans nom'}</span>
                </p>
                <a href={`mailto:${e.email}`} className="block truncate text-xs text-muted-foreground hover:text-foreground">{e.email}</a>
              </div>
              {editable && (
                <EntryAction entry={e} inCheck={inCheckTicket === Number(e.ticket)} busy={spinning || busyId === e.id} onExclude={openExclude} onRestore={restore} />
              )}
            </div>
            <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
              <InstagramCell entry={e} />
              <StatusChips entry={e} hideRound={hideRound} />
            </div>
            {e.excluded && e.excluded_reason && <p className="mt-1.5 break-words text-[11px] text-muted-foreground">Motif : {e.excluded_reason}</p>}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby="concours-participants" className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 id="concours-participants" className="mb-3 flex items-center gap-2 text-base font-bold text-foreground">
        <Users className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        Participants
      </h2>

      <div className="mb-3 grid grid-cols-3 gap-2" role="group" aria-label="Compteurs des participants">
        <Stat label="Valables" value={eligible} />
        <Stat label="Total" value={total} />
        <Stat label="Sans pseudo" value={noHandle} />
      </div>

      <div className="mb-3 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nom, email, @pseudo ou N°"
            aria-label="Rechercher un participant"
            className="h-11 w-full min-w-0 rounded-xl border-border bg-secondary/60 pl-9 text-[15px]"
          />
        </div>
        <div role="group" aria-label="Filtrer les participants" className="flex min-w-0 flex-wrap gap-1">
          {ENTRY_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={`min-h-9 rounded-full px-3 text-xs font-semibold transition-colors ${
                filter === f.key ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {body}

      {list.length > shown && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{shown} sur {list.length} affichés</p>
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE)}
            className="min-h-10 rounded-xl border border-border px-4 text-[13px] font-semibold text-foreground hover:bg-secondary"
          >
            Afficher {Math.min(PAGE, list.length - shown)} de plus
          </button>
        </div>
      )}

      <Dialog open={!!excluding} onOpenChange={(open) => { if (!open && !mutation.isPending) setExcluding(null); }}>
        <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto border-border bg-card">
          <DialogHeader className="text-left">
            <DialogTitle>Écarter {excluding ? formatTicket(excluding.ticket) : ''} ?</DialogTitle>
            <DialogDescription>
              {excluding?.name || 'Ce participant'} ne pourra pas être tiré au sort. Vous pourrez le réintégrer
              avant le tirage.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!excluding || mutation.isPending) return;
              mutation.mutate({ entry: excluding, excluded: true, why: reason.trim().slice(0, REASON_MAX) });
            }}
            className="flex min-w-0 flex-col gap-3"
          >
            <div className="flex flex-col gap-1.5">
              <label htmlFor="concours-motif-ecart" className="text-xs font-semibold text-foreground/85">Motif (facultatif, visible de l’équipe seulement)</label>
              <Textarea
                id="concours-motif-ecart"
                value={reason}
                maxLength={REASON_MAX}
                rows={3}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Faux compte, doublon…"
                className="rounded-xl bg-secondary/60 text-[15px]"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setExcluding(null)} disabled={mutation.isPending} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-muted-foreground hover:text-foreground">
                Annuler
              </button>
              <button type="submit" disabled={mutation.isPending} className="min-h-11 rounded-xl bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60">
                {mutation.isPending ? 'Enregistrement…' : 'Écarter du tirage'}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
