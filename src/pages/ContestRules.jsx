/**
 * Jeu concours : règlement dans l'app (/concours/reglement, mise en page client). Règle Apple
 * 5.3.2 : le règlement est lisible dans l'app, avec la mention « Apple, Google et Instagram ne sont
 * ni organisateurs ni partenaires ». Même texte que le règlement public (`public/concours.html`,
 * https://dhomebarber.fr/concours), rempli avec les champs du concours (dates, compte Instagram,
 * identifications, lot). Contrat : docs/fonctions/concours-contrat.md, sections 6 et 7.
 *
 * Ne dépend que de `features.contest`, jamais du build natif (obligation légale, contrat 7.11).
 * Panne ou hors connexion : « Pas de connexion internet » et Réessayer, jamais « Aucun jeu concours ».
 */
import React, { useId } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import LoadError from '@/components/shared/LoadError';
import LegalLink from '@/components/shared/LegalLink';
import { APP_DOWNLOAD_URL, CONTEST_FEATURE_KEY, CONTEST_PUBLIC_RULES_URL, formatDrawDate } from '@/lib/contest';
import { JC, KAUSHAN, clockLabel, longDate, onExternalClick, usePinnedContest } from '@/components/contest/feed/contestFeedUtils';

const SALON_PHONE = '06 66 08 36 05';

function ExternalLink({ href, children }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onExternalClick(href)}
      className="underline underline-offset-2"
      style={{ color: JC.rose2 }}
    >
      {children}
    </a>
  );
}

function Article({ n, title, children }) {
  return (
    <li>
      <h2 className="m-0 mb-1 text-[14px] font-extrabold" style={{ color: JC.rose2 }}>
        {n}. {title}
      </h2>
      <div className="flex flex-col gap-1.5">{children}</div>
    </li>
  );
}

/** Le texte du règlement, avec les champs du concours. */
function RulesText({ contest }) {
  const handle = contest.instagram_handle;
  const minTags = Number(contest.min_tags) || 0;
  const start = longDate(contest.starts_at);
  const startClock = clockLabel(contest.starts_at, { withZero: true });
  const drawDay = longDate(contest.draw_at);
  const drawClock = clockLabel(contest.draw_at);
  return (
    <ol className="m-0 p-0 list-none flex flex-col gap-3.5 text-[13px] leading-[1.55]">
      <Article n={1} title="Organisateur">
        <p className="m-0">Le salon D'Home Barber, 3 Rue du Bois Arquet, 74140 Douvaine (côté gauche du bâtiment Odyssée), organise un jeu gratuit, sans obligation d'achat.</p>
      </Article>
      <Article n={2} title="Dates">
        <p className="m-0">
          De la publication du jeu concours dans l'app (fil News Gang, le {start}{startClock ? ` à ${startClock}` : ''}) jusqu'au tirage du {drawDay}, à l'heure annoncée dans l'app et sur Instagram (heure de Paris).
        </p>
      </Article>
      <Article n={3} title="Qui peut participer">
        <p className="m-0">Toute personne physique. Un mineur participe avec l'accord de son représentant légal. L'équipe du salon ne participe pas.</p>
      </Article>
      <Article n={4} title="Comment participer">
        <p className="m-0">Les {minTags > 0 ? 4 : 3} conditions sont obligatoires :</p>
        <ol className="m-0 pl-5 list-decimal flex flex-col gap-1">
          <li>s'abonner au compte Instagram du salon, <ExternalLink href={contest.instagram_url}>@{handle}</ExternalLink> ;</li>
          {minTags > 0 && (
            <li>
              identifier au moins {minTags} personne{minTags > 1 ? 's' : ''} en commentaire de la{' '}
              {contest.instagram_post_url
                ? <ExternalLink href={contest.instagram_post_url}>publication Instagram du jeu concours</ExternalLink>
                : 'publication Instagram du jeu concours'} ;
            </li>
          )}
          <li>télécharger l'application D'Home Barber (gratuite, <ExternalLink href={APP_DOWNLOAD_URL}>dhomebarber.fr/app</ExternalLink>) et s'y connecter ;</li>
          <li>dans l'application, ou sur dhomebarber.fr avec son compte, aller dans <strong>News Gang</strong> et aimer (❤️) la publication du jeu concours ; toute autre réaction compte aussi.</li>
        </ol>
        <p className="m-0">Une seule participation par personne, quel que soit le nombre de comptes. Le participant doit pouvoir donner le nom de son compte Instagram pour la vérification : l'app pourra le lui demander avant le tirage. Sans lui, le salon ne pourra pas vérifier sa participation s'il est tiré.</p>
        <p className="m-0">Chacun peut se retirer du jeu jusqu'au tirage, avec « Me retirer du jeu » sur son ticket (fiche du jeu concours dans News Gang) ou en retirant sa réaction.</p>
      </Article>
      <Article n={5} title="Le lot">
        <p className="m-0">{contest.prize || contest.title}. Il n'est ni échangé, ni remboursé en argent.</p>
      </Article>
      <Article n={6} title="Le tirage en direct">
        <p className="m-0">
          Le {drawDay}{drawClock ? ` à ${drawClock}` : ''} (heure de Paris), en direct dans l'app, à l'heure fixée par le salon et annoncée à l'avance. Les participants sont prévenus par notification quelques minutes avant (s'ils ont accepté les notifications).
        </p>
        <p className="m-0">Pendant le tirage, chaque participant apparaît par un numéro et par sa photo de profil s'il a accepté ce règlement dans la fiche du jeu concours, sinon par ses initiales ; jamais par son nom. Le gagnant est tiré au sort par le serveur de l'app, puis le salon vérifie en direct l'abonnement et les identifications (la réaction est vérifiée par l'app). Si une condition manque, un nouveau tirage a lieu ; le nom du participant écarté n'est pas affiché.</p>
      </Article>
      <Article n={7} title="Le gagnant">
        <p className="m-0">Il est prévenu dans l'app et par message Instagram. Il vient chercher son lot au salon dans les 30 jours. Seuls son prénom et l'initiale de son nom sont affichés, dans l'app et sur Instagram.</p>
      </Article>
      <Article n={8} title="Données personnelles">
        <p className="m-0">
          Les informations de participation ne servent qu'à ce jeu. Le nom du compte Instagram éventuellement donné n'est vu que par le salon ; il est effacé au plus tard 30 jours après le tirage, ou tout de suite si le compte de l'app est supprimé. Voir la{' '}
          <LegalLink path="/privacy.html" className="underline underline-offset-2">politique de confidentialité</LegalLink>. Contact : le salon au{' '}
          <a href={`tel:${SALON_PHONE.replace(/\s/g, '')}`} className="underline underline-offset-2" style={{ color: JC.rose2 }}>{SALON_PHONE}</a>.
        </p>
      </Article>
      <Article n={9} title="Apple, Google, Instagram">
        <p className="m-0">Apple, Google et Instagram (Meta) ne sont ni organisateurs, ni partenaires, ni responsables de ce jeu. En participant, chacun dégage Instagram de toute responsabilité.</p>
      </Article>
      <Article n={10} title="Divers">
        <p className="m-0">Participer vaut acceptation de ce règlement. Le salon peut écarter une participation frauduleuse (faux comptes, comptes multiples). En cas de problème technique pendant le tirage en direct, le tirage est refait ou reporté et annoncé dans l'app.</p>
      </Article>
    </ol>
  );
}

export default function ContestRules() {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const titleId = useId();
  const { contest, settled, failed, query } = usePinnedContest({ ignoreNative: true });

  // Croix : retour d'où l'on vient (la fiche, la fenêtre de participation) ; ouvert par un lien, le fil
  const close = () => {
    if (location.key && location.key !== 'default') navigate(-1);
    else navigate('/feed', { replace: true });
  };

  const retry = () => {
    qc.invalidateQueries({ queryKey: CONTEST_FEATURE_KEY });
    if (query.isError || query.fetchStatus === 'paused') query.refetch();
  };

  let body;
  if (failed) {
    // Drapeau ou concours illisibles (hors connexion, serveur en panne) : jamais « aucun concours »
    body = <LoadError what="le règlement" error={query.error} onRetry={retry} retrying={query.isFetching} />;
  } else if (!settled || (query.fetchStatus === 'fetching' && !query.data)) {
    body = (
      <div className="flex justify-center py-10">
        <Loader2 className="w-6 h-6 animate-spin" style={{ color: JC.rose }} aria-label="Chargement du règlement" />
      </div>
    );
  } else if (!contest) {
    body = (
      <p className="m-0 text-[14px] leading-[1.5]" style={{ color: JC.texte2 }}>
        Aucun jeu concours en cours pour le moment. Le règlement du dernier jeu reste lisible sur{' '}
        <ExternalLink href={CONTEST_PUBLIC_RULES_URL}>dhomebarber.fr/concours</ExternalLink>.
      </p>
    );
  } else {
    body = (
      <>
        <p
          className="m-0 px-3 py-2.5 rounded-xl text-[12px] leading-[1.5]"
          style={{ background: 'rgba(255,79,189,0.1)', border: '1px solid rgba(255,79,189,0.45)', color: JC.rosePale }}
        >
          Jeu gratuit, sans obligation d'achat. Tirage au sort en direct dans l'app D'Home Barber le {formatDrawDate(contest.draw_at)} (heure de Paris), parmi les participations conformes.
        </p>
        <RulesText contest={contest} />
      </>
    );
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-6">
      <section
        aria-labelledby={titleId}
        className="rounded-[22px] px-4 pt-5 pb-6 flex flex-col gap-4"
        style={{ background: JC.nuit2, color: '#ece3f5', border: '1px solid rgba(255,79,189,0.45)', boxShadow: '0 0 22px rgba(255,79,189,0.2)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="m-0 text-[11px] font-extrabold tracking-[0.16em] uppercase" style={{ color: JC.roseClair }}>
              {contest ? `Jeu concours ${contest.title}` : "Jeu concours D'Home Barber"}
            </p>
            <h1
              id={titleId}
              className="mt-1 mb-0 text-[32px] leading-[1.1] text-white"
              style={{ ...KAUSHAN, textShadow: '0 0 12px rgba(255,79,189,0.8)' }}
            >
              Règlement
            </h1>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Fermer le règlement"
            className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 text-white"
            style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,79,189,0.4)' }}
          >
            <X className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </div>

        {body}

        <button
          type="button"
          onClick={close}
          className="h-[52px] rounded-[14px] text-white text-[15px] font-extrabold flex items-center justify-center"
          style={{ border: `1.5px solid ${JC.rose}`, background: 'rgba(255,79,189,0.1)' }}
        >
          Fermer
        </button>
        <p className="m-0 text-[11px] text-center" style={{ color: '#b9a6c9' }}>
          Règlement public : <ExternalLink href={CONTEST_PUBLIC_RULES_URL}>dhomebarber.fr/concours</ExternalLink>
        </p>
      </section>
    </div>
  );
}
