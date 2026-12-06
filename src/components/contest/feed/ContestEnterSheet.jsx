import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Instagram, Loader2, MessageCircle } from 'lucide-react';
import { normalizeInstagram, CONTEST_RULES_PATH } from '@/lib/contest';
import NeonSheet from './NeonSheet';
import { JC, BARLOW, onExternalClick, writeDraft } from './contestFeedUtils';

const linkBtn = 'h-[42px] rounded-xl border text-[13px] font-extrabold flex items-center justify-center gap-1.5 px-2 min-w-0';

/**
 * Fenêtre « Presque fini ! » (participation) ou « Ton pseudo Instagram » (participant qui ajoute ou
 * change son pseudo). Depuis la fiche, le like part avec le pseudo (`enter` l'exige) : sans lui, le
 * salon ne peut pas vérifier un participant tiré. Une réaction posée ailleurs (apps sans la fiche) compte
 * aussi, sans pseudo (contrat, section 7.9) : la fiche le lui demande ensuite.
 *
 * Le pseudo est vérifié sur l'appareil avec la règle du serveur (`normalizeInstagram`) avant l'envoi ;
 * les erreurs restent dans la fenêtre (bandeau `role="alert"`), jamais en toast. Saisie gardée en
 * brouillon (`writeDraft`) : « Lire le règlement » ne la perd pas, la fenêtre se rouvre au retour.
 *
 * @param {object} props
 * @param {object} props.contest
 * @param {'enter'|'edit'} props.mode
 * @param {string} [props.initialInstagram]
 * @param {boolean} [props.initialAccepted]
 * @param {boolean} props.pending        envoi en cours
 * @param {string|null} props.serverError  message d'erreur du dernier envoi
 * @param {(body: { instagram: string, accept_rules: boolean }) => void} props.onSubmit
 * @param {() => void} props.onClose
 */
export default function ContestEnterSheet({
  contest, mode = 'enter', initialInstagram = '', initialAccepted = false, pending = false, serverError = null, onSubmit, onClose,
}) {
  const inputId = useId();
  const errorId = useId();
  const rulesId = useId();
  const [value, setValue] = useState(initialInstagram || '');
  const [accepted, setAccepted] = useState(!!initialAccepted);
  const [localError, setLocalError] = useState(null);
  const [rulesError, setRulesError] = useState(false);
  const isEdit = mode === 'edit';

  const saveDraft = (next) => writeDraft(contest.id, { instagram: value, accepted, mode, reopen: false, ...next });

  const submit = (e) => {
    e.preventDefault();
    if (pending) return;
    const handle = normalizeInstagram(value);
    if (!handle) {
      setLocalError(value.trim()
        ? "Ce pseudo Instagram n'est pas valide : écris le nom de ton compte (lettres, chiffres, points et _), pas le lien d'une publication."
        : 'Écris ton pseudo Instagram.');
      return;
    }
    setLocalError(null);
    if (!accepted) {
      setRulesError(true);
      return;
    }
    setRulesError(false);
    setValue(handle);
    onSubmit({ instagram: handle, accept_rules: true });
  };

  const handle = contest.instagram_handle;
  const minTags = Number(contest.min_tags) || 0;

  return (
    <NeonSheet
      title={isEdit ? 'Ton pseudo Instagram' : 'Presque fini !'}
      subtitle={isEdit
        ? 'Sans lui, le salon ne pourra pas vérifier ta participation si tu es tiré.'
        : 'Donne ton @Instagram avec ton like : sans lui, le salon ne pourra pas vérifier ta participation si tu es tiré.'}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={inputId} className="text-[13px] font-bold">Ton pseudo Instagram</label>
          <div
            className="h-[52px] rounded-[14px] flex items-center gap-0.5 px-3.5"
            style={{
              background: JC.nuit,
              border: `1.5px solid ${localError ? '#f87171' : JC.rose}`,
              boxShadow: '0 0 14px rgba(255,79,189,0.3)',
            }}
          >
            <span aria-hidden="true" className="text-[17px] font-extrabold" style={{ color: JC.rose2 }}>@</span>
            <input
              id={inputId}
              type="text"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                saveDraft({ instagram: e.target.value });
                if (localError) setLocalError(null);
              }}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              maxLength={80}
              placeholder="ton.pseudo"
              aria-invalid={localError ? 'true' : undefined}
              aria-describedby={localError ? errorId : undefined}
              className="flex-1 min-w-0 h-full border-none bg-transparent text-white text-base font-semibold outline-none placeholder:text-white/30"
            />
          </div>
          {localError && (
            <p id={errorId} role="alert" className="m-0 text-[12px] font-semibold text-red-300">{localError}</p>
          )}
        </div>

        <div
          className="p-3 rounded-[14px] flex flex-col gap-2.5"
          style={{ border: '1px solid rgba(255,79,189,0.45)', background: 'rgba(255,79,189,0.07)' }}
        >
          <p className="m-0 text-[13px] leading-[1.5]" style={{ color: JC.texte }}>
            Sur Instagram, n'oublie pas : <strong>abonne-toi à @{handle}</strong>
            {minTags > 0 && <> et <strong>identifie au moins {minTags} personne{minTags > 1 ? 's' : ''}</strong> en commentaire du post</>}.
            {' '}Le salon vérifie au tirage.
          </p>
          <div className={`grid gap-2 ${contest.instagram_post_url ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <a
              href={contest.instagram_url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onExternalClick(contest.instagram_url)}
              className={linkBtn}
              style={{ borderColor: JC.rose, color: JC.rosePale }}
            >
              <Instagram className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">S'abonner</span>
            </a>
            {contest.instagram_post_url && (
              <a
                href={contest.instagram_post_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onExternalClick(contest.instagram_post_url)}
                className={linkBtn}
                style={{ borderColor: JC.rose, color: JC.rosePale }}
              >
                <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Ouvrir le post</span>
              </a>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-start gap-2.5 min-h-[44px] text-[14px] leading-[1.4]">
            <input
              id={rulesId}
              type="checkbox"
              checked={accepted}
              onChange={(e) => {
                setAccepted(e.target.checked);
                saveDraft({ accepted: e.target.checked });
                if (e.target.checked) setRulesError(false);
              }}
              aria-invalid={rulesError ? 'true' : undefined}
              className="w-[22px] h-[22px] m-0 mt-px shrink-0"
              style={{ accentColor: JC.roseVif }}
            />
            <span>
              <label htmlFor={rulesId}>J'ai lu le règlement et je l'accepte.</label>
              {' '}
              <Link
                to={CONTEST_RULES_PATH}
                onClick={() => saveDraft({ reopen: true })}
                className="font-extrabold underline underline-offset-2"
                style={{ color: JC.rose2 }}
              >
                Lire le règlement
              </Link>
            </span>
          </div>
          {rulesError && (
            <p role="alert" className="m-0 text-[12px] font-semibold text-red-300">Accepte le règlement pour participer.</p>
          )}
        </div>

        {serverError && (
          <p
            role="alert"
            className="m-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold"
            style={{ background: 'rgba(248,113,113,0.12)', border: '1px solid rgba(248,113,113,0.5)', color: '#fecaca' }}
          >
            {serverError}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="h-14 rounded-2xl text-white text-[22px] uppercase tracking-[0.04em] flex items-center justify-center gap-2.5 disabled:opacity-70"
          style={{ ...BARLOW, background: JC.roseVif, boxShadow: '0 0 24px rgba(255,42,161,0.6)' }}
        >
          {pending
            ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
            : <Heart className="w-[22px] h-[22px]" fill="currentColor" aria-hidden="true" />}
          {pending ? 'Envoi…' : isEdit ? 'Enregistrer mon pseudo' : 'Valider ma participation'}
        </button>

        <p className="m-0 text-[11px] leading-[1.5] text-center" style={{ color: '#c4b3d4' }}>
          Une participation par personne. En acceptant le règlement, ta photo de profil passe dans le
          défilé du tirage en direct avec ton numéro de ticket, jamais ton nom (sans accord : tes
          initiales). Ton pseudo Instagram n'est vu que par le salon. Tu peux te retirer du jeu avant le
          tirage. Jeu gratuit, sans obligation d'achat. Apple, Google et Instagram ne sont ni
          organisateurs ni partenaires de ce jeu.
        </p>
      </form>
    </NeonSheet>
  );
}
