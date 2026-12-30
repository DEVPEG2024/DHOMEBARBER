/**
 * Tableau de bord : encart Espèces / CB / Total, commun au graphique « 7 derniers jours » (WeekBars) et
 * à la période choisie (PeriodMoney). N'affiche que ce qu'on lui donne : les règles sont dans
 * `src/lib/dashboardStats.js`.
 */
import React from 'react';
import { euro } from '@/lib/euro';
import { Row } from '@/components/admin/dashboard/ui';

export const SEGMENTS = [
  { key: 'cb', label: 'CB', className: 'bg-blue-500 dark:bg-blue-400' },
  { key: 'especes', label: 'Espèces', className: 'bg-emerald-500 dark:bg-emerald-400' },
  { key: 'autre', label: 'Non renseigné', className: 'bg-zinc-400 dark:bg-zinc-500' },
];

const SEGMENT_OF = Object.fromEntries(SEGMENTS.map((s) => [s.key, s]));

/** Détail d'un jour, des 7 jours ou d'une période : espèces, CB, non renseigné s'il y en a, total, part carte cadeau à côté. */
export function MoneyDetail({ title, sums, label: groupLabel = 'Détail des encaissements', hint = '', onReset = null }) {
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
    <div role="group" aria-label={groupLabel} className="mt-3 rounded-xl border border-border bg-secondary/40 px-3 pb-2">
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
        ) : hint && <span className="text-right text-[11px] text-muted-foreground">{hint}</span>}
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
