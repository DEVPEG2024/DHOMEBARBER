/**
 * Admin « Concours » (/admin/concours, admin seul ; contrat docs/fonctions/concours-contrat.md,
 * sections 2, 3, 4 et 6, maquette validée du 6 déc. 2026).
 * - Direct (carte néon : ce que voient les téléphones) : heure du tirage et de la notification,
 *   « Lancer le tirage maintenant », vérification du ticket tiré (coches, Conforme, Retirer), tours
 *   précédents, gagnant confirmé, « Ouvrir le direct ».
 * - Réglages : création si aucun concours, sinon modification ; annulation.
 * - Participants : compteurs, recherche, écarter / réintégrer.
 * Toutes les heures sur l'horloge du serveur (`server_now`), jamais celle de l'ordinateur seule.
 * Un barber n'a ni l'entrée de menu ni la page (AdminLayout le renvoie ; ici aussi, par sûreté).
 * Coupure d'urgence `CONTEST=off` : routes en 404 `disabled`, la page le dit.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Gift, Plus, Power, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import LoadError, { queryFailed } from '@/components/shared/LoadError';
import {
  CONTEST_ADMIN_KEY, CONTEST_KEY, NOTIFY_BEFORE_MS, contestEntriesKey, contestPhase, listContestEntries, listContestsAdmin,
  serverOffset, useContestLive, useServerNow,
} from '@/lib/contest';
import ContestLivePanel from '@/components/admin/contest/ContestLivePanel';
import ContestSettings from '@/components/admin/contest/ContestSettings';
import ContestEntries from '@/components/admin/contest/ContestEntries';
import { dayAndClock, msOf } from '@/components/admin/contest/contestAdminFormat';

/** Concours suivi par la page : le plus récent ouvert, sinon le plus récent terminé (jamais un annulé). */
function pickCurrent(contests) {
  const list = Array.isArray(contests) ? contests.filter((c) => c && c.id) : [];
  return list.find((c) => c.status === 'open') || list.find((c) => c.status === 'done') || null;
}

/** Relecture : toutes les 5 s dans les 10 min avant le tirage et pendant un tour, sinon toutes les 30 s. */
function adminRefetch(query) {
  const c = pickCurrent(query.state.data?.contests);
  if (!c || c.status !== 'open') return 30000;
  const draw = msOf(c.draw_at);
  if (c.round?.status === 'checking' || (draw != null && Date.now() >= draw - 2 * NOTIFY_BEFORE_MS)) return 5000;
  return 30000;
}

function Banner({ title, children }) {
  return (
    <div role="status" className="flex gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
      <AlertTriangle className="h-5 w-5 shrink-0 text-amber-500" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-semibold text-foreground">{title}</p>
        <p className="mt-1 text-xs text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}

export default function AdminContest() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);

  const adminQ = useQuery({
    queryKey: CONTEST_ADMIN_KEY,
    queryFn: listContestsAdmin,
    enabled: isAdmin,
    refetchInterval: adminRefetch,
  });
  const offset = useMemo(
    () => serverOffset(adminQ.data?.server_now, adminQ.dataUpdatedAt || Date.now()),
    [adminQ.data, adminQ.dataUpdatedAt],
  );
  const nowMs = useServerNow(offset);

  const current = pickCurrent(adminQ.data?.contests);
  const phase = current ? contestPhase(current, nowMs) : null;
  const liveOn = isAdmin && !!current && current.status === 'open'
    && (phase === 'soon' || phase === 'live' || current.round?.status === 'checking');
  const liveQ = useContestLive(current?.id, { enabled: liveOn });
  const entriesQ = useQuery({
    queryKey: contestEntriesKey(current?.id),
    queryFn: () => listContestEntries(current.id),
    enabled: isAdmin && !!current,
    refetchInterval: liveOn ? 15000 : 60000,
  });

  // Pendant le direct, la vue `live` (relue toutes les 1,5 s, remplacée par chaque réponse) fait foi :
  // une liste admin partie avant une coche la ferait sauter. Hors direct, la plus fraîche des deux.
  const live = liveQ.data && (liveOn || liveQ.dataUpdatedAt >= adminQ.dataUpdatedAt) ? liveQ.data : null;
  const round = (live ? live.round : current?.round) || null;

  // Nouveau tour : nom complet, email et pseudo du ticket tiré relus tout de suite
  const roundId = round?.id || null;
  const currentId = current?.id || null;
  useEffect(() => {
    if (roundId && currentId) queryClient.invalidateQueries({ queryKey: contestEntriesKey(currentId) });
  }, [roundId, currentId, queryClient]);

  const entries = useMemo(() => (Array.isArray(entriesQ.data?.entries) ? entriesQ.data.entries : []), [entriesQ.data]);
  const pastRounds = useMemo(() => {
    if (Array.isArray(live?.rounds)) return live.rounds.filter((r) => r && r.round);
    // Hors direct (concours terminé) : tours d'avant relus dans les participations tirées
    return entries
      .filter((e) => e.drawn_round && (!round || Number(e.drawn_round) !== Number(round.round)))
      .map((e) => ({ round: Number(e.drawn_round), ticket: e.ticket, status: 'rejected' }))
      .sort((a, b) => a.round - b.round);
  }, [live, entries, round]);

  if (user && !isAdmin) return <Navigate to="/admin" replace />;

  // 404 { code: 'disabled' } : concours coupé (CONTEST=off) ; 404 sans code : serveur d'avant le concours
  const err = adminQ.error;
  const notFound = err?.status === 404 && !adminQ.data;
  const switchedOff = notFound && err?.data?.code === 'disabled';
  const serverMissing = notFound && !switchedOff;
  const failed = !notFound && queryFailed(adminQ);
  const loading = !failed && !notFound && adminQ.isPending;
  const ready = !!adminQ.data;

  const participants = Number(live?.participants ?? current?.participants ?? 0) || 0;
  // Défilé en cours (du tirage à `reveal_at`) : rien ne doit désigner le ticket tiré
  const revealMs = round?.status === 'checking' ? msOf(round.reveal_at) : null;
  const spinning = revealMs != null && nowMs < revealMs;
  let subtitle = 'Concours Instagram du salon, tirage en direct dans l’app';
  if (current?.status === 'open') {
    const start = msOf(current.starts_at);
    subtitle = !current.post_id && start != null && start > nowMs
      ? `${current.title} · publication prévue le ${dayAndClock(start)}`
      : `${current.title} · en cours, épinglé en tête de News Gang`;
  } else if (current?.status === 'done') {
    subtitle = `${current.title} · tirage fait`;
  }

  return (
    <div className="min-w-0 max-w-6xl space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.2em] text-primary">News Gang</p>
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
            <Gift className="h-6 w-6 shrink-0 text-[#ff4fbd]" aria-hidden="true" />
            Jeu concours
          </h1>
          <p className="mt-1 break-words text-sm text-muted-foreground">{loading ? 'Chargement…' : subtitle}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {ready && current?.status === 'done' && !creating && (
            <Button size="sm" onClick={() => setCreating(true)} className="min-h-10 rounded-xl">
              <Plus className="mr-1 h-4 w-4" aria-hidden="true" /> Nouveau concours
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            onClick={() => queryClient.invalidateQueries({ queryKey: CONTEST_KEY })}
            disabled={adminQ.isFetching}
            aria-label="Actualiser"
            className="text-muted-foreground"
          >
            <RefreshCw className={`h-4 w-4 ${adminQ.isFetching ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {switchedOff && (
        <Banner title="Le jeu concours est coupé">
          La variable Heroku <code>CONTEST=off</code> est posée : la fiche, le direct et les routes du concours sont fermés.
          La publication du fil reste visible comme une publication normale.
        </Banner>
      )}
      {serverMissing && (
        <Banner title="Le serveur ne connaît pas encore le jeu concours.">
          Les routes <code>/contests</code> du serveur (<code>routes/contests.js</code>) doivent être déployées sur Heroku.
        </Banner>
      )}
      {failed && <LoadError what="le jeu concours" error={err} onRetry={adminQ.refetch} retrying={adminQ.isFetching} />}

      {loading && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2" aria-busy="true">
          <div className="h-64 animate-pulse rounded-2xl border border-border bg-card" />
          <div className="h-64 animate-pulse rounded-2xl border border-border bg-card" />
        </div>
      )}

      {ready && !current && (
        <div className="max-w-2xl">
          <ContestSettings contest={null} nowMs={nowMs} />
        </div>
      )}

      {ready && current && (
        <>
          {creating && (
            <div className="max-w-2xl">
              <ContestSettings contest={null} nowMs={nowMs} onClose={() => setCreating(false)} />
            </div>
          )}
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            <ContestLivePanel
              contest={current}
              round={round}
              pastRounds={pastRounds}
              entries={entries}
              viewers={Number.isFinite(Number(live?.viewers)) ? Number(live.viewers) : null}
              participants={participants}
              nowMs={nowMs}
            />
            <ContestSettings key={current.id} contest={current} nowMs={nowMs} />
          </div>
          <ContestEntries contest={current} query={entriesQ} round={round} stats={current} spinning={spinning} />
        </>
      )}

      {(ready || switchedOff) && (
        <section className={`rounded-2xl border p-4 text-xs leading-relaxed ${switchedOff ? 'border-amber-500/30 bg-amber-500/10' : 'border-border bg-card'}`}>
          <p className="flex items-start gap-2 text-sm font-bold leading-snug text-foreground">
            <Power className={`mt-0.5 h-4 w-4 shrink-0 ${switchedOff ? 'text-amber-500' : 'text-primary'}`} aria-hidden="true" />
            <span className="min-w-0">
              Coupure d’urgence : variable Heroku{' '}
              <code className="whitespace-nowrap rounded bg-secondary px-1.5 py-0.5 text-[12px]">CONTEST=off</code>
            </span>
          </p>
          <p className="mt-1.5 text-muted-foreground">
            Le concours disparaît alors de l’app (fiche, direct, notifications). Pour le rouvrir, supprimer la variable.
          </p>
        </section>
      )}
    </div>
  );
}
