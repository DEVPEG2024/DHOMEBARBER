/**
 * Tableau de bord, bloc « 7 derniers jours » : CA des rendez-vous encaissés (hors pourboires et hors
 * part carte cadeau), une barre par jour empilée CB / espèces / non renseigné, total au-dessus.
 * Barres en CSS (hauteur calculée, sans animation de hauteur), aucune info-bulle : tout est écrit.
 * Sous le graphique, le détail espèces / CB / total : des 7 jours d'emblée, d'un seul jour quand on
 * touche sa barre (30 déc. 2026) ; toucher la même barre ou « Toute la semaine » revient aux 7 jours.
 * Lecteur d'écran : chaque barre est un bouton nommé par son jour, sans chiffre ; un tableau caché
 * porte les chiffres de tous les jours.
 * Tout vient de `d` (useDashboardData) : aucune lecture ici.
 */
import React, { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { euro } from '@/lib/euro';
import { noonOf } from '@/lib/dashboardStats';
import { Row, Section } from '@/components/admin/dashboard/ui';

const SEGMENTS = [
  { key: 'cb', label: 'CB', className: 'bg-blue-500 dark:bg-blue-400' },
  { key: 'especes', label: 'Espèces', className: 'bg-emerald-500 dark:bg-emerald-400' },
  { key: 'autre', label: 'Non renseigné', className: 'bg-zinc-400 dark:bg-zinc-500' },
];

const SEGMENT_OF = Object.fromEntries(SEGMENTS.map((s) => [s.key, s]));

const compactFormat = (digits) => new Intl.NumberFormat('fr-FR', {
  style: 'currency', currency: 'EUR', notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: digits,
});
const COMPACT_1 = compactFormat(1);
const COMPACT_0 = compactFormat(0);
/**
 * Total court au-dessus d'une barre : « 640 € », « 1,2 k€ », « 13 k€ ». À partir de 10 000 €, sans
 * décimale : à 320 px de large, « 13,4 k€ » dépassait de sa colonne. Espace fine avant « k » / « M ».
 */
function compactEuro(v) {
  const n = Math.round(Number(v) || 0);
  if (Math.abs(n) < 1000) return euro(n);
  return (Math.abs(n) < 10000 ? COMPACT_1 : COMPACT_0).format(n).replace(/\s(?=€)/, '').replace(/\s(?=[kM])/, '\u202f');
}

const dayNum = (key) => {
  const n = Number(String(key).slice(8, 10));
  return n === 1 ? '1er' : String(n);
};
/** « mardi 10 novembre » */
const longDay = (key) => {
  const date = noonOf(key);
  return `${format(date, 'EEEE', { locale: fr })} ${dayNum(key)} ${format(date, 'LLLL', { locale: fr })}`;
};

const sumDays = (list, field) => Math.round(list.reduce((s, w) => s + (w[field] || 0), 0) * 100) / 100;

/** Détail d'un jour ou des 7 jours : espèces, CB, non renseigné s'il y en a, total, part carte cadeau à côté. */
function Detail({ title, sums, onReset }) {
  const { failed, loading } = sums;
  const amount = (v) => (failed ? '—' : loading ? '…' : euro(v));
  const ready = !failed && !loading;
  const label = (key) => (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-sm shrink-0 ${SEGMENT_OF[key].className}`} aria-hidden="true" />
      {SEGMENT_OF[key].label}
    </span>
  );
  return (
    <div role="group" aria-label="Détail des encaissements" className="mt-3 rounded-xl border border-border bg-secondary/40 px-3 pb-2">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <p aria-live="polite" className="min-w-0 text-xs font-semibold text-foreground first-letter:uppercase">{title}</p>
        {onReset ? (
          <button
            type="button"
            onClick={onReset}
            className="min-h-11 shrink-0 rounded-lg px-1.5 text-xs font-semibold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            Toute la semaine
          </button>
        ) : (
          <span className="text-right text-[11px] text-muted-foreground">Touchez un jour pour son détail</span>
        )}
      </div>
      <Row label={label('especes')} value={amount(sums.especes)} />
      <Row label={label('cb')} value={amount(sums.cb)} />
      {ready && sums.autre > 0 && <Row label={label('autre')} value={amount(sums.autre)} />}
      <div className="border-t border-border">
        <Row
          label="Total"
          hint={ready ? `${sums.count} rendez-vous encaissé${sums.count > 1 ? 's' : ''}` : ''}
          value={amount(sums.revenue)}
          strong
        />
      </div>
      {ready && sums.gift > 0 && (
        <p className="text-[11px] text-muted-foreground">+ {euro(sums.gift)} réglés par carte cadeau</p>
      )}
    </div>
  );
}

export default function WeekBars({ d }) {
  // Jour touché (`yyyy-MM-dd`), null = les 7 jours
  const [picked, setPicked] = useState(null);
  const { stats, state } = d;
  const appt = state.appointments;
  const prevKey = stats.clock.prevMonthKey;

  // Jours du mois précédent (début de mois) : lus à part, « — » / « … » s'ils manquent
  const days = stats.week.map((w) => {
    const prevDay = w.key.startsWith(prevKey);
    const failed = appt.failed || (prevDay && state.prevMonth.failed);
    const loading = !failed && (appt.loading || (prevDay && state.prevMonth.loading));
    return { ...w, failed, loading, known: !failed && !loading };
  });
  const anyFailed = days.some((w) => w.failed);
  const anyLoading = days.some((w) => w.loading);
  const known = days.filter((w) => w.known);
  const max = Math.max(0, ...known.map((w) => w.revenue));
  const weekTotal = sumDays(known, 'revenue');
  const weekGift = sumDays(known, 'gift');
  const hasOther = known.some((w) => w.autre > 0);
  // Rien du tout : ni CA, ni part payée par carte cadeau
  const empty = !anyFailed && !anyLoading && weekTotal === 0 && weekGift === 0;

  const totalText = anyFailed ? '—' : anyLoading ? '…' : euro(weekTotal);
  const hint = `${empty ? 'Rendez-vous' : `Total ${totalText} · rendez-vous`} encaissés, hors pourboires`
    + (!anyFailed && !anyLoading && weekGift > 0 ? ` · + ${euro(weekGift)} réglés par carte cadeau` : '');

  // Jour sorti des 7 jours (passé minuit) : retour au détail de la semaine
  const day = days.find((w) => w.key === picked) || null;
  const sums = day || {
    failed: anyFailed,
    loading: anyLoading,
    ...Object.fromEntries(['especes', 'cb', 'autre', 'revenue', 'gift', 'count'].map((k) => [k, sumDays(known, k)])),
  };

  return (
    <Section title="7 derniers jours" icon={BarChart3} hint={hint}>
      {appt.failed ? (
        <p className="text-xs text-muted-foreground">—</p>
      ) : appt.loading ? (
        <p className="text-xs text-muted-foreground">…</p>
      ) : empty ? (
        <p className="text-xs text-muted-foreground">Aucun encaissement ces 7 derniers jours.</p>
      ) : (
        <>
          {/* Une colonne = un bouton (barre et jour) ; montants cachés au lecteur d'écran, le tableau plus bas les porte */}
          <div className="grid grid-cols-7">
            {days.map((w) => {
              const ratio = w.known && max > 0 ? w.revenue / max : 0;
              const active = day?.key === w.key;
              return (
                <button
                  key={w.key}
                  type="button"
                  aria-pressed={active}
                  aria-label={`Détail : ${w.isToday ? "aujourd'hui, " : ''}${longDay(w.key)}`}
                  onClick={() => setPicked(active ? null : w.key)}
                  className={`min-w-0 rounded-lg pt-1.5 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${active ? 'bg-primary/15' : 'hover:bg-secondary/60'} ${day && !active ? 'opacity-50' : ''}`}
                >
                  <span className="flex h-40 flex-col items-center justify-end px-0.5 sm:px-1">
                    {/* Lettres resserrées : « 1,2 k€ » (Inter, 11 px) tient dans une colonne de 34 px (320 px de large) */}
                    <span className={`mb-1 text-[11px] leading-none tracking-tight tabular-nums whitespace-nowrap ${w.revenue > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
                      {w.failed ? '—' : w.loading ? '…' : compactEuro(w.revenue)}
                    </span>
                    {w.known && w.revenue > 0 && (
                      <span
                        className={`flex w-full max-w-10 flex-col-reverse overflow-hidden rounded-t-md ${w.isToday ? 'opacity-60 outline-dashed outline-1 outline-offset-1 outline-foreground/50' : ''}`}
                        style={{ height: `max(3px, calc((100% - 1rem) * ${ratio.toFixed(4)}))` }}
                      >
                        {SEGMENTS.map((s) => (w[s.key] > 0 ? (
                          <span key={s.key} className={`block w-full shrink-0 ${s.className}`} style={{ height: `${(w[s.key] / w.revenue) * 100}%` }} />
                        ) : null))}
                      </span>
                    )}
                  </span>
                  <span className={`block border-t border-border py-1.5 text-center text-[11px] leading-tight ${w.isToday || active ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
                    <span className="block sm:inline">{w.isToday ? 'Auj.' : format(noonOf(w.key), 'EEE', { locale: fr })}</span>
                    <span className="sm:ml-1">{dayNum(w.key)}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-hidden="true">
            {SEGMENTS.filter((s) => s.key !== 'autre' || hasOther).map((s) => (
              <li key={s.key} className="inline-flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-sm shrink-0 ${s.className}`} />
                {s.label}
              </li>
            ))}
            <li className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm shrink-0 border border-dashed border-foreground/60" />
              Aujourd'hui, journée en cours
            </li>
          </ul>

          <Detail
            title={day ? `${day.isToday ? "Aujourd'hui, " : ''}${longDay(day.key)}` : 'Total des 7 jours'}
            sums={sums}
            onReset={day ? () => setPicked(null) : null}
          />

          {/* Tableau caché dans un bloc : un `<table>` ignore la largeur de 1 px de `sr-only` (défilement horizontal) */}
          <div className="sr-only">
            <table>
              <caption>Encaissements des 7 derniers jours, hors pourboires et hors carte cadeau</caption>
              <thead>
                <tr>
                  <th scope="col">Jour</th>
                  <th scope="col">Total</th>
                  <th scope="col">CB</th>
                  <th scope="col">Espèces</th>
                  <th scope="col">Non renseigné</th>
                </tr>
              </thead>
              <tbody>
                {days.map((w) => (
                  <tr key={w.key}>
                    <th scope="row">{w.isToday ? `Aujourd'hui (journée en cours), ${longDay(w.key)}` : longDay(w.key)}</th>
                    {['revenue', 'cb', 'especes', 'autre'].map((k) => (
                      <td key={k}>{w.failed ? 'indisponible' : w.loading ? 'chargement' : euro(w[k])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Section>
  );
}
