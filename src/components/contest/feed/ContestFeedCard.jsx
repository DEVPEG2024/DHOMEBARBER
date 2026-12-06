/**
 * Jeu concours : fiche épinglée en tête de News Gang (contrat docs/fonctions/concours-contrat.md,
 * section 6 « Fiche épinglée » ; planche Main / Participer / Inscrit / Resultat validée le 6 déc. 2026).
 *
 * États, sur l'heure du serveur (`useServerNow`, jamais l'horloge du téléphone seule) :
 *  - `open`, pas encore participant : affiche, compte à rebours, lot, 4 conditions, « LIKE POUR
 *    PARTICIPER » → fenêtre « Presque fini ! » (pseudo Instagram, règlement) ;
 *  - `open`, participant (réaction présente) : ticket « N° 0215 », « Modifier mon pseudo », « Inviter
 *    des potes », « Me retirer du jeu » ; sans pseudo (réaction d'une app ancienne ou du fil) :
 *    bandeau « Ajoute ton @Instagram : sans lui, le salon ne pourra pas vérifier… » ;
 *  - équipe du salon : fiche visible, « L'équipe du salon ne participe pas » ;
 *  - `soon` / `live` : « EN DIRECT », « Regarder le tirage » → /concours/direct ;
 *  - `done` : le gagnant (« Mehdi B. · N° 0215 »), « C'est toi ! » pour lui.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence } from 'framer-motion';
import { CalendarDays, Heart, Instagram, Pencil, Pin, Radio, Share2, Trophy, UsersRound } from 'lucide-react';
import { toast } from 'sonner';
import {
  CONTEST_CURRENT_KEY, CONTEST_LIVE_PATH, CONTEST_RULES_PATH,
  contestErrorMessage, contestPhase, enterContest, formatDrawDate, formatTicket, useServerNow,
} from '@/lib/contest';
import { hapticFeedback } from '@/lib/capacitor';
import ContestPoster from './ContestPoster';
import ContestConditions from './ContestConditions';
import ContestTicket from './ContestTicket';
import ContestEnterSheet from './ContestEnterSheet';
import ContestLeaveSheet from './ContestLeaveSheet';
import NeonHeartsRain from './NeonHeartsRain';
import {
  JC, KAUSHAN, BARLOW, clearDraft, countdownLabel, drawDayShort, firstNameOf, leaveContest, readDraft, shareContest, writeDraft,
} from './contestFeedUtils';
import './contestFeed.css';

const CTA = 'h-[58px] rounded-2xl text-white text-[24px] uppercase tracking-[0.04em] flex items-center justify-center gap-2.5 w-full';
const CTA_STYLE = { ...BARLOW, background: JC.roseVif, boxShadow: '0 0 0 1px rgba(255,255,255,0.15) inset, 0 0 24px rgba(255,42,161,0.65)' };
const SECONDARY = 'h-[52px] rounded-[14px] text-white flex items-center justify-center gap-2 min-w-0 px-2';

/** Carte néon (bordure rose, or pour le gagnant). */
function NeonArticle({ labelledBy, gold = false, children, testId }) {
  return (
    <article
      aria-labelledby={labelledBy}
      data-testid={testId}
      className="rounded-[22px] overflow-hidden"
      style={{
        background: JC.nuit2,
        color: '#f5f5f5',
        border: `1.5px solid ${gold ? JC.or : JC.rose}`,
        boxShadow: gold
          ? '0 0 28px rgba(255,211,107,0.4)'
          : '0 0 0 1px rgba(255,79,189,0.25), 0 0 26px rgba(255,79,189,0.4)',
      }}
    >
      {children}
    </article>
  );
}

function PosterBadge({ children, filled = false }) {
  return (
    <span
      className="absolute top-2.5 left-2.5 h-[30px] px-3 rounded-full text-[11px] font-extrabold tracking-[0.08em] uppercase flex items-center gap-1.5"
      style={filled
        ? { background: JC.roseFonce, color: '#fff', boxShadow: '0 0 16px rgba(255,42,161,0.7)' }
        : { background: 'rgba(11,4,20,0.82)', border: '1px solid rgba(255,79,189,0.7)', color: JC.rosePale }}
    >
      {children}
    </span>
  );
}

function LiveDot() {
  return <span aria-hidden="true" className="jc-live-dot w-2 h-2 rounded-full bg-white" style={{ boxShadow: '0 0 8px #fff' }} />;
}

/** « Tente de remporter » + titre en néon + lot. */
function PrizeHeading({ contest, headingId }) {
  return (
    <div className="min-w-0">
      <p className="m-0 text-[13px] font-extrabold tracking-[0.06em] uppercase text-white">Tente de remporter</p>
      <h2
        id={headingId}
        className="mt-0.5 mb-0 text-[clamp(30px,10vw,40px)] leading-none uppercase break-words"
        style={{ ...BARLOW, color: JC.rose, textShadow: '0 0 14px rgba(255,79,189,0.75)' }}
      >
        {contest.title}
      </h2>
      {contest.prize && (
        <p className="mt-1 mb-0 text-[11px] font-bold tracking-[0.12em] uppercase" style={{ color: JC.texte2 }}>{contest.prize}</p>
      )}
    </div>
  );
}

/** Bloc du compte à rebours (ou de l'état du direct). */
function CountdownBox({ label, value, live = false }) {
  return (
    <div
      className="flex items-center gap-3 px-3 py-2.5 rounded-[14px]"
      style={{ border: `1.5px solid ${JC.rose}`, background: 'rgba(255,79,189,0.08)', boxShadow: '0 0 16px rgba(255,79,189,0.3)' }}
    >
      {live
        ? <Radio className="w-[26px] h-[26px] shrink-0" style={{ color: JC.rose2 }} aria-hidden="true" />
        : <CalendarDays className="w-[26px] h-[26px] shrink-0" style={{ color: JC.rose2 }} aria-hidden="true" />}
      <div className="flex-1 min-w-0">
        <p className="m-0 text-[11px] font-extrabold tracking-[0.12em] uppercase" style={{ color: JC.roseClair }}>{label}</p>
        <p
          className="mt-0.5 mb-0 text-[clamp(18px,6.2vw,26px)] leading-none text-white whitespace-nowrap"
          style={{ ...BARLOW, textShadow: '0 0 10px rgba(255,79,189,0.85)' }}
        >
          {value}
        </p>
      </div>
    </div>
  );
}

/** « 214 participants · tirage parmi les participations conformes » + « Règlement ». */
function Footer({ contest }) {
  const n = Number(contest.participants) || 0;
  return (
    <div className="flex items-start justify-between gap-2.5 text-[12px] leading-[1.45]" style={{ color: JC.gris }}>
      <span>
        <strong className="text-white">{n}</strong> participant{n > 1 ? 's' : ''} · 
        tirage parmi les participations conformes
      </span>
      <Link
        to={CONTEST_RULES_PATH}
        className="font-bold underline underline-offset-2 shrink-0"
        style={{ color: JC.rose2 }}
      >
        Règlement
      </Link>
    </div>
  );
}

function StaffNote() {
  return (
    <p
      role="note"
      className="m-0 h-[58px] rounded-2xl flex items-center justify-center gap-2 text-center text-[14px] font-extrabold px-3"
      style={{ border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.05)', color: JC.texte2 }}
    >
      <UsersRound className="w-5 h-5 shrink-0" aria-hidden="true" />
      L'équipe du salon ne participe pas
    </p>
  );
}

/**
 * Participant sans pseudo (réaction posée par une app ancienne ou le fil) : sa participation compte
 * (la réaction suffit, contrat 7.9), mais sans pseudo le salon ne pourra pas la vérifier s'il est tiré.
 */
function MissingInstagram({ onAdd }) {
  return (
    <div
      role="status"
      className="flex flex-col gap-2.5 p-3 rounded-[14px]"
      style={{ border: `1.5px solid ${JC.or}`, background: 'rgba(255,211,107,0.08)' }}
    >
      <p className="m-0 flex items-start gap-2 text-[14px] font-bold leading-[1.35]" style={{ color: '#fff3d0' }}>
        <Instagram className="w-5 h-5 shrink-0 mt-px" style={{ color: JC.or }} aria-hidden="true" />
        <span>Ajoute ton @Instagram : sans lui, le salon ne pourra pas vérifier ta participation si tu es tiré.</span>
      </p>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="h-11 rounded-xl text-[14px] font-extrabold flex items-center justify-center gap-2"
          style={{ background: JC.or, color: '#2a1a00' }}
        >
          <Pencil className="w-4 h-4" aria-hidden="true" />
          Ajouter mon @Instagram
        </button>
      )}
    </div>
  );
}

// ─── États de la fiche ─────────────────────────────────────────────

/** Pas (ou plus) participant, ou équipe du salon : les conditions et « LIKE POUR PARTICIPER ». */
function OpenCard({ contest, now, staff, onEnter }) {
  const headingId = useId();
  const drawAt = Date.parse(contest.draw_at);
  return (
    <NeonArticle labelledBy={headingId} testId="fiche-concours">
      <div className="relative">
        <ContestPoster contest={contest} />
        <PosterBadge>
          <Pin className="w-3 h-3" strokeWidth={2.4} aria-hidden="true" />
          Épinglé · jeu concours
        </PosterBadge>
      </div>
      <div className="px-3.5 py-4 flex flex-col gap-3.5">
        <CountdownBox label={`En direct · ${formatDrawDate(contest.draw_at)}`} value={countdownLabel(drawAt - now)} />
        <PrizeHeading contest={contest} headingId={headingId} />
        <div>
          <p className="m-0 mb-2 text-[24px] leading-[1.1]" style={{ ...KAUSHAN, color: JC.rose, textShadow: '0 0 10px rgba(255,79,189,0.6)' }}>
            Pour participer :
          </p>
          <ContestConditions contest={contest} liked={false} />
        </div>
        {staff ? <StaffNote /> : (
          <button type="button" onClick={onEnter} className={CTA} style={CTA_STYLE}>
            <Heart className="w-6 h-6" strokeWidth={2.4} aria-hidden="true" />
            Like pour participer
          </button>
        )}
        <Footer contest={contest} />
      </div>
    </NeonArticle>
  );
}

/** Participant (réaction présente) : ticket, conditions, pseudo, inviter, se retirer. */
function TicketCard({ contest, now, onEdit, onShare, onLeave }) {
  const headingId = useId();
  const me = contest.me || {};
  const drawAt = Date.parse(contest.draw_at);
  return (
    <NeonArticle labelledBy={headingId} testId="fiche-concours">
      <div className="relative">
        <ContestPoster contest={contest} />
        <PosterBadge filled>
          <Heart className="w-3 h-3" fill="currentColor" aria-hidden="true" />
          Tu participes
        </PosterBadge>
      </div>
      <div className="px-3.5 py-4 flex flex-col gap-3.5">
        <ContestTicket ticket={me.ticket} instagram={me.instagram} drawAt={contest.draw_at} headingId={headingId} />
        <p
          className="m-0 text-[22px] text-center text-white"
          style={{ ...BARLOW, textShadow: '0 0 10px rgba(255,79,189,0.8)' }}
        >
          ENCORE {countdownLabel(drawAt - now)}
        </p>
        {!me.instagram && <MissingInstagram onAdd={onEdit} />}
        {me.excluded && (
          <p
            role="status"
            className="m-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold leading-[1.45]"
            style={{ background: 'rgba(248,113,113,0.12)', border: '1px solid rgba(248,113,113,0.5)', color: '#fecaca' }}
          >
            Ta participation a été écartée par le salon. Appelle le salon si c'est une erreur.
          </p>
        )}
        <div>
          <p className="m-0 mb-2 text-[22px] leading-[1.1]" style={{ ...KAUSHAN, color: JC.rose, textShadow: '0 0 10px rgba(255,79,189,0.6)' }}>
            Ta participation
          </p>
          <ContestConditions contest={contest} liked variant="status" />
        </div>
        <div className={`grid gap-2 ${me.instagram ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {me.instagram && (
            <button
              type="button"
              onClick={onEdit}
              className={`${SECONDARY} text-[13px] font-extrabold`}
              style={{ border: `1.5px solid ${JC.rose}`, background: 'rgba(255,79,189,0.14)' }}
            >
              <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="text-center leading-[1.15]">Modifier mon pseudo</span>
            </button>
          )}
          <button
            type="button"
            onClick={onShare}
            className={`${SECONDARY} text-[13px] font-extrabold`}
            style={{ border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.05)' }}
          >
            <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="text-center leading-[1.15]">Inviter des potes</span>
          </button>
        </div>
        <Footer contest={contest} />
        <button
          type="button"
          onClick={onLeave}
          className="self-center min-h-[44px] px-3 text-[12px] font-bold underline underline-offset-2"
          style={{ color: JC.gris }}
        >
          Me retirer du jeu
        </button>
      </div>
    </NeonArticle>
  );
}

function LiveCard({ contest, now, phase, staff, participating, onEnter }) {
  const headingId = useId();
  const me = contest.me || {};
  const drawAt = Date.parse(contest.draw_at);
  const soon = phase === 'soon';
  return (
    <NeonArticle labelledBy={headingId} testId="fiche-concours">
      <div className="relative">
        <ContestPoster contest={contest} />
        <PosterBadge filled>
          <LiveDot />
          En direct
        </PosterBadge>
      </div>
      <div className="px-3.5 py-4 flex flex-col gap-3.5">
        <CountdownBox
          live
          label={`Tirage · ${formatDrawDate(contest.draw_at)}`}
          value={soon && drawAt > now ? `DANS ${countdownLabel(drawAt - now)}` : "C'EST MAINTENANT"}
        />
        <PrizeHeading contest={contest} headingId={headingId} />
        {participating && (
          <p className="m-0 text-[14px] font-semibold leading-[1.45]" style={{ color: JC.texte }}>
            Ton ticket <strong className="text-white">{formatTicket(me.ticket)}</strong> est dans le défilé.
          </p>
        )}
        {staff && <StaffNote />}
        {participating && !me.instagram && <MissingInstagram onAdd={soon ? onEnter : null} />}
        <Link to={CONTEST_LIVE_PATH} className={CTA} style={CTA_STYLE}>
          <Radio className="w-6 h-6" strokeWidth={2.4} aria-hidden="true" />
          Regarder le tirage
        </Link>
        {soon && !staff && !participating && (
          <button
            type="button"
            onClick={onEnter}
            className={`${SECONDARY} text-[14px] font-extrabold`}
            style={{ border: `1.5px solid ${JC.rose}`, background: 'rgba(255,79,189,0.14)' }}
          >
            <Heart className="w-4 h-4 shrink-0" aria-hidden="true" />
            Participer avant le tirage
          </button>
        )}
        <Footer contest={contest} />
      </div>
    </NeonArticle>
  );
}

/** Après le tirage : « Revoir le tirage » et « Règlement ». */
function DoneLinks() {
  return (
    <div className="flex items-center justify-between gap-2 text-[12px]">
      <Link to={CONTEST_LIVE_PATH} className="font-bold underline underline-offset-2" style={{ color: JC.rose2 }}>
        Revoir le tirage
      </Link>
      <Link to={CONTEST_RULES_PATH} className="font-bold underline underline-offset-2" style={{ color: JC.rose2 }}>
        Règlement
      </Link>
    </div>
  );
}

function DoneCard({ contest, user }) {
  const headingId = useId();
  const me = contest.me || {};
  const winner = contest.winner;
  const first = firstNameOf(user);
  const winnerLine = winner ? `${winner.name} · ${formatTicket(winner.ticket)}` : null;

  if (me.winner) {
    return (
      <NeonArticle labelledBy={headingId} gold testId="fiche-concours">
        <div className="relative h-[170px] overflow-hidden">
          <ContestPoster contest={contest} decorative plain className="w-full h-full" style={{ objectPosition: '50% 45%' }} />
          <span aria-hidden="true" className="absolute inset-0" style={{ background: 'rgba(18,6,31,0.45)' }} />
          <span className="absolute left-3.5 bottom-3 flex items-center gap-2">
            <span className="w-[46px] h-[46px] rounded-[14px] flex items-center justify-center" style={{ background: JC.or, color: '#2a1a00' }}>
              <Trophy className="w-6 h-6" aria-hidden="true" />
            </span>
            <span className="text-[28px] text-white" style={{ ...KAUSHAN, textShadow: '0 0 12px rgba(255,79,189,0.9)' }}>
              C'est toi !
            </span>
          </span>
        </div>
        <div className="p-3.5 flex flex-col gap-2.5">
          <h2 id={headingId} className="m-0 text-[28px] leading-[1.05] uppercase text-white" style={BARLOW}>
            Bravo{first ? ` ${first}` : ''}, le{' '}
            <span style={{ color: JC.rose, textShadow: '0 0 10px rgba(255,79,189,0.8)' }}>{contest.title}</span> est à toi
          </h2>
          {winnerLine && <p className="m-0 text-[14px] font-extrabold" style={{ color: JC.or }}>{winnerLine}</p>}
          <p className="m-0 text-[13px] leading-[1.5]" style={{ color: JC.texte2 }}>
            Passe au salon dans les 30 jours pour le récupérer. Le salon t'écrit aussi sur Instagram.
          </p>
          <Link
            to="/booking"
            className="h-12 rounded-[14px] text-white text-[14px] font-extrabold flex items-center justify-center"
            style={{ background: JC.roseFonce, boxShadow: '0 0 18px rgba(255,42,161,0.55)' }}
          >
            Réserver ma prochaine coupe
          </Link>
          <DoneLinks />
        </div>
      </NeonArticle>
    );
  }

  const day = drawDayShort(contest.draw_at).toLowerCase();
  return (
    <NeonArticle labelledBy={headingId} testId="fiche-concours">
      <div className="flex gap-3 p-3">
        <ContestPoster contest={contest} decorative compact className="w-[92px] h-[92px] rounded-xl shrink-0" />
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <p className="m-0 text-[11px] font-extrabold tracking-[0.12em] uppercase" style={{ color: JC.roseClair }}>
            Tirage fait{day ? ` · ${day}` : ''}
          </p>
          <h2 id={headingId} className="m-0 text-[16px] font-extrabold leading-[1.3]">
            {winnerLine ? <>Gagnant : {winnerLine}</> : `${contest.title} : tirage fait`}
          </h2>
          <p className="m-0 text-[12px] leading-[1.45]" style={{ color: JC.gris }}>
            {me.entered && me.liked && me.ticket
              ? <>Pas cette fois{first ? `, ${first}` : ''}. Merci d'avoir joué ! Ton ticket : {formatTicket(me.ticket)}.</>
              : "Merci à tous d'avoir joué !"}
          </p>
        </div>
      </div>
      <div className="px-3 pb-3">
        <DoneLinks />
      </div>
    </NeonArticle>
  );
}

// ─── Fiche ─────────────────────────────────────────────────────────

/** Résultat de `enter` / `leave` reporté dans le cache de `GET /contests/current`. */
function applyEntryResult(qc, contestId, res) {
  qc.setQueryData(CONTEST_CURRENT_KEY, (old) => {
    if (!old?.contest || String(old.contest.id) !== String(contestId)) return old;
    return {
      ...old,
      contest: {
        ...old.contest,
        me: res?.me ? { ...(old.contest.me || {}), ...res.me } : old.contest.me,
        participants: Number.isFinite(Number(res?.participants)) ? Number(res.participants) : old.contest.participants,
        likes: Number.isFinite(Number(res?.likes)) ? Number(res.likes) : old.contest.likes,
      },
    };
  });
  qc.invalidateQueries({ queryKey: CONTEST_CURRENT_KEY });
}

/**
 * @param {object} props
 * @param {object} props.contest  `contest` de `GET /contests/current`
 * @param {number} props.offset   décalage avec l'heure du serveur (ms)
 * @param {object} props.user     compte connecté
 */
export default function ContestFeedCard({ contest, offset = 0, user }) {
  const qc = useQueryClient();
  const now = useServerNow(offset);
  const phase = contestPhase(contest, now);
  const me = contest.me || null;
  const staff = !!me?.staff || user?.role === 'admin' || user?.role === 'barber';
  // Participant = une ligne ET une réaction encore présente (un compte retiré garde sa ligne)
  const participating = !staff && !!me?.entered && !!me?.liked;
  const canEnter = phase === 'open' || phase === 'soon';

  // Fenêtre : `{ mode: 'enter' | 'edit' | 'leave', instagram, accepted }`
  const [sheet, setSheet] = useState(null);
  const [serverError, setServerError] = useState(null);
  const [rain, setRain] = useState(0);

  // Heure du tirage atteinte : plus de participation ni de retrait, la fenêtre se ferme
  useEffect(() => {
    if (sheet && !canEnter) setSheet(null);
  }, [sheet, canEnter]);

  const open = (mode) => {
    setServerError(null);
    const draft = mode === 'leave' ? null : readDraft(contest.id);
    setSheet({
      mode,
      instagram: draft?.instagram || me?.instagram || '',
      accepted: draft ? draft.accepted : !!me?.rules_accepted,
    });
  };

  // Retour de « Lire le règlement » : la fenêtre se rouvre avec la saisie gardée
  const reopened = useRef(false);
  useEffect(() => {
    if (reopened.current || staff || !canEnter) return;
    reopened.current = true;
    const draft = readDraft(contest.id);
    if (!draft?.reopen) return;
    writeDraft(contest.id, { ...draft, reopen: false });
    setSheet({ mode: draft.mode, instagram: draft.instagram, accepted: draft.accepted });
  }, [contest.id, staff, canEnter]);

  const enter = useMutation({
    mutationFn: (body) => enterContest(contest.id, body),
    onSuccess: (res) => {
      const wasEdit = sheet?.mode === 'edit';
      applyEntryResult(qc, contest.id, res);
      clearDraft(contest.id);
      setSheet(null);
      setServerError(null);
      hapticFeedback();
      if (wasEdit) {
        toast.success('Pseudo Instagram enregistré.');
      } else {
        const first = firstNameOf(user);
        setRain((r) => r + 1);
        toast.success(`C'est validé. Bonne chance${first ? `, ${first}` : ''} !`);
      }
    },
    onError: (err) => {
      setServerError(contestErrorMessage(err));
      const code = err?.data?.code || err?.code;
      if (code === 'closed' || code === 'staff_account') qc.invalidateQueries({ queryKey: CONTEST_CURRENT_KEY });
    },
  });

  const leave = useMutation({
    mutationFn: () => leaveContest(contest.id),
    onSuccess: (res) => {
      applyEntryResult(qc, contest.id, res);
      clearDraft(contest.id);
      setSheet(null);
      setServerError(null);
      toast.success('Tu es retiré du jeu. Tu peux revenir avant le tirage.');
    },
    onError: (err) => {
      setServerError(contestErrorMessage(err));
      const code = err?.data?.code || err?.code;
      if (code === 'closed') qc.invalidateQueries({ queryKey: CONTEST_CURRENT_KEY });
    },
  });

  const onShare = async () => {
    const r = await shareContest(contest);
    if (r === 'copied') toast.success('Lien copié : colle-le à tes potes.');
    else if (r === 'failed') toast.error("Impossible de partager le lien pour l'instant.");
  };

  let card;
  if (phase === 'done') card = <DoneCard contest={contest} user={user} />;
  else if (phase === 'soon' || phase === 'live') {
    card = (
      <LiveCard
        contest={contest} now={now} phase={phase} staff={staff} participating={participating}
        onEnter={() => open(participating ? 'edit' : 'enter')}
      />
    );
  } else if (participating) {
    card = <TicketCard contest={contest} now={now} onEdit={() => open('edit')} onShare={onShare} onLeave={() => open('leave')} />;
  } else {
    card = <OpenCard contest={contest} now={now} staff={staff} onEnter={() => open('enter')} />;
  }

  return (
    <>
      {card}
      <AnimatePresence>
        {sheet && sheet.mode !== 'leave' && (
          <ContestEnterSheet
            key="contest-sheet"
            contest={contest}
            mode={sheet.mode}
            initialInstagram={sheet.instagram}
            initialAccepted={sheet.accepted}
            pending={enter.isPending}
            serverError={serverError}
            onSubmit={(body) => { setServerError(null); enter.mutate(body); }}
            onClose={() => setSheet(null)}
          />
        )}
        {sheet?.mode === 'leave' && (
          <ContestLeaveSheet
            key="contest-leave"
            ticketLabel={formatTicket(me?.ticket)}
            pending={leave.isPending}
            serverError={serverError}
            onConfirm={() => { setServerError(null); leave.mutate(); }}
            onClose={() => setSheet(null)}
          />
        )}
      </AnimatePresence>
      {rain > 0 && <NeonHeartsRain key={rain} seed={rain} onDone={() => setRain(0)} />}
    </>
  );
}
