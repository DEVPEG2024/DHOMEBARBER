/**
 * Tableau de bord, « Choisir une période » (30 déc. 2026, demande du propriétaire) : espèces, CB et total
 * des rendez-vous encaissés entre deux jours choisis, un an au plus. Fermé d'emblée, rien n'est lu avant
 * l'ouverture ; période de départ : du 1er du mois à aujourd'hui. Même règle que « 7 derniers jours ».
 */
import React, { useId, useState } from 'react';
import { CalendarRange, ChevronDown } from 'lucide-react';
import { InlineError, Note } from '@/components/admin/dashboard/ui';
import { MoneyDetail } from '@/components/admin/dashboard/MoneyDetail';
import { PERIOD_MAX_DAYS, usePeriodMoney } from '@/lib/useDashboardData';
import { APPOINTMENTS_LIMIT, daysBetween, noonOf } from '@/lib/dashboardStats';

const DAY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const INPUT = 'mt-1 block h-11 w-full min-w-0 rounded-xl border border-border bg-secondary px-3 text-sm text-foreground dark:[color-scheme:dark]';

/** Ce qui ne va pas dans la période, '' si elle est bonne. */
function problemOf(from, to, today) {
  if (!from || !to) return 'Choisissez les deux dates.';
  if (from > to) return 'La date de début est après la date de fin.';
  if (to > today) return "La période s'arrête au plus tard aujourd'hui.";
  if (daysBetween(from, to) > PERIOD_MAX_DAYS) return 'Un an au plus à la fois.';
  return '';
}

function Period({ today }) {
  const id = useId();
  // null = pas encore touché : la date de départ suit le jour de Paris (passé minuit)
  const [pickedFrom, setFrom] = useState(null);
  const [pickedTo, setTo] = useState(null);
  const from = pickedFrom ?? `${today.slice(0, 7)}-01`;
  const to = pickedTo ?? today;
  const problem = problemOf(from, to, today);
  const period = usePeriodMoney({ from, to, today, enabled: !problem });

  return (
    <div className="mt-1">
      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
        <label htmlFor={`${id}-du`} className="min-w-0 text-xs text-muted-foreground">
          Du
          <input id={`${id}-du`} type="date" max={today} value={from} onChange={(e) => setFrom(e.target.value)} className={INPUT} />
        </label>
        <label htmlFor={`${id}-au`} className="min-w-0 text-xs text-muted-foreground">
          Au
          <input id={`${id}-au`} type="date" max={today} value={to} onChange={(e) => setTo(e.target.value)} className={INPUT} />
        </label>
      </div>
      {problem ? (
        <p role="alert" className="mt-2 text-xs text-amber-700 dark:text-amber-400">{problem}</p>
      ) : (
        <>
          {period.failed && (
            <InlineError what="cette période" error={period.error} onRetry={period.retry} retrying={period.retrying} className="mt-3" />
          )}
          <MoneyDetail
            label="Détail de la période"
            title={from === to ? `Le ${DAY.format(noonOf(from))}` : `Du ${DAY.format(noonOf(from))} au ${DAY.format(noonOf(to))}`}
            sums={period}
          />
          {period.truncated && (
            <Note className="mt-2">Plus de {APPOINTMENTS_LIMIT} rendez-vous lus d'un coup : les chiffres peuvent être incomplets.</Note>
          )}
        </>
      )}
    </div>
  );
}

export default function PeriodMoney({ today }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl text-left text-xs font-semibold text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      >
        <CalendarRange className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="flex-1">Choisir une période</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && <Period today={today} />}
    </div>
  );
}
