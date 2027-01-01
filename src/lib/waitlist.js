/**
 * Liste d'attente par barber (30 déc. 2026) : un client est prévenu dès qu'une place se libère chez
 * un barber précis, dans une fenêtre de jours ; le premier qui confirme a le rendez-vous. Contrat et
 * règles du serveur : docs/fonctions/liste-attente.md. Aucune place n'est réservée ici : la
 * notification ouvre la réservation normale, préremplie (`liste=1`).
 */
import { useQuery } from '@tanstack/react-query';
import { addDays, format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { API_SERVER_URL, resolvedAppId, apiRequest, apiUrl } from '@/api/apiClient';
import { dateFromKey } from '@/lib/availability';

export const waitlistKeys = {
  feature: ['waitlistFeature'], mine: (email) => ['waitlist', 'mine', email],
  adminFeature: ['waitlistAdminFeature'], admin: ['waitlist', 'admin'],
};
/** Aucune place trouvée dans les semaines chargées : fenêtre proposée, en jours, aujourd'hui compris. */
export const OPEN_WINDOW_DAYS = 30;
/** Raisons d'un jour sans place où quelqu'un peut encore se désister (pas un repos, ni un congé). */
const CAN_FREE_UP = ['full', 'duration'];

const keyPlus = (key, days) => format(addDays(dateFromKey(key), days), 'yyyy-MM-dd');

/** Drapeau `features.waitlist` (ou `waitlistAdmin`). Ne rejette jamais : en cas d'échec, éteint. */
async function fetchFeature(name) {
  try {
    const res = await fetch(`${API_SERVER_URL}/api/apps/public/prod/public-settings/by-id/${resolvedAppId}`);
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return data?.features?.[name] === true;
  } catch {
    return false;
  }
}

export function useWaitlistFeature() {
  const { data } = useQuery({ queryKey: waitlistKeys.feature, queryFn: () => fetchFeature('waitlist'), staleTime: 5 * 60 * 1000 });
  return data === true;
}

/** Entrée « Liste d'attente » du menu admin : cachée tant que le serveur n'a pas la lecture admin. */
export function useWaitlistAdminFeature(enabled = true) {
  const { data } = useQuery({ queryKey: waitlistKeys.adminFeature, queryFn: () => fetchFeature('waitlistAdmin'), enabled, staleTime: 5 * 60 * 1000 });
  return enabled && data === true;
}

/** Inscriptions du salon (admin seul) : en cours, et terminées depuis moins de 30 jours. */
export async function fetchAdminWaitlist() {
  const res = await apiRequest('GET', apiUrl('/waitlist/admin'));
  return { active: res?.active || [], ended: res?.ended || [] };
}

export const fetchMyWaitlist = async () => (await apiRequest('GET', apiUrl('/waitlist/mine')))?.entries || [];

/** Inscriptions en cours du client connecté (jamais lues pour un compte de l'équipe). */
export function useMyWaitlist(user) {
  const enabled = useWaitlistFeature() && !!user?.email && !['admin', 'barber'].includes(user.role);
  return useQuery({ queryKey: waitlistKeys.mine(user?.email), queryFn: fetchMyWaitlist, enabled, staleTime: 60 * 1000 });
}

export const joinWaitlist = ({ employeeId, serviceIds, from, until }) => apiRequest('POST', apiUrl('/waitlist'), {
  employee_id: employeeId, service_ids: serviceIds, from_date: from, until_date: until,
});
export const leaveWaitlist = (id) => apiRequest('DELETE', apiUrl(`/waitlist/${encodeURIComponent(id)}`));

/**
 * Fenêtre « avant le prochain créneau » : d'aujourd'hui à la veille du premier jour qui a une place.
 * `null` quand l'attente n'a pas d'intérêt : une place aujourd'hui ou demain, jours pas encore lus, ou
 * aucun jour de la fenêtre où quelqu'un puisse se désister (repos, congé, fermeture).
 * @param {Array<{ key, status, reason }>} days  bande de jours de la réservation, dans l'ordre
 * @returns {{ from, until, nextKey: string|null }|null}  `nextKey` : premier jour libre, s'il est connu
 */
export function waitWindow(days, todayKey) {
  let nextKey = null;
  let hope = false;
  for (const day of days) {
    if (day.key < todayKey) continue;
    if (day.status === 'open') { nextKey = day.key; break; }
    // Semaines suivantes pas encore chargées : on ne sait pas où est la prochaine place
    if (day.status !== 'empty') break;
    if (CAN_FREE_UP.includes(day.reason)) hope = true;
  }
  if (!hope || (nextKey && nextKey <= keyPlus(todayKey, 1))) return null;
  return { from: todayKey, until: nextKey ? keyPlus(nextKey, -1) : keyPlus(todayKey, OPEN_WINDOW_DAYS - 1), nextKey };
}

/** Un jour sans place peut-il en retrouver une par désistement ? */
export const canFreeUp = (reason) => CAN_FREE_UP.includes(reason);

const idsKey = (ids) => [...new Set((ids || []).map(String))].sort().join(',');

/** Inscription en cours qui couvre déjà ce barber, ces prestations et toute cette fenêtre, sinon `null`. */
export function entryCovering(entries, { employeeId, serviceIds, from, until }) {
  return (entries || []).find((e) => String(e.employee_id) === String(employeeId)
    && idsKey(e.service_ids) === idsKey(serviceIds)
    && String(e.from_date) <= from && String(e.until_date) >= until) || null;
}

const dayLabel = (key) => format(dateFromKey(key), 'EEEE d MMMM', { locale: fr });

/** « le samedi 2 janvier », « d'ici le jeudi 7 janvier ». */
export function windowLabel(from, until) {
  return from === until ? `le ${dayLabel(from)}` : `d'ici le ${dayLabel(until)}`;
}
