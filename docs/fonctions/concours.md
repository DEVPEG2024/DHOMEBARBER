# Jeu concours (7 déc. 2026)

Contrat complet (base, routes, formes des réponses, horloge, drapeaux) : `docs/fonctions/concours-contrat.md`. Planche validée : https://claude.ai/artifact/KwWnS8hZhxjUsioxvBjzx4 (variante « défilé des profils », choisie le 6 déc. 2026). Règlement public : `public/concours.html` (https://dhomebarber.fr/concours).

## Décisions du propriétaire

- 5 déc. 2026 : concours Instagram avec l'affiche « Vice City #6 » en visuel principal et la même DA néon pour toutes les cartes ; conditions de l'affiche (s'abonner, 3 identifications, télécharger l'app, liker la fiche dans News Gang) ; tirage le 24 déc. 2026 à l'heure choisie par l'admin.
- 5 déc. 2026 : tirage **en direct dans l'app**, notification à tous les participants 5 min avant.
- 6 déc. 2026 : animation retenue = **le défilé des profils** (bande de cartes photo + numéro qui file sous un repère néon et s'arrête sur le gagnant) ; loto et machine à sous écartés.
- 6 déc. 2026 à 23 h 30 : publication prévue à 0 h annulée (« je vais changer de contenu ») ; le concours se crée et se publie depuis Admin → Concours (`auto_post`, publication à l'heure de début).

## Où est quoi

### Serveur (`dhomebarber-api`)
- `lib/contests.js` : règles pures, éligibilité, synchronisation des tickets, tirage (`crypto.randomInt`), vue du direct (cache 1 s, spectateurs), publication automatique, horloge `startContestTicker` (10 s), purge des pseudos 30 jours après, `purgeAccount`, interrupteur `CONTEST=off`.
- `routes/contests.js` : `GET /contests/current`, `POST /contests/:id/enter`, `GET /contests/:id/live`, routes admin.
- `routes/public.js` : `features.contest`, `features.contestNative` (`CONTEST_NATIVE_IOS`, `CONTEST_NATIVE_ANDROID`).
- `server.js` : tables `contests`, `contest_entries`, `contest_draws` (auto-migrations), démarrage de l'horloge.
- `routes/auth.js` : lignes du compte effacées à la suppression (client ou admin). `jobs/mediaCleanup.js` : `contests.poster_url`.
- `test/test-contests.js` ; `scripts/contest-explain.js` (plans des requêtes sur des copies temporaires, `ROLLBACK`).

### App
- `src/lib/contest.js` : client des routes, drapeau (`useContestFeature`, build natif minimum), horloge du serveur, formats.
- `src/components/contest/feed/` + `src/pages/Feed.jsx` : fiche épinglée en tête de News Gang, fenêtre « Presque fini ! », ticket, pluie de cœurs ; la publication liée est masquée de la liste ; `/feed?concours=direct` ouvre le direct (lien des notifications : les apps sans la page restent sur le fil).
- `src/pages/ContestRules.jsx` : règlement dans l'app (`/concours/reglement`, Apple 5.3.2).
- `src/pages/ContestLive.jsx` + `src/components/contest/live/` : le défilé en direct (`/concours/direct`, plein écran).
- `src/pages/admin/AdminContest.jsx` + `src/components/admin/contest/` : réglages, participants, pilotage du direct ; entrée « Concours » du menu admin (admin seul).
- `public/privacy.html` (section « Jeu concours »), `public/concours.html` (règlement public).
- Tests : `e2e/concours-fiche.spec.js`, `e2e/concours-direct.spec.js`, `e2e/concours-admin.spec.js`, faux serveur `e2e/support/fauxConcours.js`.

## Le jour du tirage (pas à pas pour l'admin)

1. Avant : Admin → Concours, vérifier l'heure du tirage (08:05–21:00), le lien du post Instagram, la liste des participants (écarter les faux comptes).
2. 5 min avant : la notification part seule aux participants (une seule fois). L'heure ne change plus.
3. À l'heure : le serveur tire un ticket ; tous les téléphones jouent le défilé (9 s) et s'arrêtent sur lui. Si l'horloge n'a pas tiré, « Lancer le tirage maintenant ».
4. Vérifier sur Instagram (liens « Voir son profil », « Voir le post Instagram ») et cocher « Abonné » et « 3 identifications » : les coches s'allument chez tout le monde.
5. « Conforme » → gagnant confirmé chez tout le monde (prénom + initiale). Sinon « Retirer » (motif) → nouveau défilé tout de suite.

## Coupures

- `CONTEST=off` (Heroku) : routes 404 `disabled`, rien du concours dans l'app ; la publication du fil reste visible comme une publication normale.
- Apps : la fiche et le direct n'apparaissent qu'à partir du build natif donné par `CONTEST_NATIVE_IOS` (défaut 23) / `CONTEST_NATIVE_ANDROID` (défaut 24), décrit aux stores (règle Apple 2.5.19). Après l'approbation de ces builds, poser `CONTEST_NATIVE_IOS=22` et `CONTEST_NATIVE_ANDROID=23` (ou `0`) pour l'ouvrir aussi aux apps qui reçoivent les mises à jour à distance. Sans cela, dans les apps, la publication reste likable (la participation compte) et le direct se regarde sur dhomebarber.fr.
