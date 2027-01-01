# Mises à jour à distance des apps (14 nov. 2026)

> Demande du propriétaire, 14 nov. 2026 : « installer expo.dev pour que les clients ne fassent plus jamais de mise à jour de l'app et que ça se fasse automatiquement ». Expo (EAS Update) ne marche qu'avec une app React Native ; la nôtre est en Capacitor (React + Vite dans une WebView). L'équivalent pour Capacitor est le module libre `@capgo/capacitor-updater` (licence MPL-2.0), utilisé ici **sans le service payant Capgo** : la version vient de dhomebarber.fr.

## Ce que ça change

- Chaque déploiement du site (push sur `main` → Vercel) arrive aussi dans les apps iOS et Android qui ont le module (**à partir d'iOS build 22 et Android versionCode 23**), sans passer par les stores.
- L'app vérifie au lancement (4 s après) puis au retour au premier plan (15 min au moins entre deux vérifications). Elle ne télécharge que les fichiers qui ont changé (les autres sont repris de l'app installée, comparés par empreinte sha256). Elle passe à la nouvelle version **au prochain passage en arrière-plan ou au prochain lancement**, jamais pendant que la personne se sert de l'app, et rouvre à la même page.
- Ce qui demande **toujours** un build store : tout ce qui est natif. Nouveau module Capacitor ou mise à jour d'un module, `capacitor.config.ts` (copié dans le projet natif au `cap sync`), `Info.plist`, `AndroidManifest.xml`, `AppDelegate.swift`, permissions, icône, écran de lancement, nom de l'app, version de Capacitor. Une app sans le module (iOS ≤ build 21, Android ≤ code 22) ne change qu'avec le store, comme avant.

## Où est quoi

| Fichier | Rôle |
|---|---|
| `vite.config.js` | version du build (`AAAAMMJJhhmmss-<commit>`), plugin `liveUpdateManifest` qui écrit `dist/ota/version.json` et `dist/ota/manifest.json` après le build, constante `LIVE_UPDATE_MIN_NATIVE` |
| `src/lib/liveUpdatePolicy.js` | règles pures : adresse du site, lecture et contrôle du manifeste (`parseManifest`), décision (`decideUpdate`), liste pour le module (`manifestEntries`) |
| `src/lib/liveUpdate.js` | branchement natif : `notifyAppReady`, version qui tourne lue dans `/ota/version.json` de l'app, version embarquée notée, versions en échec, vérification, téléchargement, `next` |
| `src/components/shared/LiveUpdateNotice.jsx` | message « Nouvelle version prête » et bouton « Actualiser » |
| `src/main.jsx` | `initLiveUpdate()` tout en haut, avant le reste (sans effet sur le site) |
| `capacitor.config.ts` | réglages du module : `autoUpdate: false`, `statsUrl: ''`, `resetWhenUpdate`, `appReadyTimeout: 30000`, `keepUrlPathAfterReload` |
| `vercel.json` | `/ota/*` sans cache et lisible depuis l'app (`Access-Control-Allow-Origin: *`) |
| `e2e/mise-a-jour-a-distance.spec.js` | manifeste servi (empreintes, fichiers chargés par `index.html`, même version que le code), règle de décision, site qui ne le demande jamais |
| `ios/App/App/PrivacyInfo.xcprivacy` (hors git) | `UserDefaults` `CA92.1` et `DiskSpace` `E174.1` ajoutés pour le module (14 nov. 2026), à côté de `FileTimestamp` `C617.1` |

## Le manifeste et la version

`https://dhomebarber.fr/ota/manifest.json`, réécrit à chaque build :

```json
{ "format": 1, "version": "20261114112802-87ddf2b", "content": "cf7289376c1ece5c", "builtAt": "…",
  "enabled": true, "minNative": { "ios": 22, "android": 23 },
  "files": [{ "path": "index.html", "hash": "<sha256>", "size": 1179 }, …, { "path": "ota/version.json", … }] }
```

Tous les fichiers de `dist/` sauf `ota/` et les fichiers cachés, plus `ota/version.json` (`{ version, content }`), que l'app lit sur elle-même pour savoir ce qui tourne. `content` = empreinte de tous les fichiers de l'app : **deux builds du même code ont le même contenu**, un déploiement sans changement de l'app (commit de documentation) ne déclenche donc aucune mise à jour.

**La version n'est jamais écrite dans le code JS** : Vite nomme chaque fichier d'après son contenu et presque tous importent le fichier principal ; une valeur qui change à chaque build dans ce fichier changeait 121 fichiers sur 159 (5,6 Mo bruts) à chaque déploiement, mesuré sur le simulateur le 14 nov. 2026. Une vraie modification du code change encore la plupart des fichiers JS pour la même raison (environ 5,6 Mo bruts, 1,5 à 2 Mo compressés en transit) ; musiques, images et polices sont reprises de l'app. Chaque fichier est téléchargé à son adresse sur dhomebarber.fr (`manifestEntries`) ; le module vérifie son empreinte, un fichier changé entre-temps (deux déploiements rapprochés) fait échouer ce téléchargement, repris à la vérification suivante.

## Décision (`decideUpdate`)

1. Manifeste illisible ou `enabled: false` : rien.
2. Même version ou même contenu que ce qui tourne : rien.
3. Version qui n'a pas démarré sur cet appareil (`dhb-ota-failed`) : jamais retéléchargée.
4. Build natif plus ancien que `minNative` de sa plateforme : rien (l'app garde sa dernière version compatible).
5. **On suit la version du site, même plus ancienne** (retour arrière sur Vercel), **mais jamais en dessous de la version embarquée par le build store installé** (`dhb-ota-builtin`, notée au lancement sur la version embarquée, pour ce numéro de build). Sans elle : plus récente seulement.

Conséquence voulue : le build Vercel du commit qui a servi au build store (fait avant lui) n'est pas retéléchargé ; le déploiement suivant l'est.

## Sécurité, retour arrière, coupure

- Seule source acceptée : `https://dhomebarber.fr` (constante, jamais lue ailleurs). Pas de signature en plus du HTTPS : qui peut déployer sur Vercel peut déjà changer le site.
- **Version cassée qui ne démarre pas** : `notifyAppReady()` n'est pas appelé dans les 30 s (11 s mesurées au premier lancement sur le simulateur), le module revient seul à la version précédente ; au lancement suivant, `getFailedUpdate()` la note dans `dhb-ota-failed` et l'erreur remonte dans Admin → Trafic → « Erreurs de l'app » (source `live-update`).
- **Version qui démarre mais avec un défaut** : corriger et pousser (nouvelle version), ou revenir en arrière sur Vercel (les apps suivent, pas en dessous de leur build store).
- **Coupure d'urgence** : variable Vercel `LIVE_UPDATE=off` puis redéploiement → manifeste `enabled: false`, les apps gardent ce qu'elles ont. La retirer et redéployer pour reprendre.
- Un nouveau build store efface les versions téléchargées (`resetWhenUpdate`) : l'app repart de la sienne.

## Message « Nouvelle version prête » et version reçue (31 déc. 2026)

- Demande du propriétaire : la mise à jour à distance était invisible (numéro de version inchangé, « Mettre à jour » du store affiché après chaque envoi), elle semblait en panne.
- `src/components/shared/LiveUpdateNotice.jsx` : dès que la version est téléchargée (`setReady` de `liveUpdate.js`, après `next`), un message en bas de l'écran propose « Actualiser » (`CapacitorUpdater.reload()`, qui prend la version en attente, à la même page). Sans rien toucher, rien ne change : prise au prochain passage en arrière-plan. Croix : caché jusqu'à la version suivante ou au prochain lancement.
- Seulement sur les pages de `PAGES` (accueil, mes rendez-vous, fil, profil…) : jamais pendant une réservation, un match, un achat, ni sur l'agenda. Sous les fenêtres de l'app (`z-40`), caché clavier ouvert.
- Le message est dans le code qui tourne **avant** la mise à jour : un téléphone le voit à partir de la mise à jour **suivant** celle qui l'apporte.
- Version reçue : action `live_update_applied` (`{ version }`) de la mesure d'audience, une fois par appareil et par version (`dhb-ota-reported`), jamais pour la version du store ni si le client a refusé la mesure. Avec `platform` et `app_version` de la session, elle dit quels téléphones ont vraiment reçu la mise à jour (constat du 31 déc. 2026 : prouvé sur iPhone par une inscription à la liste d'attente depuis la 1.0.15, aucune trace encore sur Android).
- Tests : `e2e/nouvelle-version-prete.spec.js` (app Android simulée par un faux pont Capacitor).

## Données et stores

- **Rien ne part chez Capgo** : `autoUpdate: false` (aucune vérification chez eux), `statsUrl: ''` (ni statistiques ni suivi des plantages, vérifié dans le code natif : chaque envoi est gardé par `statsUrl` non vide), aucun canal. Ne jamais appeler `getLatest`, `setChannel`, `triggerUpdateCheck` ni `getBundleDownloadSize` (ils parleraient à Capgo). Aucune donnée nouvelle collectée : étiquettes de confidentialité inchangées.
- **Apple** : le code interprété (JavaScript) téléchargé est admis tant qu'il ne change pas l'objet de l'app (contrat développeur, et règle 2.5.2 lue avec lui). Corrections, retouches et évolutions des écrans existants passent à distance. **Une grosse fonction nouvelle (nouveau jeu, nouvel espace) passe toujours par un envoi aux stores avec sa description dans les notes de revue** (règle 2.5.19 du projet) : la garder derrière un drapeau `features.*` éteint jusqu'à l'approbation.
- **Google Play** : le JavaScript exécuté dans la WebView est explicitement hors de l'interdiction de télécharger du code.

## Règles

- `LIVE_UPDATE_MIN_NATIVE` (vite.config.js) monte **dans le même commit** que tout changement qui exige un nouveau build store, aux numéros de ce build.
- Le serveur reste compatible avec les apps anciennes : builds sans le module, téléphones qui n'ont pas rouvert l'app, versions bloquées par `minNative`.
- `initLiveUpdate()` reste le premier appel de `main.jsx` : rien d'asynchrone avant `notifyAppReady()`.
- `src/lib/liveUpdatePolicy.js` ne dépend de rien (lu par les tests en Node).

## Essai sur le simulateur iPhone et l'émulateur Android (14 nov. 2026)

App compilée pour le simulateur iPhone 17 (iOS 26.3) avec `CURRENT_PROJECT_VERSION=22`, mesure d'audience refusée dans la copie installée. Constaté dans le journal du module (`log stream`, lignes `CapgoUpdater`) :

- « Auto update is disabled », aucune requête vers Capgo ; `notifyAppReady` reçu, 11 s après le lancement au premier démarrage du simulateur (d'où `appReadyTimeout` à 30 s).
- Version du site plus ancienne que celle de l'app installée : rien téléchargé.
- Nouveau déploiement (87ddf2b) : téléchargement 4 s après le lancement, 38 fichiers repris de l'app (musiques, images), empreintes vérifiées (« Good checksum »), version mise en attente ; passage en arrière-plan (Réglages ouverts) puis retour : « Reloading », `notifyAppReady` de la nouvelle version, statut `success`, écran de connexion affiché normalement.
- Déploiement suivant (cc66486, version sortie du code) : reçu de la même façon par l'app qui tournait sur 87ddf2b ; au lancement d'après, la nouvelle logique lit `ota/version.json`, même contenu que le site : rien téléchargé. Une version reçue survit à l'arrêt de l'app.
- Vercel et un build local du même commit donnent le même `content` (cf7289376c1ece5c pour cc66486) : après l'installation d'un build store, le site du même commit ne fait rien retélécharger.
- Déploiement de documentation seule (3c462fd, même contenu) : l'iPhone n'a rien téléchargé.
- **Android** (émulateur Pixel 8, build debug en versionCode 23 provisoire, `content` faussé exprès dans la copie de test) : version du site plus ancienne que l'app → rien ; après 3c462fd → « Download succeeded », « Setting next active id » ; bouton d'accueil puis retour : « Reloading », « Updated to bundle: 20261114113717-3c462fd », `notifyAppReady` reçu, écran de connexion normal. JDK : celui d'Android Studio (`JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`).
- Ensuite : apps de test désinstallées, `npm run build && npx cap sync` pour remettre des copies propres dans `ios/` et `android/`, versionCode 22 et build iOS 21 inchangés.

## Vérifier sur un simulateur ou un téléphone

1. Build store (ou simulateur) avec le module, numéro de build ≥ `minNative`.
2. Pousser un changement de l'app (un déploiement sans changement de l'app ne déclenche rien : même `content`).
3. Relancer l'app : 4 s plus tard le téléchargement part. Passer l'app en arrière-plan, la rouvrir : nouvelle version.
4. Contrôle : dossier de données de l'app (`xcrun simctl get_app_container <udid> fr.dhomebarber.app data`) → `Library/NoCloud/ionic_built_snapshots/` contient la version téléchargée.

## En production (constat du 5 déc. 2026)

- iOS 1.0.14 (build 22) et Android 1.0.22 (code 23) en ligne depuis le 15 nov. 2026 au matin. Mesure d'audience du 14 nov. au 5 déc. : 309 appareils iOS en 1.0.14 et 139 Android en 1.0.22 (autres versions : 69 iOS en 1.0.13, 21 Android en 1.0.21, quelques anciennes).
- Version servie : `20261114132046-6edbdab` (contenu `39aa7b51e381f0dc`), différente de celle des builds store (`cf7289376c1ece5c`, 3c52a7d) : elle porte le sondage de l'accueil (5f81bfa), poussé après les builds. Chaque appareil à jour a donc dû la recevoir à distance. Aucun déploiement de l'app depuis.
- Erreurs `live-update` remontées en trois semaines : une seule, Android 1.0.22, le 17 nov. (« Failed to download from: manifest.json », téléchargement raté, repris aux vérifications suivantes). Aucune version annulée.
- **Pas de preuve par appareil** : rien n'est collecté sur la version reçue (choix de départ). Vercel ne détaille les requêtes par adresse qu'avec l'option payante Observability Plus (non prise). Essai du binaire de production refusé : téléchargement de `bundletool` bloqué par les permissions ; APK release reconstruite à l'identique (contenu web identique au `.aab` du store, sauf `native-bridge.js` ajouté à la compilation), mais l'émulateur Pixel 8 réclamait l'autorisation de débogage à l'écran, impossible à valider sans fenêtre (touches et touchers de la console sans effet).
- Contrôle simple sur un vrai téléphone : quand la dernière actu du fil est un sondage, l'accueil des apps à jour montre le vrai sondage avec ses boutons (code arrivé à distance) ; la 1.0.14 / 1.0.22 d'origine montrait « 📊 Sondage : … » en texte.

