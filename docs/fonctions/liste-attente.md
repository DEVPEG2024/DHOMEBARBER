# Liste d'attente par barber : contrat

Demande du propriétaire (30 déc. 2026) : quand le prochain rendez-vous d'un barber est loin (« le 8 janvier »), le client
s'inscrit sur une liste d'attente. Dès qu'une place se libère chez **ce barber** (annulation, déplacement, Last Minute…), les
inscrits reçoivent une notification ; **le premier qui confirme a le rendez-vous**.

## 1. Règles

- Une inscription = un client, **un barber précis**, des prestations (donc une durée) et une fenêtre de jours
  `from_date` → `until_date` (incluses, heure de Paris). L'app propose deux fenêtres : « avant le prochain créneau »
  (aujourd'hui → veille du premier jour qui a de la place, ou 30 jours s'il n'y en a aucun de chargé) et « ce jour-là » (un jour complet touché dans la bande).
- **Tous les inscrits concernés sont prévenus en même temps**, sans ordre ni place réservée. La notification ouvre la
  réservation avec barber, prestations, jour et heure déjà choisis ; le rendez-vous est au premier « Confirmer ». Aucun second
  chemin de réservation : c'est la création normale, sous le verrou par barber et par jour, le second reçoit le 409 habituel.
- La place libérée reste réservable par tout le monde (rien n'est bloqué pour la liste).
- Celui qui n'a pas eu la place **reste inscrit**. L'inscription s'arrête quand le client réserve chez ce barber un jour de la fenêtre,
  quand le salon lui prend un rendez-vous chez ce barber un jour de la fenêtre (abonnement compris), quand il se retire, ou quand la
  fenêtre est passée.
- Un client n'est jamais prévenu de la place qu'il vient de libérer lui-même (annulation ou déplacement).
- Une place n'est annoncée que si elle est **vraiment réservable** pour la durée de l'inscrit (mêmes règles que `analyzeDay` /
  `assertSlotAvailable` : horaires, congés, chevauchements, privatisations, grille des demi-heures) et commence dans plus de 30 min.
- « Libérée » = réservable maintenant alors qu'elle ne l'était pas au passage d'avant. Les heures déjà libres à l'inscription ne sont
  jamais annoncées. Un créneau repris puis libéré de nouveau est annoncé de nouveau.
- **Jamais de push entre 21:00 et 08:00** : le passage est sauté la nuit ; à 08:00, ce qui est libéré et encore libre est annoncé.
- Un push au plus par compte et par passage, 6 par jour et par compte. Durée de vie périssable (`PERISHABLE_TTL_SECONDS`).
- 5 inscriptions actives par compte. Jamais un compte de l'équipe. Barber actif et visible seulement (compte testeur : aussi les fiches cachées).

## 2. Base (auto-migration de `server.js`)

`waitlist_entries` : `id` uuid, `client_email` (minuscules, toujours lu dans le jeton), `employee_id`, `service_ids` jsonb,
`duration` entier (relue au catalogue), `from_date` / `until_date` **texte** `AAAA-MM-JJ`, `status` (`active`, `booked`, `left`, `expired`),
`known_slots` jsonb (`["2027-01-02|14:00", …]` : heures libres au dernier passage), `last_slot` jsonb (`{ date, time, notified_at }`), `notified_today` + `notified_day`
(ou un compteur par compte), `created_at`, `ended_at`. Index partiel sur `status = 'active'`. Lignes terminées purgées après 30 jours.
Effacées à la suppression du compte (par le client **et** par l'admin).

## 3. Routes (`/api/apps/:appId/waitlist`, client connecté)

| Route | Corps | Réponse |
|---|---|---|
| `GET /waitlist/mine` | | `{ entries: [Entry] }` : actives seulement, la plus récente d'abord |
| `POST /waitlist` | `{ employee_id, service_ids: [], from_date, until_date }` | 201 `{ entry }` ; même barber, prestations et fenêtre déjà actives : 200 `{ entry, duplicate: true }` |
| `DELETE /waitlist/:id` | | `{ ok: true }`, aussi si elle est déjà terminée ; celle d'un autre : 404 |
| `GET /waitlist/admin` (admin seul, lecture) | | `{ active: [AdminEntry], ended: [AdminEntry] }` : en cours, la plus ancienne d'abord (500) ; terminées depuis moins de 30 jours, la plus récente d'abord (200) |

`Entry` = `{ id, employee_id, employee_name, service_ids, duration, from_date, until_date, created_at, last_slot }`.

`AdminEntry` = `Entry` + `{ status, ended_at, client_name, client_phone, client_email, service_names }` (nom et téléphone relus dans `users`, `null` si absents).

Refus (message en français au vouvoiement, `code`) : 400 `invalid` (date passée, fenêtre à l'envers ou de plus de 93 jours, 1 à 10 prestations
actives, barber inconnu), 403 `staff_account`, 409 `waitlist_limit`, 404 `disabled` (`WAITLIST=off`). Quota d'écriture par compte : 20 / h.

`known_slots` est calculé **à l'inscription**, dans la même requête.

## 4. Passage (toutes les minutes, 08:00–21:00 Paris, `pg_try_advisory_xact_lock`)

1. Fenêtres passées → `expired`. Aucune inscription active : fin, aucune autre requête.
2. Par barber ayant des inscrits : lignes de ses jours, congés, privatisations, une seule fois ; heures libres par inscription selon sa durée.
3. Nouvelles = libres − `known_slots`. `known_slots` = libres (écrit **avant** l'envoi).
4. Push sur la **première** heure nouvelle de l'inscription, au tutoiement :
   - titre : `Une place se libère avec Kevin ⚡`
   - texte : `Vendredi 2 janvier à 14:00. Le premier qui confirme a le rendez-vous !`
   - lien : `/booking?barber=<id>&services=<id,id>&date=AAAA-MM-JJ&time=HH:MM&liste=1` (les apps d'avant ce changement ouvrent la même réservation préremplie).
5. Un envoi manqué ou un compte sans abonnement push ne bloque pas les autres.

À la création d'un rendez-vous par un client (déplacement compris) : ses inscriptions actives chez ce barber dont la fenêtre contient ce jour passent en `booked`,
après le COMMIT ; un échec ici ne fait jamais échouer la réservation.

## 5. Drapeau

`features.waitlist` (paramètres publics) : vrai si la table existe et que `WAITLIST` n'est pas `off`. Faux ou illisible : l'app ne montre rien de la liste.

## 6. App

- `src/lib/waitlist.js` (drapeau, lectures, écritures, règles d'affichage pures), `src/components/booking/WaitlistCard.jsx`.
- Écran Créneau, barber précis choisi, jamais pendant un déplacement ni pour un compte de l'équipe : carte sous « Prochaines disponibilités »
  quand le premier jour libre est **après demain ou plus tard** (ou aucun) ; bouton « Me prévenir » sous un jour `full` ou `duration`.
- La réservation demande déjà un compte (`RequireAuth`) : un lien de notification ouvert sans session passe par la connexion, puis revient.
- Lien `liste=1` : va droit à « Confirmer » si l'heure est encore libre ; sinon « Cette place vient d'être prise », l'inscription continue.
  Le client qui a déjà un rendez-vous à venir chez ce barber se voit proposer de le **déplacer** au lieu d'en avoir deux.
- Mes rendez-vous : ses inscriptions en cours, avec « Me retirer ».

## 7. Admin (1er janv. 2027)

Demande du propriétaire : « dans l'espace admin une section dédiée aux personnes qui sont en liste d'attente ».

- `/admin/waitlist` (`src/pages/admin/AdminWaitlist.jsx`), entrée « Liste d'attente » sous l'Agenda IA, **admin seul** : elle montre
  le téléphone des clients. Onglets « En attente » et « Terminées » (RDV pris, retiré, date passée), filtre par barber, bouton d'appel.
- **Lecture seule** : le salon ne valide ni n'attribue rien ici, la place reste au premier qui confirme.
- Drapeau `features.waitlistAdmin` (vrai quand `features.waitlist` l'est, absent des serveurs d'avant) : sans lui, pas d'entrée de menu.
- Tests : `e2e/liste-attente-admin.spec.js`, `test/test-waitlist.js` (serveur).
