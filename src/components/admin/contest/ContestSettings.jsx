/**
 * Réglages du jeu concours (Admin → Concours ; contrat docs/fonctions/concours-contrat.md, sections
 * 3, 4 et 6, plus l'ajout du 6 déc. 2026 : `auto_post`).
 * - Création si aucun concours (`POST /contests`), sinon modification des seuls champs changés
 *   (`PATCH /contests/:id`).
 * - Affiche envoyée par `UploadFile` (compression sur l'appareil comprise), enregistrée avec le reste.
 * - Publication de News Gang : publiée par le serveur au début du concours (`auto_post: true`, par
 *   défaut) ou une publication existante du salon (`post_id`, liste de `GET /feed?filter=salon`).
 * - Heures en heure de Paris ; tirage entre 08:05 et 21:00, contrôlé avant l'envoi ; l'heure ne
 *   change plus une fois la notification partie (`too_late`).
 * - « Annuler le concours » avec confirmation (`status: 'cancelled'`).
 * La saisie en cours n'est jamais écrasée par une relecture : le formulaire ne se remet à neuf qu'au
 * changement de concours ou après un enregistrement.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ImagePlus, Instagram, Newspaper, Settings2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/api/apiClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { adminErrorMessage, isUncertainSend } from '@/lib/adminErrors';
import { CONTEST_KEY, createContest, updateContest } from '@/lib/contest';
import { fetchFeedPage } from '@/lib/feed/feedApi';
import {
  DRAW_MAX, DRAW_MIN, PRIZE_MAX, TAGS_MAX, TITLE_MAX, checkForm, contestAdminError, createBody, dayAndClock,
  drawLocked, emptyForm, formChanged, formOf, msOf, notifyClockOf, parisKeyOf, parisMs, patchBody, shortStamp,
} from './contestAdminFormat';

const INPUT = 'h-11 rounded-xl bg-secondary/60 border-border text-[15px] min-w-0';
const NEON = '#ff4fbd';

function Field({ id, label, hint, children, className = '' }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-xs font-semibold text-foreground/85">{label}</label>
      {children}
      {hint && <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Extrait lisible d'une publication du fil (texte, ou « Photo » / « Sondage »). */
function postLabel(item) {
  const text = String(item?.content || '').replace(/\s+/g, ' ').trim();
  const head = text ? (text.length > 70 ? `${text.slice(0, 69)}…` : text) : (item?.kind === 'poll' ? 'Sondage' : 'Photo');
  const when = shortStamp(item?.created_at);
  return when ? `${when} · ${head}` : head;
}

/** Affiche : aperçu carré au liseré néon (comme le post Instagram), envoi par `UploadFile`. */
function PosterField({ value, onChange, disabled, auto }) {
  const [busy, setBusy] = useState(false);
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const { file_url } = await api.integrations.Core.UploadFile({ file });
      if (!file_url) throw new Error("Le serveur n'a pas renvoyé d'adresse pour l'image.");
      onChange(file_url);
      toast.success('Affiche envoyée : enregistrez pour la publier');
    } catch (err) {
      toast.error(adminErrorMessage(err, "Échec de l'envoi de l'affiche. Réessayez."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-w-0 items-center gap-3.5">
      <div
        className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#0b0414] sm:h-28 sm:w-28"
        style={{ border: `1.5px solid ${NEON}`, boxShadow: `0 0 14px ${NEON}40` }}
      >
        {value
          ? <img src={value} alt="Affiche du concours" className="h-full w-full object-cover" />
          : <ImagePlus className="h-6 w-6 text-[#ff9bd6]/70" aria-hidden="true" />}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-[13px] leading-snug text-muted-foreground">
          Affiche de la fiche épinglée{auto ? ' et de la publication' : ''} (carrée, comme le post Instagram).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className={`cursor-pointer ${busy || disabled ? 'pointer-events-none opacity-50' : ''}`}>
            <input type="file" accept="image/*" className="sr-only" onChange={onFile} disabled={busy || disabled} aria-label={value ? "Changer l'affiche" : 'Ajouter une affiche'} />
            <span className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-secondary/60 px-3 text-[13px] font-semibold text-foreground hover:bg-secondary">
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              {busy ? 'Envoi…' : value ? "Changer l'affiche" : 'Ajouter une affiche'}
            </span>
          </label>
          {value && !disabled && (
            <button type="button" onClick={() => onChange('')} className="min-h-10 px-1 text-xs text-muted-foreground hover:text-destructive">
              Retirer
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * `contest` : le concours (null = création). `nowMs` : heure du serveur. `onClose` : fermer la
 * création (seulement quand un concours terminé reste affiché à côté).
 */
export default function ContestSettings({ contest = null, nowMs, onClose = null }) {
  const queryClient = useQueryClient();
  const creating = !contest;
  const [initial, setInitial] = useState(() => (contest ? formOf(contest) : null));
  const [form, setForm] = useState(() => (contest ? formOf(contest) : emptyForm(nowMs)));
  const [error, setError] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);

  // Formulaire remis à neuf seulement quand le concours change (jamais à chaque relecture)
  const idRef = useRef(contest?.id || null);
  useEffect(() => {
    const id = contest?.id || null;
    if (id === idRef.current) return;
    idRef.current = id;
    const init = contest ? formOf(contest) : null;
    setInitial(init);
    setForm(init ? { ...init } : emptyForm(nowMs));
    setError('');
  }, [contest, nowMs]);

  const set = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setError('');
  };

  const status = contest?.status || 'open';
  const readOnly = !creating && status !== 'open';
  const lockDraw = !creating && drawLocked(contest, nowMs);
  // Concours commencé, publication en ligne : le début ne veut plus rien dire, il ne change plus
  const savedStart = msOf(contest?.starts_at);
  const lockStart = !creating && !!contest?.post_id && savedStart != null && Number.isFinite(nowMs) && savedStart <= nowMs;
  const dirty = creating || formChanged(form, initial);

  // Publications du salon (les plus récentes) pour lier une publication existante
  const wantPosts = form.post_mode === 'link' || !!contest?.post_id;
  const postsQ = useQuery({
    queryKey: ['contest-admin', 'salon-posts'],
    queryFn: () => fetchFeedPage({ filter: 'salon', limit: 30 }),
    enabled: wantPosts,
    staleTime: 60 * 1000,
    retry: 1,
  });
  const posts = useMemo(() => (Array.isArray(postsQ.data?.items) ? postsQ.data.items.filter((p) => p && p.id) : []), [postsQ.data]);
  const postsFailed = postsQ.isError && !postsQ.data;
  const linkedPost = contest?.post_id ? posts.find((p) => String(p.id) === String(contest.post_id)) || null : null;

  const mutation = useMutation({
    mutationFn: () => {
      if (creating) return createContest(createBody(form));
      const body = patchBody(form, initial);
      return body ? updateContest(contest.id, body) : Promise.resolve(null);
    },
    onSuccess: (res) => {
      const saved = res?.contest;
      if (saved && typeof saved === 'object') {
        const next = formOf(saved);
        idRef.current = saved.id || idRef.current;
        setInitial(next);
        setForm({ ...next });
      } else if (!creating) {
        setInitial({ ...form });
      }
      queryClient.invalidateQueries({ queryKey: CONTEST_KEY });
      toast.success(creating ? 'Concours créé' : res ? 'Réglages enregistrés' : 'Rien n’a changé');
      if (creating) onClose?.();
    },
    onError: (err) => {
      if (creating && isUncertainSend(err)) {
        // Réponse perdue : le concours a peut-être été créé ; la page le dira à la relecture
        queryClient.invalidateQueries({ queryKey: CONTEST_KEY });
        setError('Pas de connexion internet : le concours a peut-être déjà été créé. Rechargez la page avant de recommencer.');
        return;
      }
      setError(contestAdminError(err, creating ? 'Création impossible. Réessayez.' : 'Enregistrement impossible. Réessayez.', adminErrorMessage));
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => updateContest(contest.id, { status: 'cancelled' }),
    onSuccess: () => {
      toast.success('Concours annulé');
      setConfirmCancel(false);
      queryClient.invalidateQueries({ queryKey: CONTEST_KEY });
    },
    onError: (err) => {
      setConfirmCancel(false);
      toast.error(contestAdminError(err, 'Annulation impossible. Réessayez.', adminErrorMessage));
    },
  });

  const submit = (e) => {
    e.preventDefault();
    if (mutation.isPending || readOnly) return;
    const problem = checkForm(form, { nowMs, initial, lockDraw });
    if (problem) {
      setError(problem);
      return;
    }
    mutation.mutate();
  };

  const startMs = parisMs(form.start_day, form.start_time);
  const drawMs = parisMs(form.draw_day, form.draw_time);
  const today = parisKeyOf(nowMs);
  const disabled = readOnly || mutation.isPending;

  // État de la publication du concours dans News Gang
  let postStatus = null;
  if (contest?.post_id) {
    postStatus = (
      <p className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-[13px] text-foreground">
        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
        <span className="min-w-0">
          <span className="font-semibold">Publication en ligne</span>
          {linkedPost && <span className="block truncate text-xs text-muted-foreground">{postLabel(linkedPost)}</span>}
        </span>
      </p>
    );
  } else if (form.post_mode === 'auto' && startMs != null) {
    postStatus = (
      <p className="flex items-start gap-2 rounded-xl border border-border bg-secondary/40 px-3 py-2 text-[13px] text-foreground">
        <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0">
          {Number.isFinite(nowMs) && startMs <= nowMs
            ? (creating ? 'Publication dès la création du concours' : 'Publication imminente : le serveur la publie dans un instant')
            : `Publication prévue le ${dayAndClock(startMs)}`}
        </span>
      </p>
    );
  }

  return (
    <section aria-labelledby="concours-reglages" className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="concours-reglages" className="flex items-center gap-2 text-base font-bold text-foreground">
            <Settings2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            {creating ? 'Nouveau concours' : 'Réglages'}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {creating
              ? 'La fiche s’épingle en tête de News Gang. Une ❤️ sur sa publication = une participation.'
              : readOnly
                ? (status === 'done' ? 'Tirage fait : le concours ne se modifie plus.' : 'Concours annulé.')
                : 'Modifiable jusqu’au tirage ; l’heure du tirage, jusqu’à la notification.'}
          </p>
        </div>
        {onClose && (
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={mutation.isPending} className="shrink-0 text-muted-foreground">
            Fermer
          </Button>
        )}
      </div>

      <form onSubmit={submit} noValidate className="min-w-0" aria-label={creating ? 'Nouveau concours' : 'Réglages du concours'}>
        <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-4">
          <PosterField value={form.poster_url} onChange={(url) => set({ poster_url: url })} disabled={disabled} auto={form.post_mode === 'auto'} />

          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            <Field id="concours-titre" label="Titre">
              <Input id="concours-titre" value={form.title} maxLength={TITLE_MAX} onChange={(e) => set({ title: e.target.value })} className={INPUT} autoComplete="off" />
            </Field>
            <Field id="concours-lot" label="Lot">
              <Input id="concours-lot" value={form.prize} maxLength={PRIZE_MAX} onChange={(e) => set({ prize: e.target.value })} className={INPUT} autoComplete="off" />
            </Field>
          </div>

          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-foreground/85">
              <Newspaper className="h-3.5 w-3.5" aria-hidden="true" /> Publication dans News Gang
            </legend>
            {[
              { key: 'auto', label: 'Publier automatiquement au début du concours', hint: 'Le serveur publie l’affiche et le texte du concours au nom du salon.' },
              { key: 'link', label: 'Lier une publication existante', hint: 'Une publication du salon déjà dans News Gang. Seules les réactions posées à partir du début du concours comptent.' },
            ].map((opt) => (
              <label
                key={opt.key}
                className={`flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                  form.post_mode === opt.key ? 'border-primary bg-primary/10' : 'border-border bg-secondary/30 hover:bg-secondary/50'
                }`}
              >
                <input
                  type="radio"
                  name="concours-publication"
                  value={opt.key}
                  checked={form.post_mode === opt.key}
                  onChange={() => set({ post_mode: opt.key })}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-foreground">{opt.label}</span>
                  <span className="block text-[11px] leading-snug text-muted-foreground">{opt.hint}</span>
                </span>
              </label>
            ))}

            {form.post_mode === 'link' && (
              postsFailed || (postsQ.isSuccess && posts.length === 0) ? (
                <Field
                  id="concours-publication-id"
                  label="Identifiant de la publication"
                  hint={postsFailed ? 'La liste des publications du salon ne s’est pas chargée : collez l’identifiant de la publication.' : 'Aucune publication du salon dans News Gang : collez un identifiant.'}
                >
                  <Input id="concours-publication-id" value={form.post_id} onChange={(e) => set({ post_id: e.target.value.trim() })} className={INPUT} autoComplete="off" />
                </Field>
              ) : (
                <Field id="concours-publication" label="Publication liée" hint="Les 30 publications du salon les plus récentes.">
                  <select
                    id="concours-publication"
                    value={form.post_id}
                    onChange={(e) => set({ post_id: e.target.value })}
                    className={`${INPUT} w-full truncate border px-3 text-foreground`}
                    disabled={disabled || postsQ.isPending}
                  >
                    <option value="">{postsQ.isPending ? 'Chargement des publications…' : 'Choisissez une publication…'}</option>
                    {form.post_id && !posts.some((p) => String(p.id) === form.post_id) && (
                      <option value={form.post_id}>Publication liée actuelle</option>
                    )}
                    {posts.map((p) => <option key={p.id} value={String(p.id)}>{postLabel(p)}</option>)}
                  </select>
                </Field>
              )
            )}
            {postStatus}
          </fieldset>

          <fieldset disabled={disabled || lockStart} className="grid min-w-0 grid-cols-2 gap-2.5">
            <legend className="col-span-2 mb-1.5 text-xs font-semibold text-foreground/85">Début du concours (publication dans News Gang)</legend>
            <Field id="concours-debut-jour" label="Jour du début">
              <Input id="concours-debut-jour" type="date" value={form.start_day} onChange={(e) => set({ start_day: e.target.value })} className={INPUT} />
            </Field>
            <Field id="concours-debut-heure" label="Heure du début">
              <Input id="concours-debut-heure" type="time" step={300} value={form.start_time} onChange={(e) => set({ start_time: e.target.value })} className={INPUT} />
            </Field>
            {lockStart && (
              <p className="col-span-2 text-[11px] leading-snug text-muted-foreground">Concours commencé le {dayAndClock(savedStart)} : le début ne change plus.</p>
            )}
          </fieldset>

          <fieldset disabled={disabled || lockDraw} className="grid min-w-0 grid-cols-2 gap-2.5">
            <legend className="col-span-2 mb-1.5 text-xs font-semibold text-foreground/85">Tirage en direct</legend>
            <Field id="concours-tirage-jour" label="Jour du tirage">
              <Input id="concours-tirage-jour" type="date" min={today || undefined} value={form.draw_day} onChange={(e) => set({ draw_day: e.target.value })} className={INPUT} />
            </Field>
            <Field id="concours-tirage-heure" label="Heure du tirage">
              <Input
                id="concours-tirage-heure"
                type="time"
                min={DRAW_MIN}
                max={DRAW_MAX}
                step={300}
                value={form.draw_time}
                onChange={(e) => set({ draw_time: e.target.value })}
                className={`${INPUT} font-semibold`}
              />
            </Field>
            <p className="col-span-2 text-[11px] leading-snug text-muted-foreground">
              {lockDraw
                ? 'La notification est partie : l’heure du tirage ne change plus.'
                : `Heure de Paris, entre ${DRAW_MIN} et ${DRAW_MAX} : la vérification en direct finit avant 21:00. Notification aux participants 5 min avant${drawMs != null ? ` (à ${notifyClockOf(drawMs)})` : ''}, puis tirage automatique à l’heure pile.`}
            </p>
          </fieldset>

          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
            <Field id="concours-instagram" label="Compte Instagram du salon">
              <div className="relative min-w-0">
                <Instagram className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input id="concours-instagram" value={form.instagram_handle} onChange={(e) => set({ instagram_handle: e.target.value })} className={`${INPUT} w-full pl-9`} autoComplete="off" autoCapitalize="none" placeholder="dhomebarber_74" />
              </div>
            </Field>
            <Field id="concours-identifications" label="Identifications minimum">
              <Input
                id="concours-identifications"
                type="number"
                inputMode="numeric"
                min={0}
                max={TAGS_MAX}
                value={form.min_tags}
                onChange={(e) => set({ min_tags: e.target.value })}
                className={`${INPUT} sm:w-36`}
              />
            </Field>
          </div>

          <Field id="concours-post-instagram" label="Lien du post Instagram du concours (facultatif)" hint="Sert à vérifier les identifications pendant le tirage.">
            <Input
              id="concours-post-instagram"
              type="url"
              inputMode="url"
              value={form.instagram_post_url}
              onChange={(e) => set({ instagram_post_url: e.target.value })}
              className={INPUT}
              autoComplete="off"
              autoCapitalize="none"
              placeholder="https://www.instagram.com/p/…"
            />
          </Field>
        </fieldset>

        {error && (
          <p role="alert" className="mt-4 break-words rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-500">
            {error}
          </p>
        )}

        {!readOnly && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={mutation.isPending || !dirty} className="min-h-11 flex-1 rounded-xl font-semibold sm:flex-none sm:px-6">
              {mutation.isPending ? 'Enregistrement…' : creating ? 'Créer le concours' : 'Enregistrer'}
            </Button>
            {!creating && dirty && (
              <Button
                type="button"
                variant="ghost"
                disabled={mutation.isPending}
                onClick={() => { setForm({ ...initial }); setError(''); }}
                className="min-h-11 rounded-xl text-muted-foreground"
              >
                Annuler les modifications
              </Button>
            )}
          </div>
        )}
      </form>

      {!creating && status === 'open' && (
        <div className="mt-5 border-t border-border pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmCancel(true)}
            disabled={cancelMutation.isPending}
            className="min-h-11 rounded-xl border-red-500/30 text-red-500 hover:bg-red-500/10 hover:text-red-500"
          >
            <XCircle className="mr-1.5 h-4 w-4" aria-hidden="true" /> Annuler le concours
          </Button>
        </div>
      )}

      <AlertDialog open={confirmCancel} onOpenChange={(open) => { if (!open && !cancelMutation.isPending) setConfirmCancel(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annuler le concours ?</AlertDialogTitle>
            <AlertDialogDescription>
              La fiche disparaît de News Gang et aucun tirage n’aura lieu. La publication du fil reste en ligne
              comme une publication normale. C’est définitif.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelMutation.isPending}>Garder le concours</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); cancelMutation.mutate(); }}
              disabled={cancelMutation.isPending}
              className="bg-red-600 hover:bg-red-700"
            >
              {cancelMutation.isPending ? 'Annulation…' : 'Annuler le concours'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
