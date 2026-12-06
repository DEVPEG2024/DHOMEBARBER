import React from 'react';
import { Check, Heart, Instagram, Smartphone, UserPlus } from 'lucide-react';
import { APP_DOWNLOAD_URL } from '@/lib/contest';
import { isNative } from '@/lib/capacitor';
import { JC, onExternalClick } from './contestFeedUtils';

const actionLink = 'h-[34px] px-3 rounded-full border text-[12px] font-extrabold flex items-center shrink-0';

function Done({ small = false }) {
  return (
    <span
      className={`${small ? 'h-[26px]' : 'h-7'} px-2.5 rounded-full text-white text-[12px] font-extrabold flex items-center gap-1 shrink-0`}
      style={{ background: JC.roseFonce }}
    >
      {!small && <Check className="w-3 h-3" strokeWidth={3.2} aria-hidden="true" />}
      Fait
    </span>
  );
}

function ExternalAction({ href, label, ariaLabel }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel}
      onClick={onExternalClick(href)}
      className={actionLink}
      style={{ borderColor: JC.rose, color: JC.rosePale }}
    >
      {label}
    </a>
  );
}

function Row({ icon: Icon, children, action, shaded, first, muted }) {
  return (
    <li
      className="min-h-[52px] flex items-center gap-2.5 px-2.5 py-2"
      style={{
        background: shaded ? 'rgba(255,255,255,0.03)' : undefined,
        borderTop: first ? undefined : '1px solid rgba(255,79,189,0.25)',
      }}
    >
      <Icon className="w-6 h-6 shrink-0" style={{ color: JC.rose2 }} aria-hidden="true" />
      <span className="flex-1 min-w-0 text-[13px] font-semibold leading-[1.3]" style={muted ? { color: JC.gris } : undefined}>
        {children}
      </span>
      {action}
    </li>
  );
}

/**
 * Les 4 conditions du concours. `variant="todo"` (fiche, avant la participation) : ce qu'il faut
 * faire, avec « Ouvrir » / « Le post » ; `variant="status"` (ticket) : où en est chacune.
 * L'app est « Fait » dans les apps ; sur le site, un lien vers le téléchargement.
 */
export default function ContestConditions({ contest, liked = false, variant = 'todo' }) {
  const handle = contest.instagram_handle;
  const minTags = Number(contest.min_tags) || 0;
  const postUrl = contest.instagram_post_url;
  const status = variant === 'status';

  const rows = [];
  rows.push({
    key: 'follow',
    icon: Instagram,
    body: status ? <>Abonné à @{handle}</> : <>Abonne-toi à <strong>@{handle}</strong></>,
    action: status
      ? <span className="text-[11px] font-bold shrink-0" style={{ color: JC.texte2 }}>vérifié au tirage</span>
      : <ExternalAction href={contest.instagram_url} label="Ouvrir" ariaLabel={`Ouvrir @${handle} sur Instagram`} />,
  });
  if (minTags > 0) {
    const people = `${minTags} personne${minTags > 1 ? 's' : ''}`;
    rows.push({
      key: 'tags',
      icon: UserPlus,
      body: status
        ? <>Tes {minTags} identification{minTags > 1 ? 's' : ''} en commentaire</>
        : <>Identifie au moins <strong>{people}</strong> en commentaire du post</>,
      action: postUrl
        ? <ExternalAction href={postUrl} label="Le post" ariaLabel="Ouvrir le post Instagram du concours" />
        : status ? <span className="text-[11px] font-bold shrink-0" style={{ color: JC.texte2 }}>vérifié au tirage</span> : null,
    });
  }
  rows.push({
    key: 'app',
    icon: Smartphone,
    muted: isNative,
    body: isNative
      ? (status ? <>App téléchargée</> : <>Télécharge l'app D'Home Barber</>)
      : <>Télécharge l'app D'Home Barber</>,
    action: isNative
      ? <Done small={status} />
      : <ExternalAction href={APP_DOWNLOAD_URL} label="L'app" ariaLabel="Télécharger l'app D'Home Barber" />,
  });
  rows.push({
    key: 'like',
    icon: Heart,
    muted: liked,
    body: status || liked
      ? <>Fiche likée</>
      : <><strong style={{ color: JC.rose2 }}>Like</strong> cette fiche du jeu concours</>,
    action: liked ? <Done small={status} /> : null,
  });

  return (
    <ol
      aria-label={status ? 'Où en sont les conditions' : `Les ${rows.length} conditions`}
      className="m-0 p-0 list-none rounded-[14px] overflow-hidden"
      style={{ border: '1px solid rgba(255,79,189,0.45)' }}
    >
      {rows.map((r, i) => (
        <Row key={r.key} icon={r.icon} action={r.action} shaded={i % 2 === 0} first={i === 0} muted={r.muted}>
          {r.body}
        </Row>
      ))}
    </ol>
  );
}
