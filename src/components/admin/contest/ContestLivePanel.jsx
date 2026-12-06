/**
 * Direct du jeu concours, côté admin (contrat docs/fonctions/concours-contrat.md, sections 4 et 6) :
 * la carte néon de la page (elle montre ce que voient les téléphones), le reste de la page garde le
 * vert de l'admin.
 * - Avant l'heure : « Tirage à 18:00 · notification à 17:55 », compte à rebours sur l'heure du
 *   serveur, « Lancer le tirage maintenant » (dès `draw_at − 5 min`, avec confirmation).
 * - Pendant un tour : ticket tiré ; à l'arrêt du défilé (`reveal_at`), nom complet, email, @pseudo
 *   (profil Instagram) et post Instagram ; coches « Abonné » et « ≥ N identifications » envoyées tout
 *   de suite (`PATCH …/draws/:id`, vues par tous) ; « Conforme » (les deux coches exigées,
 *   confirmation) ; « Retirer » (motif, confirmation : un nouveau tour part tout de suite).
 * - Tours précédents, gagnant confirmé, « Ouvrir le direct » (/concours/direct).
 * Chaque réponse du serveur (vue `live`) remplace le cache de `useContestLive` : l'écran suit sans
 * attendre la relecture de 1,5 s.
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink, Instagram, Mail, Radio, Shuffle, Trophy, Undo2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/textarea';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import OutLink from './ExternalLink';
import { adminErrorMessage, isUncertainSend } from '@/lib/adminErrors';
import { isNative } from '@/lib/capacitor';
import {
  CONTEST_KEY, CONTEST_LIVE_PATH, checkContestDraw, confirmContestDraw, contestLiveKey, contestPhase,
  drawContest, formatDrawDate, formatTicket, instagramProfileUrl, rejectContestDraw,
} from '@/lib/contest';
import {
  REASON_MAX, contestAdminError, countdownLabel, dayAndClock, msOf, notifyClockOf, parisClockOf,
} from './contestAdminFormat';

// Palette de l'affiche (nuit, néon rose, violet, or)
const C = {
  night: '#12061f',
  neon: '#ff4fbd',
  hot: '#ff2aa1',
  pink: '#ff9bd6',
  lilac: '#e9d5ff',
  gold: '#ffd36b',
};
const DISPLAY = { fontFamily: "'Barlow Condensed', 'Arial Narrow', Inter, sans-serif", fontStyle: 'italic', fontWeight: 800 };

const plural = (n, one, many) => (Number(n) === 1 ? one : many);

/**
 * Erreur d'une action du direct. Coupure réseau : l'action est peut-être passée (tirage lancé,
 * gagnant confirmé) ; la page se relit au retour du réseau, on le dit plutôt que « réessayez ».
 */
function liveError(err, fallback) {
  if (isUncertainSend(err)) return 'Pas de connexion internet : l’action est peut-être passée. La page se met à jour dès le retour du réseau, vérifiez avant de recommencer.';
  return contestAdminError(err, fallback, adminErrorMessage);
}

function PhaseBadge({ phase, viewers }) {
  if (phase === 'live' || phase === 'soon') {
    const live = phase === 'live';
    return (
      <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-extrabold uppercase tracking-[0.1em] text-white" style={{ background: C.hot }}>
        <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
        <span>{live ? 'En direct' : 'Bientôt'}</span>
        {Number.isFinite(viewers) && viewers > 0 ? <span className="font-semibold normal-case tracking-normal">· {viewers} {plural(viewers, 'regarde', 'regardent')}</span> : null}
      </span>
    );
  }
  const label = phase === 'done' ? 'Terminé' : 'À venir';
  return (
    <span className="inline-flex h-7 shrink-0 items-center rounded-full border px-2.5 text-[11px] font-bold uppercase tracking-[0.1em]" style={{ borderColor: `${C.neon}80`, color: C.pink }}>
      {label}
    </span>
  );
}

/** Lien en rose néon : email, ou profil / post Instagram (navigateur intégré dans les apps). */
function NeonLink({ href, children, icon: Icon = ExternalLink, mail = false }) {
  const className = 'inline-flex min-h-8 max-w-full items-center gap-1.5 text-[13px] font-bold hover:underline';
  const inner = (
    <>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 truncate">{children}</span>
    </>
  );
  return mail
    ? <a href={href} className={className} style={{ color: C.pink }}>{inner}</a>
    : <OutLink href={href} className={className} style={{ color: C.pink }}>{inner}</OutLink>;
}

/** Identité du participant tiré (vue de l'admin : nom complet, email, pseudo). */
function DrawnIdentity({ round, entry }) {
  const name = entry?.name || round?.name || 'Participant';
  const insta = entry?.instagram || null;
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-extrabold uppercase tracking-[0.14em]" style={{ color: '#ffb3e0' }}>Ticket tiré · tour {round.round}</p>
      <p className="mt-0.5 break-words text-[28px] leading-[1.1] text-white sm:text-[30px]" style={DISPLAY}>
        {formatTicket(round.ticket)} · {name}
      </p>
      <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        {entry?.email && <NeonLink href={`mailto:${entry.email}`} icon={Mail} mail>{entry.email}</NeonLink>}
        {insta
          ? <NeonLink href={entry.instagram_url || instagramProfileUrl(insta)} icon={Instagram}>@{insta}</NeonLink>
          : entry && <span className="text-[13px] font-semibold text-amber-300">Sans pseudo Instagram</span>}
      </div>
    </div>
  );
}

/** Vérification d'un tour (clé = id du tour : les coches en attente repartent de zéro à chaque tour). */
function CheckingRound({ contest, round, entry, nowMs, onPutLive, onChanged }) {
  const revealMs = msOf(round.reveal_at);
  const revealed = revealMs == null || nowMs >= revealMs;
  const serverChecks = { follow: round.checks?.follow === true, tags: round.checks?.tags === true };
  // Coche envoyée, pas encore relue : affichée tout de suite, gardée jusqu'à ce que le serveur la rende
  const [pending, setPending] = useState({});
  useEffect(() => {
    setPending((p) => {
      const next = { ...p };
      let changed = false;
      for (const k of Object.keys(next)) {
        if (next[k] === serverChecks[k]) { delete next[k]; changed = true; }
      }
      return changed ? next : p;
    });
  }, [serverChecks.follow, serverChecks.tags]);
  const shown = { follow: pending.follow ?? serverChecks.follow, tags: pending.tags ?? serverChecks.tags };

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState('');

  const checkM = useMutation({
    mutationFn: ({ field, checked }) => checkContestDraw(contest.id, round.id, { [field === 'follow' ? 'check_follow' : 'check_tags']: checked ? true : null }),
    onMutate: ({ field, checked }) => setPending((p) => ({ ...p, [field]: checked })),
    onSuccess: (data) => onPutLive(data),
    onError: (err, { field }) => {
      setPending((p) => { const next = { ...p }; delete next[field]; return next; });
      toast.error(liveError(err, 'Coche non enregistrée. Réessayez.'));
      onChanged();
    },
  });

  const confirmM = useMutation({
    mutationFn: () => confirmContestDraw(contest.id, round.id),
    onSuccess: (data) => {
      onPutLive(data);
      setConfirmOpen(false);
      toast.success(`Gagnant confirmé : ${formatTicket(round.ticket)}`);
      onChanged();
    },
    onError: (err) => {
      setConfirmOpen(false);
      toast.error(liveError(err, 'Confirmation impossible. Réessayez.'));
      onChanged();
    },
  });

  const rejectM = useMutation({
    mutationFn: () => {
      const r = reason.trim().slice(0, REASON_MAX);
      return rejectContestDraw(contest.id, round.id, r ? { reason: r } : {});
    },
    onSuccess: (data) => {
      onPutLive(data);
      setRejectOpen(false);
      const next = data?.round;
      toast.success(next && next.id !== round.id && next.status === 'checking'
        ? `${formatTicket(round.ticket)} retiré : nouveau tirage en direct`
        : `${formatTicket(round.ticket)} retiré : plus aucune participation valable`);
      onChanged();
    },
    onError: (err) => {
      toast.error(liveError(err, 'Retrait impossible. Réessayez.'));
      onChanged();
    },
  });

  const busy = confirmM.isPending || rejectM.isPending;
  // Décocher envoie `null` (« pas encore vérifié »), jamais `false` : tous les téléphones liraient « non conforme »
  const toggle = (field) => (e) => checkM.mutate({ field, checked: e.target.checked });
  const minTags = Math.max(0, Number(contest.min_tags ?? 3) || 0);
  const needTags = minTags > 0; // 0 identification exigée : ni coche ni condition (contrat 7.8)
  const canConfirm = revealed && shown.follow && (!needTags || shown.tags) && !checkM.isPending && !busy;
  const handle = contest.instagram_handle || '';
  const name = entry?.name || round.name || formatTicket(round.ticket);

  if (!revealed) {
    const left = Math.max(1, Math.ceil((revealMs - nowMs) / 1000));
    return (
      <div className="rounded-2xl border p-4" style={{ borderColor: `${C.neon}80`, background: `${C.neon}1f` }} aria-live="polite">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.14em]" style={{ color: '#ffb3e0' }}>Ticket tiré · tour {round.round}</p>
        <p className="mt-0.5 text-[30px] leading-[1.1] text-white" style={DISPLAY}>{formatTicket(round.ticket)}</p>
        <p className="mt-1 flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: C.lilac }}>
          <Shuffle className="h-4 w-4 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
          Le défilé tourne sur les téléphones : arrêt dans {left} s
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="rounded-2xl border p-4" style={{ borderColor: `${C.neon}80`, background: `${C.neon}1f` }}>
        <DrawnIdentity round={round} entry={entry} />
      </div>

      <ul className="flex flex-col gap-2 text-sm text-white" aria-label="Vérification en direct">
        <li className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <label className="flex min-h-10 cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={shown.follow}
              onChange={toggle('follow')}
              disabled={busy}
              className="h-5 w-5 shrink-0 cursor-pointer"
              style={{ accentColor: C.hot }}
            />
            Abonné à @{handle}
          </label>
          {entry?.instagram && <NeonLink href={entry.instagram_url || instagramProfileUrl(entry.instagram)}>Voir son profil</NeonLink>}
        </li>
        {needTags ? (
          <li className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <label className="flex min-h-10 cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={shown.tags}
                onChange={toggle('tags')}
                disabled={busy}
                className="h-5 w-5 shrink-0 cursor-pointer"
                style={{ accentColor: C.hot }}
              />
              ≥ {minTags} identifications sous le post
            </label>
            {contest.instagram_post_url && <NeonLink href={contest.instagram_post_url}>Voir le post Instagram</NeonLink>}
          </li>
        ) : contest.instagram_post_url ? (
          <li className="flex min-w-0 justify-end"><NeonLink href={contest.instagram_post_url}>Voir le post Instagram</NeonLink></li>
        ) : null}
      </ul>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          disabled={!canConfirm}
          title={canConfirm ? undefined : (needTags ? 'Cochez l’abonnement et les identifications d’abord' : 'Cochez l’abonnement d’abord')}
          className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-extrabold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
          style={{ background: C.hot }}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> Conforme
        </button>
        <button
          type="button"
          onClick={() => { setReason(''); setRejectOpen(true); }}
          disabled={busy}
          className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-white/25 px-3 text-sm font-bold text-white hover:bg-white/10 disabled:opacity-40"
        >
          <Undo2 className="h-4 w-4 shrink-0" aria-hidden="true" /> Retirer
        </button>
      </div>
      {!shown.follow || (needTags && !shown.tags) ? (
        <p className="-mt-1 text-[12px]" style={{ color: C.lilac }}>
          {needTags ? '« Conforme » s’active quand les deux cases sont cochées.' : '« Conforme » s’active quand l’abonnement est coché.'}
        </p>
      ) : null}

      <AlertDialog open={confirmOpen} onOpenChange={(open) => { if (!open && !confirmM.isPending) setConfirmOpen(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmer le gagnant ?</AlertDialogTitle>
            <AlertDialogDescription>
              {formatTicket(round.ticket)} · {name}. Le concours se termine : le gagnant s’affiche sur tous les
              téléphones ({round.name || 'prénom et initiale'}) et les participants reçoivent une notification.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={confirmM.isPending}>Pas encore</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); confirmM.mutate(); }} disabled={confirmM.isPending}>
              {confirmM.isPending ? 'Confirmation…' : 'Confirmer le gagnant'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={rejectOpen} onOpenChange={(open) => { if (!open && !rejectM.isPending) setRejectOpen(false); }}>
        <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto border-border bg-card">
          <DialogHeader className="text-left">
            <DialogTitle>Retirer {formatTicket(round.ticket)} ?</DialogTitle>
            <DialogDescription>
              {name} est retiré du tirage. Un nouveau ticket est tiré tout de suite, en direct sur tous les téléphones.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => { e.preventDefault(); if (!rejectM.isPending) rejectM.mutate(); }}
            className="flex min-w-0 flex-col gap-3"
          >
            <div className="flex flex-col gap-1.5">
              <label htmlFor="concours-motif-retrait" className="text-xs font-semibold text-foreground/85">Motif (facultatif, visible de l’équipe seulement)</label>
              <Textarea
                id="concours-motif-retrait"
                value={reason}
                maxLength={REASON_MAX}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                placeholder="Pas abonné, identifications manquantes…"
                className="rounded-xl bg-secondary/60 text-[15px]"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setRejectOpen(false)} disabled={rejectM.isPending} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-muted-foreground hover:text-foreground">
                Annuler
              </button>
              <button type="submit" disabled={rejectM.isPending} className="min-h-11 rounded-xl bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60">
                {rejectM.isPending ? 'Retrait…' : 'Retirer et relancer le tirage'}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * `round` : dernier tour (vue `live` ou `GET /contests/admin`), `pastRounds` : tours d'avant
 * (`[{ round, ticket, status }]`), `entries` : participations (nom complet, email, pseudo).
 */
export default function ContestLivePanel({ contest, round, pastRounds = [], entries = [], viewers = null, participants = 0, nowMs }) {
  const queryClient = useQueryClient();
  const [confirmDraw, setConfirmDraw] = useState(false);
  const drawMs = msOf(contest.draw_at);
  const phase = contestPhase(contest, nowMs);
  const entryOf = (ticket) => (Array.isArray(entries) ? entries.find((e) => Number(e.ticket) === Number(ticket)) || null : null);
  const nameOf = (ticket) => entryOf(ticket)?.name || null;

  const onChanged = () => queryClient.invalidateQueries({ queryKey: CONTEST_KEY });
  // Réponse du serveur = vue `live` à jour : une relecture partie avant l'envoi est annulée, sinon
  // elle remettrait l'ancien état (coche qui saute) jusqu'à la suivante
  const putLive = (data) => {
    if (!data || typeof data !== 'object' || !('round' in data)) return;
    const key = contestLiveKey(contest.id);
    // Après l'annulation (elle remet l'état d'avant la relecture), jamais avant
    queryClient.cancelQueries({ queryKey: key }).catch(() => {}).then(() => queryClient.setQueryData(key, data));
  };

  const drawM = useMutation({
    mutationFn: () => drawContest(contest.id),
    onSuccess: (data) => {
      putLive(data);
      setConfirmDraw(false);
      toast.success('Tirage lancé : le défilé part sur tous les téléphones');
      onChanged();
    },
    onError: (err) => {
      setConfirmDraw(false);
      toast.error(liveError(err, 'Tirage impossible. Réessayez.'));
      onChanged();
    },
  });

  const open = contest.status === 'open';
  const checking = open && round?.status === 'checking';
  const confirmed = round?.status === 'confirmed' ? round : null;
  // Tirage manuel = secours, seulement à partir de l'heure annoncée (contrat 7.2 : 409 `too_early` avant)
  const canDraw = open && !checking && drawMs != null && nowMs >= drawMs;
  const lastRejected = open && round?.status === 'rejected';
  const winnerEntry = confirmed ? entryOf(confirmed.ticket) : null;

  return (
    <section
      aria-labelledby="concours-direct"
      className="flex min-w-0 flex-col gap-3.5 rounded-2xl p-4 text-white sm:p-5"
      style={{ background: C.night, border: `1.5px solid ${C.neon}`, boxShadow: `0 0 22px ${C.neon}40` }}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 id="concours-direct" className="flex items-center gap-2 text-base font-extrabold">
          <Radio className="h-4 w-4 shrink-0" style={{ color: C.neon }} aria-hidden="true" />
          Tirage au sort
        </h2>
        <PhaseBadge phase={checking ? 'live' : confirmed ? 'done' : phase} viewers={viewers} />
      </div>

      {open && drawMs != null && (
        <div className="min-w-0">
          <p className="text-[15px] font-bold">
            Tirage à {parisClockOf(drawMs)} · notification à {notifyClockOf(drawMs)}
          </p>
          <p className="text-[13px]" style={{ color: C.lilac }}>
            {formatDrawDate(contest.draw_at)}
            {contest.notified_at ? ` · notification envoyée à ${parisClockOf(msOf(contest.notified_at))}` : ''}
          </p>
        </div>
      )}

      {confirmed ? (
        <div className="rounded-2xl border p-4" style={{ borderColor: `${C.gold}99`, background: `${C.gold}1a` }}>
          <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em]" style={{ color: C.gold }}>
            <Trophy className="h-3.5 w-3.5" aria-hidden="true" /> Gagnant confirmé
          </p>
          <p className="mt-0.5 break-words text-[28px] leading-[1.1] text-white sm:text-[30px]" style={DISPLAY}>
            {formatTicket(confirmed.ticket)} · {winnerEntry?.name || confirmed.name || 'Gagnant'}
          </p>
          <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
            {winnerEntry?.email && <NeonLink href={`mailto:${winnerEntry.email}`} icon={Mail} mail>{winnerEntry.email}</NeonLink>}
            {winnerEntry?.instagram && <NeonLink href={winnerEntry.instagram_url || instagramProfileUrl(winnerEntry.instagram)} icon={Instagram}>@{winnerEntry.instagram}</NeonLink>}
          </div>
          {confirmed.name && (
            <p className="mt-2 text-[12px]" style={{ color: C.lilac }}>Affiché sur tous les téléphones : « {confirmed.name} ».</p>
          )}
        </div>
      ) : checking ? (
        <CheckingRound
          key={round.id}
          contest={contest}
          round={round}
          entry={entryOf(round.ticket)}
          nowMs={nowMs}
          onPutLive={putLive}
          onChanged={onChanged}
        />
      ) : open ? (
        <div className="flex min-w-0 flex-col gap-3">
          {lastRejected ? (
            <p role="status" className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-[13px] text-amber-100">
              {formatTicket(round.ticket)} retiré : plus aucune participation valable à tirer.
            </p>
          ) : phase === 'live' ? (
            <p role="status" className="text-[13px]" style={{ color: C.lilac }}>
              {participants > 0
                ? 'L’heure est passée : le serveur tire le gagnant dans quelques secondes.'
                : 'Aucune participation valable : rien à tirer.'}
            </p>
          ) : drawMs != null ? (
            <p className="text-[13px]" style={{ color: C.lilac }}>
              Tirage dans <span className="font-bold tabular-nums text-white">{countdownLabel(drawMs - nowMs)}</span>
              {' · '}{participants} {plural(participants, 'participation valable', 'participations valables')}
            </p>
          ) : null}

          <button
            type="button"
            onClick={() => setConfirmDraw(true)}
            disabled={!canDraw || drawM.isPending}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
            style={{ background: C.hot }}
          >
            <Shuffle className="h-4 w-4 shrink-0" aria-hidden="true" /> Lancer le tirage maintenant
          </button>
          {drawMs != null && (
            <p className="-mt-1.5 text-[12px]" style={{ color: C.lilac }}>
              {canDraw
                ? 'Secours : seulement si le tirage automatique n’est pas parti.'
                : `À l’heure pile, le tirage part tout seul. Ce bouton ne sert qu’en secours, à partir du ${dayAndClock(drawMs)}.`}
            </p>
          )}
        </div>
      ) : null}

      {pastRounds.length > 0 && (
        <div className="min-w-0">
          <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em]" style={{ color: '#ffb3e0' }}>Tours précédents</p>
          <ul className="flex flex-col gap-1 text-[13px]" aria-label="Tours précédents">
            {pastRounds.map((r) => (
              <li key={`${r.round}-${r.ticket}`} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <span className="font-bold">Tour {r.round}</span>
                <span className="tabular-nums">{formatTicket(r.ticket)}</span>
                {nameOf(r.ticket) && <span className="min-w-0 truncate" style={{ color: C.lilac }}>{nameOf(r.ticket)}</span>}
                <span className="text-amber-300">· {r.status === 'confirmed' ? 'confirmé' : 'retiré'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t pt-3" style={{ borderColor: `${C.neon}33` }}>
        <Link
          to={CONTEST_LIVE_PATH}
          target={isNative ? undefined : '_blank'}
          rel={isNative ? undefined : 'noopener'}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-[13px] font-bold hover:bg-white/10"
          style={{ borderColor: `${C.neon}80`, color: C.pink }}
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" /> Ouvrir le direct
        </Link>
        <span className="inline-flex items-center gap-1.5 text-[12px]" style={{ color: C.lilac }}>
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          {participants} {plural(participants, 'participation valable', 'participations valables')}
        </span>
      </div>
      <p className="text-[12px] leading-relaxed" style={{ color: '#d8c6e6' }}>
        Le serveur tire au sort ; tous les téléphones voient le même défilé, à la même seconde. Chaque case cochée
        apparaît chez tout le monde. « Conforme » affiche le gagnant partout ; « Retirer » relance un tirage en direct.
      </p>

      <AlertDialog open={confirmDraw} onOpenChange={(o) => { if (!o && !drawM.isPending) setConfirmDraw(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Lancer le tirage maintenant ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le serveur tire un ticket parmi les {participants} {plural(participants, 'participation valable', 'participations valables')}.
              Le défilé part tout de suite sur tous les téléphones.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={drawM.isPending}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); drawM.mutate(); }} disabled={drawM.isPending}>
              {drawM.isPending ? 'Tirage…' : 'Lancer le tirage'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
