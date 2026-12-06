# Jeu concours : contrat (6 déc. 2026)

Écrit **avant le code**, par le chef de chantier. Serveur (`dhomebarber-api`) et app s'y tiennent mot pour mot : noms de routes, de champs, de codes d'erreur. Planche validée : https://claude.ai/artifact/KwWnS8hZhxjUsioxvBjzx4 (variante retenue : **le défilé des profils**, « on va faire le défilé des profils », 6 déc. 2026). Règlement public : `public/concours.html` (https://dhomebarber.fr/concours).

## 1. Ce que c'est

- Un concours Instagram du salon. Lot du premier : maillot exclusif « Vice City #6 », édition limitée. 4 conditions : s'abonner au compte Instagram du salon, identifier au moins 3 personnes sous le post Instagram, télécharger l'app, **réagir (❤️) à la publication du concours dans News Gang**.
- **Participation = une réaction sur la publication du fil liée au concours** (`contests.post_id`, table `post_likes`, toute réaction compte). C'est la source de vérité : une réaction posée par une app ancienne, par le fil v2 ou par la fiche du concours compte pareil. La publication liée est soit une publication existante choisie par l'admin, soit **publiée par le serveur à `starts_at`** (`auto_post`, ajout du 6 déc. 2026 à 23 h 35 : la publication de 0 h prévue par script a été annulée par le propriétaire, qui change le contenu).
- La fiche du concours ajoute : un **numéro de ticket** (1, 2, 3… dans l'ordre d'arrivée, jamais réattribué), le **pseudo Instagram** (pour la vérification), l'acceptation du règlement.
- **Tirage en direct** à l'heure choisie par l'admin (jour par défaut : jeudi 24 déc. 2026). Notification à tous les participants **5 min avant** ; à l'heure, le serveur tire le gagnant ; toutes les apps jouent **le défilé des profils** qui s'arrête sur lui ; l'admin vérifie en direct l'abonnement et les 3 identifications (coches vues par tous) ; « Conforme » → gagnant confirmé ; « Retirer » → nouveau tirage, en direct.
- Gagnant affiché **prénom + initiale du nom** (« Mehdi B. »), jamais le nom complet, l'email ni le pseudo Instagram. Les cartes du défilé : photo de profil (ou initiales) + numéro de ticket, **jamais le nom**.

## 2. Règles (invariants)

- **Le serveur choisit**, `crypto.randomInt`, parmi les participations valables, **avant** l'animation ; l'app ne fait que montrer. Toutes les apps s'arrêtent sur la même carte, à la même seconde (heure du serveur : `server_now`, jamais l'horloge du téléphone seule).
- Participation valable (« éligible ») : une ligne `contest_entries` du concours **et** une réaction du même compte encore présente sur `post_id` **et** compte existant de rôle `user` **et** pas écartée par l'admin (`excluded_at`) **et** pas déjà tirée dans un tour retiré **et** email hors de la liste `CONTEST_EXCLUDED_EMAILS` (`reviewer@dhomebarber.fr`, `reviewer2@dhomebarber.fr`, `snap.review@dhomebarber.fr`) et hors `qa.%@dhomebarber.fr`.
- **L'équipe ne participe pas** (admin, barber) : `POST …/enter` → 403 `staff_account` ; leurs réactions ne créent jamais de ticket.
- Heure du tirage : heure de Paris entre **08:05 et 21:00** (la notification part 5 min avant et jamais de push 21:00–08:00) ; modifiable tant que la notification n'est pas partie (`notified_at` NULL et `now < draw_at − 5 min`), sinon 409 `too_late`.
- Notification : drapeau `notified_at` posé **avant** l'envoi (`UPDATE … WHERE notified_at IS NULL RETURNING`) ; jamais deux fois ; jamais la nuit ; seulement aux participants éligibles ; lien `/feed?concours=direct` (les apps sans la page `/concours/direct` ouvrent le fil, qui existe partout) ; durée de vie 15 min.
- **Pseudo Instagram = donnée nouvelle** : jamais renvoyé à un autre client (seulement à son auteur et à l'admin) ; effacé avec le compte (suppression par le client ou par l'admin) ; effacé de tous les participants **30 jours après le tirage** (`purged_at`). Mis à jour : `public/privacy.html`, étiquettes de confidentialité App Store et Play (au prochain envoi aux stores).
- Photos du défilé : `users.photo_url` (déjà publique dans le fil) ou initiales ; consentement écrit dans la fenêtre de participation et le règlement.
- Apple 5.3.2 : règlement **dans l'app** (`/concours/reglement`) avec la mention « Apple, Google et Instagram ne sont ni organisateurs ni partenaires ». Apple 2.5.19 : dans les apps, la fiche et le direct ne s'affichent que pour un **build natif ≥ minimum** donné par le serveur (`features.contestNative`), voir section 5.
- Coupure d'urgence `CONTEST=off` (Heroku, casse indifférente) : routes 404 `{ code: 'disabled' }`, `features.contest` faux ; l'app ne montre plus rien du concours (la publication du fil reste visible comme une publication normale).

## 3. Base (auto-migrations de `server.js`)

```sql
CREATE TABLE IF NOT EXISTS contests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,                         -- « Maillot Vice City #6 » (≤ 80)
  prize TEXT NOT NULL,                         -- « Maillot exclusif Vice City #6 · édition limitée » (≤ 160)
  poster_url TEXT,                             -- média de l'app (profilePhotoOrNull) → jobs/mediaCleanup.js
  post_id UUID REFERENCES posts(id) ON DELETE SET NULL,  -- publication dont les réactions = participations
  auto_post BOOLEAN NOT NULL DEFAULT false,    -- vrai : le serveur publie la publication du concours à starts_at
  instagram_handle TEXT NOT NULL,              -- compte du salon, sans @, [a-z0-9._]{1,30}
  instagram_post_url TEXT,                     -- https://www.instagram.com/… (facultatif)
  min_tags SMALLINT NOT NULL DEFAULT 3,        -- 0..20
  starts_at TIMESTAMPTZ NOT NULL,
  draw_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',         -- 'open' | 'done' | 'cancelled'
  notified_at TIMESTAMPTZ,
  winner_draw_id UUID,
  purged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS contest_entries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  contest_id UUID NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,                    -- minuscules (même valeur que post_likes.user_email, comparée en LOWER)
  ticket INTEGER NOT NULL,
  instagram TEXT,                              -- pseudo du participant, sans @, minuscules
  rules_accepted_at TIMESTAMPTZ,
  excluded_at TIMESTAMPTZ,
  excluded_reason TEXT,                        -- ≤ 200
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (contest_id, user_email),
  UNIQUE (contest_id, ticket)
);
CREATE TABLE IF NOT EXISTS contest_draws (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  contest_id UUID NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  round SMALLINT NOT NULL,
  entry_id UUID REFERENCES contest_entries(id) ON DELETE SET NULL,
  ticket INTEGER NOT NULL,
  winner_name TEXT NOT NULL,                   -- « Mehdi B. », figé au tirage
  winner_initials TEXT NOT NULL,               -- « MB »
  winner_photo_url TEXT,
  drawn_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reveal_at TIMESTAMPTZ NOT NULL,              -- drawn_at + SPIN_MS (9 s) : la carte s'arrête
  check_follow BOOLEAN,
  check_tags BOOLEAN,
  status TEXT NOT NULL DEFAULT 'checking',     -- 'checking' | 'confirmed' | 'rejected'
  decided_at TIMESTAMPTZ,
  reject_reason TEXT,                          -- ≤ 200
  UNIQUE (contest_id, round)
);
```
Index : `contest_entries (contest_id, ticket)` (par l'unicité), `contest_draws (contest_id, round)`, `contests (status, draw_at)`. `EXPLAIN` de chaque requête nouvelle en `READ ONLY` sur la base de production avant le déploiement.

## 4. Routes (base `/api/apps/:appId/contests`, `lib/contests.js` + `routes/contests.js`)

Toutes : 404 `{ code: 'disabled' }` avec `CONTEST=off` ; id mal formé → 400 ; messages d'erreur en français (`{ error, code }`). Dates en ISO UTC. Chaque réponse porte `server_now` (ISO).

### Côté participant

**`GET /contests/current`** (`optionalAuth`) : le concours à montrer, ou `{ contest: null, server_now }`. Concours montré (seulement si `now ≥ starts_at` et `post_id` non NULL) : le plus récent dont `status = 'open'`, ou `status = 'done'` et tirage il y a moins de 7 jours. Jamais `cancelled`.
```json
{ "server_now": "…",
  "contest": {
    "id": "uuid", "title": "Maillot Vice City #6", "prize": "Maillot exclusif Vice City #6 · édition limitée",
    "poster_url": "https://…/api/media/…", "post_id": "uuid",
    "instagram_handle": "dhomebarber_74", "instagram_url": "https://www.instagram.com/dhomebarber_74",
    "instagram_post_url": null, "min_tags": 3,
    "starts_at": "…", "draw_at": "…", "status": "open",
    "phase": "open",          // 'open' (avant draw_at − 5 min) | 'soon' (5 dernières minutes) | 'live' (draw_at passé, pas fini) | 'done'
    "participants": 214,      // éligibles
    "likes": 230,             // réactions sur la publication (toutes)
    "winner": null,           // phase 'done' : { "ticket": 215, "name": "Mehdi B." }
    "me": null                // non connecté ; sinon :
    // { "entered": true, "ticket": 215, "instagram": "mehdi.dhb", "liked": true, "rules_accepted": true,
    //   "excluded": false, "staff": false, "winner": false }
  } }
```
`me.entered` = une ligne `contest_entries` existe ; un compte qui a réagi sans ligne (app ancienne, fil) en reçoit une à cette lecture (ticket attribué), `instagram` NULL : la fiche lui demande alors son pseudo. `me.staff` vrai pour admin et barber (jamais de ticket).

**`POST /contests/:id/enter`** (`requireAuth`, 10 / min par compte) corps `{ "instagram": "@Mehdi.DHB", "accept_rules": true }` :
- pseudo ramené à `mehdi.dhb` (retire `@`, `https://instagram.com/…`, espaces ; minuscules) ; invalide (hors `[a-z0-9._]{1,30}`) → 400 `bad_instagram` ; `accept_rules !== true` → 400 `rules_required` ;
- staff → 403 `staff_account` ; concours absent / pas `open` / `now ≥ draw_at` → 409 `closed` ;
- effet, en une transaction (verrou `pg_advisory_xact_lock(hashtext('contest-entries:' || id))`) : réaction ❤️ posée sur `post_id` si le compte n'en a aucune (une réaction existante est gardée telle quelle), ligne `contest_entries` créée (ticket = max + 1) ou mise à jour (pseudo, `rules_accepted_at`) ; activité du fil comme `POST /feed/:id/react` (en tâche de fond, jamais bloquante) ;
- réponse `{ server_now, me: {…}, participants, likes }`. Renvoyer la même chose = même réponse (idempotent). Sert aussi à **changer de pseudo** avant le tirage.

**`GET /contests/:id/live`** (`optionalAuth`, réponse commune mise en cache 1 s en mémoire, `me` ajouté par lecteur) :
```json
{ "server_now": "…",
  "contest": { "id", "title", "prize", "poster_url", "draw_at", "status", "phase", "notified_at" },
  "participants": 214,
  "viewers": 138,              // comptes ou visiteurs distincts ayant lu cette route dans les 20 dernières secondes
  "band": [ { "ticket": 12, "initials": "SK", "photo_url": null }, … ],   // 40 participations éligibles au hasard (rafraîchi chaque minute), jamais de nom
  "round": null,               // ou le dernier tour :
  // { "id", "round": 1, "ticket": 215, "name": "Mehdi B.", "initials": "MB", "photo_url": "…|null",
  //   "drawn_at", "reveal_at", "status": "checking", "checks": { "follow": true|false|null, "tags": null },
  //   "reject_reason": null }
  "rounds": [ { "round": 1, "ticket": 87, "status": "rejected" } ],      // tours précédents, sans nom
  "me": null                   // ou { "entered", "ticket", "winner" }
}
```
Avant `reveal_at`, seul `round.name` vaut `null` (le nom n'arrive qu'à l'arrêt du défilé) ; `ticket`, `initials` et `photo_url` sont donnés dès le tirage, pour que l'animation sache où s'arrêter et que la carte du gagnant ressemble aux autres (une silhouette seule dans la bande trahissait le gagnant avant l'arrêt : retour du 7 déc. 2026). `viewers` : `Map` en mémoire clé = id du compte ou empreinte de l'IP, purgée à chaque lecture.

### Côté admin (`requireAdmin`, jamais un barber)

- **`GET /contests/admin`** → `{ server_now, contests: [ { …champs de la table…, participants, likes, entries_total, without_instagram, round } ] }` (plus récent d'abord).
- **`POST /contests`** corps `{ title, prize, poster_url, post_id | auto_post, instagram_handle, instagram_post_url, min_tags, starts_at, draw_at }` → 201 `{ contest }`. `post_id` doit être une publication existante (404 `post_not_found`) ; ou `auto_post: true` sans `post_id` (publication par le serveur à `starts_at`). `draw_at` : futur et entre 08:05 et 21:00 heure de Paris (400 `bad_draw_time`).
- **`PATCH /contests/:id`** mêmes champs + `status` (`open` | `cancelled`) ; `draw_at` changé après la notification → 409 `too_late` ; concours `done` → 409 `done`.
- **`GET /contests/:id/entries`** → `{ server_now, total, eligible, entries: [ { id, ticket, name, email, instagram, instagram_url, liked, eligible, excluded, excluded_reason, drawn_round, created_at } ] }` trié par ticket. `name` = nom complet du compte (l'admin le voit).
- **`PATCH /contests/:id/entries/:entryId`** `{ excluded: bool, reason? }` → `{ entry }` ; pas pendant un tour `checking` qui la vise (409 `in_check`).
- **`POST /contests/:id/draw`** : tire un tour **maintenant** (secours si l'horloge du serveur n'a pas tiré, ou admin qui avance l'heure) : seulement si `status = 'open'`, aucun tour `checking`, `now ≥ draw_at − 5 min` (sinon 409 `too_early`) ; aucune participation éligible → 409 `no_entries`. Réponse : la vue `live` (sans `me`).
- **`PATCH /contests/:id/draws/:drawId`** `{ check_follow?, check_tags? }` (booléens) → vue `live` ; tour pas `checking` → 409 `decided`.
- **`POST /contests/:id/draws/:drawId/confirm`** : exige `check_follow` et `check_tags` vrais (400 `checks_required`) ; tour `confirmed`, `contests.status = 'done'`, `winner_draw_id` ; push au gagnant (« Tu as gagné le maillot Vice City #6 ! 🏆 », lien `/feed?concours=direct`) et aux autres participants (« Le gagnant est Mehdi B. »), jamais la nuit. → vue `live`.
- **`POST /contests/:id/draws/:drawId/reject`** `{ reason }` (≤ 200, facultatif) : tour `rejected`, puis **nouveau tour tiré dans la même transaction** parmi les éligibles restants (aucun → contest reste `open`, `round` = le tour retiré). → vue `live`.

### Horloge du concours (`startContestTicker`, toutes les 10 s, `pg_try_advisory_xact_lock`)

0. Concours `open`, `auto_post`, `post_id` NULL, `now ≥ starts_at` : publication du salon créée (affiche + texte écrit par le serveur : titre, lot, 4 conditions, date du tirage, mention Apple / Google / Instagram, lien du règlement) et liée, dans la même transaction, une seule fois.
1. Concours `open` : synchronise les tickets (réactions sans ligne → lignes, ordre des réactions `post_likes.created_at`, staff et comptes exclus ignorés), au plus une fois par minute.
2. `now ≥ draw_at − 5 min`, `notified_at` NULL, `now < draw_at + 30 min`, hors 21:00–08:00 : pose `notified_at`, puis push à chaque participant éligible : titre « Le tirage commence dans 5 min ! », texte « Ta participation N° 0215 est dans le défilé. Viens regarder en direct. », lien `/feed?concours=direct`, durée de vie 900 s ; 5 envois en parallèle au plus.
3. `now ≥ draw_at`, `status = 'open'`, aucun tour : tire le tour 1 (`reveal_at = drawn_at + 9 s`). Aucune participation éligible : rien (l'admin voit « aucun participant »).
4. Concours `done` depuis 30 jours (date du tour confirmé) et `purged_at` NULL : `instagram = NULL` sur ses lignes, `purged_at = now`.

### Comptes supprimés

`routes/auth.js` (client par lui-même, client par l'admin) : lignes `contest_entries` du compte effacées (un tour qui la visait garde `winner_name` en « Prénom I. » : `entry_id` passe à NULL). Test dans le harnais.

## 5. Drapeaux (`GET public-settings`)

```json
"features": {
  "contest": true,                                  // faux avec CONTEST=off
  "contestNative": { "ios": 23, "android": 24 }     // build natif minimum qui montre le concours ; CONTEST_NATIVE_IOS / CONTEST_NATIVE_ANDROID (0 = toutes les apps)
}
```
App : sur le site, concours montré si `features.contest === true`. Dans une app : en plus, `App.getInfo().build` (nombre) ≥ minimum de sa plateforme. Absent / panne : **rien du concours** (la publication du fil reste visible normalement : la participation par ❤️ marche partout). Après l'approbation des builds iOS 23 et Android 24 (décrits aux stores), poser `CONTEST_NATIVE_IOS=22` et `CONTEST_NATIVE_ANDROID=23` (ou 0).

## 6. App (frontend)

### Fondations (chef) : `src/lib/contest.js`
- `CONTEST_KEY = ['contest']`, `CONTEST_CURRENT_KEY = ['contest','current']`, `contestLiveKey(id) = ['contest','live',id]`, `CONTEST_ADMIN_KEY = ['contest','admin']`, `contestEntriesKey(id)`.
- `useContestFeature()` → `{ enabled: bool, ready: bool }` (drapeau + build natif ; jamais vrai sur une panne).
- `useCurrentContest()` → requête `GET /contests/current` (seulement si `enabled`), relue toutes les 30 s, et toutes les 5 s en phase `soon` / `live`.
- `useContestLive(id, { enabled })` → `GET /contests/:id/live`, relue toutes les 1,5 s tant que la page est visible.
- `serverClock(serverNowIso)` → décalage ; `useServerNow(offsetMs)` → horloge qui avance chaque seconde.
- Envois : `enterContest(id, { instagram, accept_rules })`, admin : `listContestsAdmin()`, `createContest(body)`, `updateContest(id, body)`, `listContestEntries(id)`, `updateContestEntry(id, entryId, body)`, `drawContest(id)`, `checkContestDraw(id, drawId, body)`, `confirmContestDraw(id, drawId)`, `rejectContestDraw(id, drawId, body)`.
- Utilitaires purs : `normalizeInstagram(raw)` (même règle que le serveur), `contestPhase(contest, nowMs)`, `formatTicket(n)` → « N° 0215 », `formatDrawDate(iso)` → « jeu. 24 déc. à 18 h » (heure de Paris), `countdownParts(ms)`.
- `CONTEST_RULES_PATH = '/concours/reglement'`, `CONTEST_LIVE_PATH = '/concours/direct'`, `CONTEST_PUBLIC_RULES_URL = 'https://dhomebarber.fr/concours'`.

### Fiche épinglée (agent « client »)
- En tête de News Gang (`src/pages/Feed.jsx`, juste sous l'en-tête, avant les filtres), seulement si `useContestFeature().enabled` et un concours courant : DA de l'affiche (nuit `#0b0414`, néon rose `#ff4fbd` / `#ff2aa1`, violet `#a855f7`, or `#ffd36b`, Kaushan Script + Barlow Condensed italique 800). Affiche en grand (carrée), puce « Épinglé · jeu concours », compte à rebours jusqu'au tirage (heure du serveur), lot, les 4 conditions (Instagram « Ouvrir », 3 identifications « Le post » si `instagram_post_url`, app « Fait », réaction), gros bouton « LIKE POUR PARTICIPER », compteur de participants, lien « Règlement ».
- La publication liée (`post_id`) n'est **plus affichée dans la liste** du fil quand la fiche est là (doublon) ; elle reste dans le fil des apps sans la fiche.
- Bouton → fenêtre « Presque fini ! » (`.kb-sheet`, croix, `useAndroidBack`) : pseudo Instagram, rappel des conditions, case règlement (lien `/concours/reglement`), mention photos du défilé, « Valider ma participation » → `enterContest` → ticket « N° 0215 » + pluie de cœurs néon (réduite si `useReducedMotion`).
- Déjà participant : ticket (numéro, @pseudo, date du tirage), « Modifier mon pseudo », « Inviter des potes » (partage de `https://dhomebarber.fr/app`, `@capacitor/share` dans les apps). Réagi sans pseudo : bandeau « Ajoute ton @Instagram pour valider ta participation ».
- Staff : fiche visible, bouton remplacé par « L'équipe du salon ne participe pas ».
- Phase `soon` / `live` : la fiche passe en « EN DIRECT » et le bouton devient « Regarder le tirage » → `/concours/direct`. Phase `done` : gagnant (« Mehdi B. · N° 0215 ») et, pour lui, « C'est toi ! ».
- `/feed?concours=direct` → `navigate('/concours/direct', { replace: true })` si le concours est montré.
- Page `/concours/reglement` (`src/pages/ContestRules.jsx`) : le règlement (même texte que `public/concours.html`, champs du concours), croix de retour.

### Direct : le défilé des profils (agent « direct »)
- Page plein écran `/concours/direct` (`src/pages/ContestLive.jsx`, hors des mises en page comme le Snake, compte connecté), DA néon, fond = affiche floutée.
- États : **attente** (compte à rebours, bande à l'arrêt sous le repère néon, ma carte entourée de blanc, « 487 participants », « X regardent ») ; **défilé** (de `drawn_at` à `reveal_at` : la bande file puis ralentit, s'arrête pile sur le ticket tiré ; arrivé en cours de route, l'animation reprend au bon endroit) ; **stop** (carte du gagnant en or, voisines éteintes, nom affiché, « C'est ta carte ! » pour lui) ; **vérification** (coches abonnement / identifications en direct) ; **gagnant confirmé** (« C'EST TOI, MEHDI ! » pour lui, sinon « Le gagnant est Mehdi B. ») ; **retiré** (« Participation non conforme, nouveau tirage… » puis nouveau défilé).
- Bande : 60 cartes construites à partir de `band` (répétées au besoin), la carte du ticket tiré placée à l'index 50 ; translation `transform` seulement, courbe qui décélère, durée = `reveal_at − now` ; `useReducedMotion` : pas de défilé, apparition directe du gagnant. Jamais de nom sur une carte.
- Aucun son obligatoire. Compte à rebours et tours sur l'heure du serveur.

### Admin (agent « admin ») : `/admin/concours` (`src/pages/admin/AdminContest.jsx`, entrée « Concours » du menu admin, admin seul)
- Réglages du concours (titre, lot, affiche par `UploadFile`, publication liée choisie parmi les publications du salon, compte Instagram, lien du post Instagram, identifications minimum, jour et heure du tirage 08:05–21:00, annuler), création si aucun.
- Participants : tableau (ticket, nom, email, @Instagram cliquable, réagi, éligible, écarter / réintégrer), compteurs (participants, sans pseudo), recherche.
- Direct : avant → « Tirage à 18:00 · notification à 17:55 » ; « Lancer le tirage maintenant » (dès `draw_at − 5 min`) ; pendant → ticket tiré, nom complet, email, @pseudo (lien vers son profil Instagram et vers le post), coches « Abonné » / « 3 identifications » (envoyées tout de suite, vues par tous), « Conforme » (exige les deux coches) / « Retirer » (motif) ; « Ouvrir le direct » (`/concours/direct`).

### Tests e2e (faux serveur `e2e/support/fauxConcours.js`, branché dans `mockApi.js` : `api.concours`)
Aides : `api.concours.creer({ phase, participants, moi })`, `api.concours.tirer()`, `api.concours.cocher({ follow, tags })`, `api.concours.confirmer()`, `api.concours.retirer()` ; drapeau `features.contest` vrai par défaut, `features.contestNative = { ios: 0, android: 0 }`.

## 7. Décisions après les trois contre-expertises (7 déc. 2026, nuit)

Elles priment sur les sections précédentes.

1. **Heure du tirage : 08:05–20:30** heure de Paris (et non 21:00) : vérification en direct et notifications du résultat finissent avant 21:00. `bad_draw_time` au-delà.
2. **Tirage manuel** (`POST …/draw`) seulement à partir de `draw_at` (409 `too_early` avant) ; la notification H−5 ne part plus si un tour existe déjà, ni après `draw_at` (redémarrage tardif : rien).
3. **`GET /contests/:id/live` exige un compte** (`requireAuth`, 401) ; concours annulé → 404 `not_found` (l'app le montre comme annulé et relit `/current`).
4. **Photos du défilé seulement pour qui a accepté le règlement** (`rules_accepted_at` non NULL) ; sinon initiales. Même règle pour `round.photo_url`.
5. **Seules les réactions posées à partir de `starts_at` comptent** (publication existante liée : ses anciennes réactions ne donnent pas de ticket). `post_likes.created_at` est un TIMESTAMP sans fuseau en UTC : comparer `pl.created_at >= (c.starts_at AT TIME ZONE 'UTC')`.
6. **Vue publique d'un tour** : `reject_reason` toujours `null`, `name` `null` pour un tour `rejected` ; l'admin (`GET /contests/admin`) voit tout.
7. **Se retirer** : `POST /contests/:id/leave` (`requireAuth`, mêmes conditions d'ouverture que `enter`, sinon 409 `closed`) : retire la réaction du compte sur `post_id`, efface `instagram` et `rules_accepted_at` (la ligne et son ticket restent, réutilisés s'il revient) ; réponse `{ server_now, me, participants, likes }`. Bouton « Me retirer du jeu » sur le ticket.
8. **`min_tags = 0`** : la coche des identifications n'est ni affichée ni exigée pour « Conforme ».
9. **Pseudo Instagram facultatif** pour participer (le règlement dit « l'app pourra le demander ») : la fiche le demande avec « sans lui, le salon ne pourra pas vérifier ta participation si tu es tiré ».
10. **Publication automatique** : son texte contient un règlement court mais complet (organisateur, dates, 4 conditions, toute réaction compte, tirage en direct, gagnant « Prénom I. », données, Apple / Google / Instagram, lien du règlement) : les apps déjà publiées n'ont pas la fiche.
11. **Règlement dans l'app** (`/concours/reglement`) : dépend du seul `features.contest` (obligation légale, pas une fonction nouvelle), jamais du build natif.
12. **L'admin voit la publication liée dans le fil** (commentaires à modérer) ; elle n'est masquée qu'aux clients quand la fiche est là.
13. **Mises en cache** : comptages de `/contests/current` 2 s (commun) ; la page du direct relit `/current` toutes les 30 s seulement.
14. **`features.contest` faux tant que la migration du concours n'a pas réussi.**
15. Purge des pseudos : 30 jours après `draw_at`, quel que soit le statut.
