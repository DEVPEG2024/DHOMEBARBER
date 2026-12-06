import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useReducedMotion } from 'framer-motion';
import { ChevronsRight, Radio } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import {
  CONTEST_CURRENT_KEY, CONTEST_FEATURE_KEY, SPIN_MS, formatDrawClock, formatDrawDate, formatTicket,
  useContestFeature, useContestLive, useCurrentContest, useServerNow,
} from '@/lib/contest';
import LoadError, { queryFailed } from '@/components/shared/LoadError';
import LiveBand from '@/components/contest/live/LiveBand';
import LiveCard from '@/components/contest/live/LiveCard';
import {
  Banner, Checks, LiveHeader, LiveShell, NeonBlades, NeonButton, TicketBar,
} from '@/components/contest/live/LiveParts';
import {
  BARLOW, KAUSHAN, NEON, buildRestStrip, buildSpinStrip, countdownText, firstNameOf, initialsOfName,
  participantsText, poolOf, previousRejectedOf, spinWindowOf, stageOf,
} from '@/components/contest/live/liveUtils';
import {
  useServerReached, useStableBand, useStableOffset, useWakeLock,
} from '@/components/contest/live/useLiveClock';

/*
 * Tirage au sort en direct du jeu concours : « le défilé des profils » (contrat
 * docs/fonctions/concours-contrat.md, sections 1, 2, 4 `GET /contests/:id/live` et 6 ; planche validée
 * le 6 déc. 2026). Page plein écran `/concours/direct`, hors des mises en page.
 *
 * Le serveur choisit le gagnant avant l'animation ; l'écran ne fait que montrer, sur l'heure du
 * serveur (`server_now`, jamais l'horloge du téléphone seule) : toutes les apps s'arrêtent sur la
 * même carte à la même seconde (`reveal_at`).
 *
 * États : attente (compte à rebours, bande à l'arrêt, ma carte entourée) → « Le tirage va
 * commencer… » → défilé (60 cartes, ticket tiré à l'index 50, décélération jusqu'à `reveal_at`) →
 * STOP (carte en or, nom) et vérification en direct (coches) → gagnant confirmé ; un tour retiré
 * affiche « Participation non conforme : nouveau tirage » puis relance le défilé (nouvel id de tour).
 * Jamais de nom sur une carte (photo ou initiales + numéro) ; le nom n'arrive qu'à `reveal_at`, jamais
 * pour un tour retiré. Animations réduites : pas de défilé, bande atténuée sous une carte « ? », puis
 * la carte gagnante à `reveal_at`. Heure passée sans participation valable : « Aucune participation
 * valable pour l'instant ». Concours annulé en direct (`/live` 404 `not_found`) : « Ce tirage est
 * annulé ». Contre-expertises du 7 déc. 2026 : section 7 du contrat.
 */

/** Code d'erreur des routes du concours (`not_found`, `disabled`…). */
const codeOf = (err) => err?.data?.code || err?.code || null;
/** Arrivé ici depuis une autre page de l'app (et non par un lien direct ou une notification) ? */
const hasAppHistory = () => typeof window !== 'undefined' && (window.history.state?.idx ?? 0) > 0;

export default function ContestLive() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const reduced = !!useReducedMotion();
  const { user } = useAuth();
  const staff = user?.role === 'admin' || user?.role === 'barber';
  const feedPath = staff ? '/admin/feed' : '/feed';
  const feature = useContestFeature();
  // Page du direct : l'état vient de `/live` (1,5 s) ; `/current` relu toutes les 30 s seulement
  const current = useCurrentContest({ enabled: feature.enabled, slow: true });
  const contest = feature.enabled ? current.data?.contest || null : null;
  // Concours annulé pendant le direct : `/live` répond 404 `not_found` → écran « annulé », `/current` relu
  const [cancelledId, setCancelledId] = useState(null);
  const live = useContestLive(contest?.id, { enabled: feature.enabled && !!contest?.id && contest.id !== cancelledId });
  const liveCode = live.isError ? codeOf(live.error) : null;
  useEffect(() => {
    if (liveCode !== 'not_found' || !contest?.id) return;
    setCancelledId(contest.id);
    queryClient.invalidateQueries({ queryKey: CONTEST_CURRENT_KEY });
  }, [liveCode, contest?.id, queryClient]);

  // Croix : retour en arrière s'il y a un historique dans l'app, sinon le fil (celui de l'équipe pour elle)
  const close = useCallback(() => {
    if (hasAppHistory()) navigate(-1);
    else navigate(feedPath, { replace: true });
  }, [navigate, feedPath]);
  const goFeed = useCallback(() => navigate(feedPath, { replace: true }), [navigate, feedPath]);
  useWakeLock(!!live.data);

  if (!feature.ready || (feature.enabled && current.isPending && !queryFailed(current))) {
    return <LoadingScreen onClose={close} />;
  }
  // Panne en lisant le drapeau : « Pas de connexion », jamais « pas de tirage »
  if (feature.failed) {
    return (
      <ErrorScreen
        onClose={close}
        error={queryClient.getQueryState(CONTEST_FEATURE_KEY)?.error || null}
        onRetry={() => queryClient.refetchQueries({ queryKey: CONTEST_FEATURE_KEY })}
      />
    );
  }
  const closedTitle = 'Pas de tirage en direct';
  const closedText = 'Le jeu concours n’est pas ouvert pour le moment. Retrouve les nouveautés du salon dans News Gang.';
  if (!feature.enabled || codeOf(current.error) === 'disabled' || liveCode === 'disabled') {
    return <NoticeScreen onClose={close} onFeed={goFeed} title={closedTitle} text={closedText} />;
  }
  if (queryFailed(current)) return <ErrorScreen onClose={close} error={current.error} onRetry={current.refetch} />;
  if (cancelledId && (!contest || contest.id === cancelledId)) {
    return (
      <NoticeScreen
        onClose={close}
        onFeed={goFeed}
        poster={contest?.poster_url || null}
        title="Ce tirage est annulé"
        text="Le salon a annulé ce jeu concours. Les prochains seront annoncés dans News Gang."
      />
    );
  }
  if (!contest) {
    return (
      <NoticeScreen
        onClose={close}
        onFeed={goFeed}
        title="Aucun tirage en direct"
        text="Il n’y a pas de jeu concours en ce moment. Les prochains seront annoncés dans News Gang."
      />
    );
  }
  if (queryFailed(live)) return <ErrorScreen onClose={close} error={live.error} onRetry={live.refetch} />;
  if (!live.data) return <LoadingScreen onClose={close} poster={contest.poster_url} />;

  return (
    <LiveScreen
      live={live.data}
      receivedAt={live.dataUpdatedAt}
      unstable={live.isError}
      contest={contest}
      user={user}
      staff={staff}
      reduced={reduced}
      onClose={close}
      onFeed={goFeed}
      refetch={live.refetch}
    />
  );
}

// ─── Écran du direct ────────────────────────────────────────────────

function LiveScreen({ live, receivedAt, unstable, contest, user, staff, reduced, onClose, onFeed, refetch }) {
  const offset = useStableOffset(live.server_now, receivedAt);
  const now = useServerNow(offset, 1000);
  const round = live.round || null;
  const spinWindow = useMemo(() => (round ? spinWindowOf(round, SPIN_MS) : null), [round]);
  const revealed = useServerReached(spinWindow ? spinWindow.reveal : NaN, offset);
  const stage = stageOf(live, now, revealed);
  const poster = live.contest?.poster_url || contest.poster_url || null;
  const title = live.contest?.title || contest.title || '';
  const drawAt = live.contest?.draw_at || contest.draw_at;

  // Moi : ticket (si je participe), initiales et photo de mon compte pour ma carte
  const myTicket = live.me?.entered && Number(live.me.ticket) > 0 ? Math.trunc(Number(live.me.ticket)) : null;
  const myInitials = initialsOfName(user?.full_name);
  const myPhoto = user?.photo_url || null;
  const isMine = !!round && myTicket != null && Number(round.ticket) === myTicket;
  const iWon = stage === 'winner' && (live.me?.winner === true || isMine);

  // Bande : celle de la première lecture (les cartes à l'arrêt ne changent pas sous les yeux)
  const band = useStableBand(contest.id, live.band);
  // Tickets des tours retirés : plus jamais dans la bande
  const rejectedKey = [...(Array.isArray(live.rounds) ? live.rounds : []), live.round]
    .filter((r) => r?.status === 'rejected')
    .map((r) => Math.trunc(Number(r.ticket)))
    .join(',');
  const pool = useMemo(() => {
    const out = new Set(rejectedKey ? rejectedKey.split(',').map(Number) : []);
    return poolOf(band, myTicket ? { ticket: myTicket, initials: myInitials, photo_url: myPhoto } : null)
      .filter((c) => !out.has(c.ticket));
  }, [band, myTicket, myInitials, myPhoto, rejectedKey]);
  const rest = useMemo(() => buildRestStrip(pool, myTicket, contest.id), [pool, myTicket, contest.id]);
  const roundId = round?.id || '';
  const roundTicket = round?.ticket;
  const roundInitials = round?.initials || null;
  const roundPhoto = round?.photo_url || null;
  const spinStrip = useMemo(
    () => (roundId
      ? buildSpinStrip(rest, pool, { ticket: roundTicket, initials: roundInitials, photo_url: roundPhoto }, roundId, myTicket)
      : null),
    [rest, pool, roundId, roundTicket, roundInitials, roundPhoto, myTicket],
  );

  // À l'arrêt, le nom arrive avec la lecture suivante : on la demande tout de suite (puis toutes les
  // 0,5 s, 8 fois au plus), sans attendre les 1,5 s de la relecture régulière
  const nameTries = useRef({ id: '', n: 0 });
  const needName = revealed && !!round && !round.name && round.status === 'checking';
  useEffect(() => {
    if (!needName) return undefined;
    if (nameTries.current.id !== roundId) nameTries.current = { id: roundId, n: 0 };
    if (nameTries.current.n >= 8) return undefined;
    const t = setTimeout(() => {
      nameTries.current.n += 1;
      refetch();
    }, nameTries.current.n === 0 ? 120 : 500);
    return () => clearTimeout(t);
  }, [needName, roundId, live.server_now, refetch]);

  const viewers = Number.isFinite(Number(live.viewers)) ? Math.max(0, Math.trunc(Number(live.viewers))) : null;
  // Identifications exigées (lues dans `/current`) : 0 = pas de coche ; absent = 3 (défaut du serveur)
  const minTags = contest.min_tags == null || !Number.isFinite(Number(contest.min_tags)) ? 3 : Math.max(0, Math.trunc(Number(contest.min_tags)));
  const previousRejected = previousRejectedOf(live);
  const phaseSoon = Number.isFinite(Date.parse(drawAt || '')) && Date.parse(drawAt) - now <= 5 * 60 * 1000;
  const pill = stage === 'winner' ? 'winner' : stage === 'waiting' && !phaseSoon ? 'soon' : 'live';
  const unstableBanner = unstable ? (
    <Banner title="Connexion instable" text="On réessaie… le direct reprend tout seul." reduced={reduced} />
  ) : null;

  const header = (
    <LiveHeader onClose={onClose} pill={pill} viewers={stage === 'winner' ? null : viewers} />
  );

  if (stage === 'cancelled' || stage === 'closed') {
    return (
      <NoticeScreen
        onClose={onClose}
        onFeed={onFeed}
        poster={poster}
        title={stage === 'cancelled' ? 'Ce tirage est annulé' : 'Le tirage est terminé'}
        text={stage === 'cancelled' ? 'Le salon a annulé ce jeu concours.' : 'Merci d’avoir suivi le direct !'}
      />
    );
  }

  // ── Gagnant confirmé, vu par le gagnant ──
  if (stage === 'winner' && iWon) {
    const first = firstNameOf(round?.name);
    return (
      <LiveShell poster={poster} header={header} veil={0.55} decor={<NeonBlades reduced={reduced} />}>
        <h1
          className={`mt-4 px-4 uppercase ${reduced ? '' : 'cl-stop'}`}
          style={{ ...BARLOW, fontSize: 'clamp(46px, 16vw, 64px)', lineHeight: 0.92, textShadow: '0 0 18px rgba(255,79,189,0.95), 0 0 40px rgba(255,79,189,0.5)' }}
        >
          {first ? <>C’est toi, <br />{first} !</> : 'C’est toi !'}
        </h1>
        {poster ? (
          <img
            src={poster}
            alt={title ? `Le lot : ${title}` : 'Le lot du jeu concours'}
            className="h-[210px] w-[210px] rounded-[18px] object-cover"
            style={{ border: `2px solid ${NEON.or}`, boxShadow: '0 0 30px rgba(255,211,107,0.55)' }}
          />
        ) : (
          <div className="py-6">
            <LiveCard card={{ ticket: round?.ticket, initials: round?.initials, photo_url: round?.photo_url }} win />
          </div>
        )}
        <div className="px-4">
          <p className="text-[26px] leading-tight" style={{ ...KAUSHAN, color: NEON.rose, textShadow: '0 0 12px rgba(255,79,189,0.8)' }}>
            Le lot est à toi !
          </p>
          {contest.prize && <p className="mt-1 text-sm font-semibold" style={{ color: NEON.texte }}>{contest.prize}</p>}
          <p className="mt-1.5 text-[13px]" style={{ color: NEON.texte2 }}>Ticket {formatTicket(round?.ticket)} · validé par le salon</p>
        </div>
        <p className="px-4 text-[13px]" style={{ color: NEON.texte2 }}>Passe au salon dans les 30 jours pour récupérer ton lot.</p>
        <NeonButton onClick={onFeed}>Retour au fil</NeonButton>
      </LiveShell>
    );
  }

  // ── Gagnant confirmé, vu par les autres ──
  if (stage === 'winner') {
    return (
      <LiveShell poster={poster} header={header}>
        <h1 className="mt-3 px-4" style={{ ...KAUSHAN, fontSize: 30, lineHeight: 1.15, textShadow: '0 0 14px rgba(255,79,189,0.9)' }}>
          Le gagnant est{' '}
          <span
            className="mt-1 block"
            style={{ ...BARLOW, fontSize: 'clamp(40px, 13vw, 54px)', lineHeight: 1, color: NEON.or, textShadow: '0 0 16px rgba(255,211,107,0.9)' }}
          >
            {round?.name || formatTicket(round?.ticket)}
          </span>
        </h1>
        <LiveBand
          key="band"
          cards={spinStrip || rest}
          mode="stop"
          reduced={reduced}
          myTicket={myTicket}
          label={`Carte gagnante : ${formatTicket(round?.ticket)}`}
        />
        <p className="px-4 text-[13px]" style={{ color: NEON.texte2 }}>
          Ticket {formatTicket(round?.ticket)} · validé par le salon
        </p>
        {myTicket != null && (
          <TicketBar tone="outline" text="Merci d’avoir participé !" ticket={myTicket} />
        )}
        <NeonButton onClick={onFeed}>Retour au fil</NeonButton>
      </LiveShell>
    );
  }

  // ── Arrêt sur le gagnant et vérification ──
  if (stage === 'check') {
    return (
      <LiveShell poster={poster} header={header} veil={0.58}>
        {unstableBanner}
        {previousRejected && (
          <Banner
            title="Nouveau tirage"
            text={`Le ${formatTicket(previousRejected.ticket)} a été retiré : participation non conforme.`}
            reduced={reduced}
          />
        )}
        <h1
          className={`mt-2 ${reduced ? '' : 'cl-stop'}`}
          style={{ ...BARLOW, fontSize: 'clamp(56px, 18vw, 72px)', lineHeight: 1, color: NEON.or, textShadow: '0 0 18px rgba(255,211,107,0.9), 0 0 40px rgba(255,79,189,0.5)' }}
        >
          STOP !
        </h1>
        <LiveBand
          key="band"
          cards={spinStrip || rest}
          mode="stop"
          reduced={reduced}
          myTicket={myTicket}
          label={`La bande s’est arrêtée sur la carte ${formatTicket(round?.ticket)}`}
        />
        <p aria-live="polite" className="min-h-[34px] px-4 text-[26px] font-extrabold leading-tight">
          {round?.name || <span className="opacity-60">…</span>}
        </p>
        {isMine && <TicketBar text="C’est ta carte !" ticket={myTicket} />}
        <Checks checks={round?.checks} handle={contest.instagram_handle} minTags={minTags} reduced={reduced} />
        <p className="px-4 text-[13px] leading-normal" style={{ color: NEON.texte2 }}>
          S’il manque une condition, un nouveau ticket est tiré, en direct.
        </p>
      </LiveShell>
    );
  }

  // ── Défilé ──
  if (stage === 'spin') {
    return (
      <LiveShell poster={poster} header={header} veil={0.62}>
        {unstableBanner}
        {previousRejected && (
          <Banner
            title="Participation non conforme : nouveau tirage"
            text={`Le ${formatTicket(previousRejected.ticket)} est retiré. Une nouvelle carte est tirée, en direct.`}
            reduced={reduced}
          />
        )}
        <div className={previousRejected ? 'mt-1' : 'mt-8'}>
          <h1 style={{ ...KAUSHAN, fontSize: 'clamp(36px, 12vw, 44px)', lineHeight: 1.1, textShadow: '0 0 14px rgba(255,79,189,0.9)' }}>
            {reduced ? 'Tirage en cours…' : 'Ça défile…'}
          </h1>
          <p className="mt-1.5 px-4 text-[15px] font-semibold" style={{ color: NEON.texte }}>
            {reduced ? 'La carte gagnante s’affiche dans un instant' : 'Guette ton numéro, ça va ralentir'}
          </p>
        </div>
        <LiveBand
          key="band"
          cards={spinStrip || rest}
          mode="spin"
          spinKey={roundId}
          drawnAt={spinWindow?.drawn || 0}
          revealAt={spinWindow?.reveal || 0}
          offsetMs={offset}
          reduced={reduced}
          myTicket={myTicket}
          label={reduced ? 'Tirage en cours : la carte gagnante s’affiche dans un instant' : 'La bande des participants défile sous le repère néon'}
        />
        <p className="flex items-center gap-2 whitespace-nowrap px-4 text-[clamp(17px,5.6vw,22px)] uppercase" style={{ ...BARLOW, color: NEON.roseClair }}>
          <ChevronsRight className="h-[22px] w-[22px] shrink-0" strokeWidth={2.4} aria-hidden="true" />
          Une seule s’arrête au centre
        </p>
        {myTicket != null && <TicketBar tone="outline" text="Croise les doigts" ticket={myTicket} className="mt-4" />}
      </LiveShell>
    );
  }

  // ── Attente, « va commencer », tour retiré sans nouveau tour, aucune participation valable ──
  const waiting = stage === 'waiting';
  const lastRejected = live.round?.status === 'rejected';
  const left = Math.max(0, Date.parse(drawAt || '') - now);
  const cd = countdownText(left);
  const lessThanADay = left < 24 * 3600 * 1000;
  const restLabel = myTicket != null
    ? `Bande des participants à l’arrêt, sous le repère néon ; ta carte ${formatTicket(myTicket)} est entourée`
    : 'Bande des participants à l’arrêt, sous le repère néon';
  const canEnter = waiting && !staff && myTicket == null && contest.status === 'open';

  return (
    <LiveShell poster={poster} header={header}>
      {unstableBanner}
      {lastRejected && (
        <Banner
          title={stage === 'empty' ? 'Participation non conforme' : 'Participation non conforme : nouveau tirage'}
          text={stage === 'empty' ? null : 'Le salon relance le tirage dans un instant.'}
          reduced={reduced}
        />
      )}
      <div className="px-4">
        <h1 style={{ ...KAUSHAN, fontSize: 36, lineHeight: 1.1, textShadow: '0 0 14px rgba(255,79,189,0.9)' }} className="mt-1.5">
          Tirage en direct
        </h1>
        {title && (
          <p className="mt-1 text-[26px] uppercase" style={{ ...BARLOW, color: NEON.rose, textShadow: '0 0 12px rgba(255,79,189,0.8)' }}>
            {title}
          </p>
        )}
      </div>

      {waiting ? (
        <div>
          <p
            role="timer"
            aria-label={`Tirage dans ${cd.long}`}
            className="whitespace-nowrap tabular-nums"
            style={{ ...BARLOW, fontSize: cd.short.length > 5 ? 'clamp(56px, 19vw, 84px)' : 'clamp(72px, 24vw, 92px)', lineHeight: 0.9, textShadow: '0 0 18px rgba(255,79,189,0.95)' }}
          >
            {cd.short}
          </p>
          <p className="mt-1.5 text-sm font-semibold" style={{ color: NEON.texte }}>
            {lessThanADay ? `avant le tirage de ${formatDrawClock(drawAt)}` : `avant le tirage du ${formatDrawDate(drawAt)}`}
          </p>
        </div>
      ) : stage === 'empty' ? (
        <div role="status" className="flex flex-col items-center gap-1.5 px-4 py-3">
          <p className="text-[28px] leading-tight" style={{ ...KAUSHAN, textShadow: '0 0 14px rgba(255,79,189,0.9)' }}>
            Aucune participation valable pour l’instant
          </p>
          <p className="text-sm font-semibold" style={{ color: NEON.texte }}>Le salon te tient au courant dans News Gang.</p>
        </div>
      ) : (
        <div role="status" className="flex flex-col items-center gap-1.5 px-4 py-3">
          <Radio className={`h-7 w-7 ${reduced ? '' : 'cl-soon'}`} style={{ color: NEON.rose }} aria-hidden="true" />
          <p className={`text-[30px] leading-tight ${reduced ? '' : 'cl-soon'}`} style={{ ...KAUSHAN, textShadow: '0 0 14px rgba(255,79,189,0.9)' }}>
            {stage === 'rejected' ? 'Nouveau tirage…' : 'Le tirage va commencer…'}
          </p>
          <p className="text-sm font-semibold" style={{ color: NEON.texte }}>Reste là : le défilé part d’un instant à l’autre.</p>
        </div>
      )}

      <LiveBand key="band" cards={rest} mode="rest" reduced={reduced} myTicket={myTicket} label={restLabel} />

      {myTicket != null ? (
        <TicketBar text="Ta carte est dans le défilé" ticket={myTicket} />
      ) : staff ? (
        <TicketBar tone="outline" text="L’équipe du salon ne participe pas : profite du direct !" ticket={null} />
      ) : (
        <TicketBar tone="outline" text="Tu n’as pas de carte dans ce tirage" ticket={null} />
      )}
      {canEnter && Date.parse(drawAt) - now > 60 * 1000 && (
        <NeonButton tone="outline" onClick={onFeed}>Participer dans News Gang</NeonButton>
      )}
      <p className="px-4 text-[13px]" style={{ color: NEON.texte2 }}>
        {participantsText(live.participants)}
        {waiting && lessThanADay ? ` · le défilé démarre à ${formatDrawClock(drawAt)}` : ''}
      </p>
    </LiveShell>
  );
}

// ─── Écrans sans direct ─────────────────────────────────────────────

function LoadingScreen({ onClose, poster = null }) {
  return (
    <LiveShell poster={poster} header={<LiveHeader onClose={onClose} pill={null} />}>
      <div role="status" className="mt-24 flex flex-col items-center gap-3">
        <span
          aria-hidden="true"
          className="h-9 w-9 rounded-full border-[3px] motion-safe:animate-spin"
          style={{ borderColor: 'rgba(255,79,189,0.25)', borderTopColor: NEON.rose }}
        />
        <p className="text-sm font-semibold" style={{ color: NEON.texte }}>Connexion au direct…</p>
      </div>
    </LiveShell>
  );
}

function ErrorScreen({ onClose, error = null, onRetry }) {
  return (
    <LiveShell header={<LiveHeader onClose={onClose} pill={null} />}>
      <div className="mt-16 w-[calc(100%-32px)] text-foreground">
        <LoadError what="le tirage en direct" error={error} onRetry={onRetry} />
      </div>
    </LiveShell>
  );
}

function NoticeScreen({ onClose, onFeed, title, text, poster = null }) {
  return (
    <LiveShell poster={poster} header={<LiveHeader onClose={onClose} pill={null} />}>
      <div className="mt-16 flex flex-col items-center gap-2 px-6">
        <h1 style={{ ...KAUSHAN, fontSize: 34, lineHeight: 1.15, textShadow: '0 0 14px rgba(255,79,189,0.9)' }}>{title}</h1>
        <p className="text-sm leading-relaxed" style={{ color: NEON.texte }}>{text}</p>
      </div>
      <NeonButton onClick={onFeed || onClose}>Retour au fil</NeonButton>
    </LiveShell>
  );
}
