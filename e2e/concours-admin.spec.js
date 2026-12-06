// Jeu concours, page admin /admin/concours (contrat docs/fonctions/concours-contrat.md, sections 2,
// 4 et 6, plus `auto_post` du 6 déc. 2026) : création, réglages, heure du tirage contrôlée avant
// l'envoi, participants (recherche, écarter, réintégrer), pilotage du tirage en direct (lancer,
// coches, Conforme, Retirer), barber sans accès, mise en page à 390 et 1366 px.
// Faux serveur `api.concours` (e2e/support/fauxConcours.js) ; horloge figée : mardi 10:00 (Paris).
// Captures : `CAPTURES_CONCOURS_ADMIN=<dossier>` les écrit en plus des vérifications.
import { test, expect, RESEAU_COUPE } from './support/test.js';
import { ADMIN, BARBERS, MEMBRES, publicationFil } from './support/donnees.js';
import { instantParis, jour } from './support/temps.js';
import { attendreSansDebordement, toast } from './support/outils.js';

const CONCOURS = '/contests/concours-1';
const CAPTURES = process.env.CAPTURES_CONCOURS_ADMIN || '';

const KEVIN = {
  id: 'user-kevin', email: 'kevin.compte@dhomebarber.fr', full_name: 'Kevin Barber', phone: '',
  role: 'barber', employee_id: BARBERS.kevin.id, permissions: ['dashboard', 'agenda'],
};

/** Publications du salon dans le fil : celle du concours et une autre. */
function remplirFil(api) {
  api.tables.Post.push(
    publicationFil({ id: 'post-concours', auteur: MEMBRES.salon, content: '🎁 JEU CONCOURS · MAILLOT VICE CITY #6 : like pour participer', minutes: 600 }),
    publicationFil({ id: 'post-horaires', auteur: MEMBRES.salon, content: 'Horaires des fêtes : ouvert le 24 jusqu\'à 17 h', minutes: 120 }),
    publicationFil({ id: 'p-yanis', auteur: MEMBRES.yanis, content: 'Merci Kevin pour la coupe !', minutes: 90 }),
  );
}

const corpsVers = (api, methode, chemin) => api.requetesVers(methode, chemin).map((r) => r.corps);
const reglages = (page) => page.getByRole('form', { name: 'Réglages du concours' });
const creation = (page) => page.getByRole('form', { name: 'Nouveau concours' });
const direct = (page) => page.getByRole('region', { name: 'Tirage au sort' });
const participants = (page) => page.getByRole('region', { name: 'Participants' });
const compteur = (page, nom) => participants(page).getByRole('group', { name: 'Compteurs des participants' })
  .locator('div').filter({ has: page.getByText(nom, { exact: true }) });

async function capture(page, nom) {
  if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/${nom}.png`, fullPage: true });
}

test.describe('Jeu concours : admin', () => {
  test('création : publication automatique par défaut, heure du tirage refusée hors 08:05–20:30 avant l\'envoi', async ({ page, api, connecter }) => {
    await connecter(ADMIN);
    await page.goto('/admin/concours');

    await expect(page.getByRole('heading', { level: 1, name: 'Jeu concours' })).toBeVisible();
    await expect(page.locator('aside').getByRole('link', { name: 'Concours', exact: true })).toHaveAttribute('href', '/admin/concours');
    const form = creation(page);
    await expect(form).toBeVisible();
    await expect(form.getByLabel('Titre')).toHaveValue('Maillot Vice City #6');
    await expect(form.getByRole('radio', { name: /Publier automatiquement au début du concours/ })).toBeChecked();
    await expect(form.getByLabel('Publication liée')).toHaveCount(0);

    await form.getByLabel('Jour du début').fill(jour(1));
    await form.getByLabel('Heure du début').fill('09:00');
    await expect(form.getByText(/^Publication prévue le \S+ \d+ \S+ à 09:00$/)).toBeVisible();
    await form.getByLabel('Jour du tirage').fill(jour(10));

    for (const heure of ['21:00', '20:35', '07:45', '08:00']) {
      await form.getByLabel('Heure du tirage').fill(heure);
      await form.getByRole('button', { name: 'Créer le concours' }).click();
      await expect(form.getByRole('alert')).toContainText('Heure du tirage refusée : choisissez entre 08:05 et 20:30');
    }
    expect(api.requetesVers('POST', '/contests')).toHaveLength(0);

    // Lot vide : refusé aussi avant l'envoi
    await form.getByLabel('Heure du tirage').fill('18:00');
    await form.getByLabel('Lot').fill('');
    await form.getByRole('button', { name: 'Créer le concours' }).click();
    await expect(form.getByRole('alert')).toHaveText('Indiquez le lot à gagner.');
    await form.getByLabel('Lot').fill('Maillot exclusif Vice City #6 · édition limitée');
    await expect(form.getByRole('alert')).toHaveCount(0);
    await expect(form.getByText(/Notification aux participants 5 min avant \(à 17:55\)/)).toBeVisible();
    await form.getByLabel('Lien du post Instagram du concours (facultatif)').fill('https://www.instagram.com/p/concours-test/');
    await capture(page, 'admin-390-creation');

    await form.getByRole('button', { name: 'Créer le concours' }).click();
    await expect(toast(page, 'Concours créé')).toBeVisible();
    const [corps] = corpsVers(api, 'POST', '/contests');
    expect(corps).toEqual({
      title: 'Maillot Vice City #6',
      prize: 'Maillot exclusif Vice City #6 · édition limitée',
      poster_url: null,
      instagram_handle: 'dhomebarber_74',
      instagram_post_url: 'https://www.instagram.com/p/concours-test/',
      min_tags: 3,
      starts_at: instantParis(jour(1), '09:00').toISOString(),
      draw_at: instantParis(jour(10), '18:00').toISOString(),
      auto_post: true,
    });
    expect(api.concours.concours.auto_post).toBe(true);

    // Le concours existe : direct, réglages et participants
    await expect(direct(page).getByText('Tirage à 18:00 · notification à 17:55')).toBeVisible();
    await expect(reglages(page)).toBeVisible();
    await expect(reglages(page).getByText(/^Publication prévue le \S+ \d+ \S+ à 09:00$/)).toBeVisible();
    await expect(page.getByText(/Maillot Vice City #6 · publication prévue le/)).toBeVisible();
    await expect(participants(page).getByText(/Aucune participation pour l’instant/)).toBeVisible();
    await expect(direct(page).getByRole('button', { name: 'Lancer le tirage maintenant' })).toBeDisabled();
    await expect(direct(page).getByRole('link', { name: 'Ouvrir le direct' })).toHaveAttribute('href', '/concours/direct');
  });

  test('création en liant une publication existante du salon', async ({ page, api, connecter }) => {
    remplirFil(api);
    await connecter(ADMIN);
    await page.goto('/admin/concours');
    const form = creation(page);
    await form.getByRole('radio', { name: /Lier une publication existante/ }).check();
    await expect(form.getByText(/Seules les réactions posées à partir du début du concours comptent\./)).toBeVisible();
    const choix = form.getByLabel('Publication liée');
    await expect(choix.locator('option')).toHaveCount(3); // « Choisissez… » + les deux publications du salon
    await form.getByRole('button', { name: 'Créer le concours' }).click();
    await expect(form.getByRole('alert')).toHaveText('Choisissez la publication de News Gang liée au concours.');
    await choix.selectOption('post-concours');
    await form.getByLabel('Jour du tirage').fill(jour(5));
    await form.getByLabel('Heure du tirage').fill('19:30');
    await form.getByRole('button', { name: 'Créer le concours' }).click();
    await expect(toast(page, 'Concours créé')).toBeVisible();
    const [corps] = corpsVers(api, 'POST', '/contests');
    expect(corps).toMatchObject({ post_id: 'post-concours', auto_post: false, draw_at: instantParis(jour(5), '19:30').toISOString() });
    const etat = reglages(page).locator('p').filter({ hasText: 'Publication en ligne' });
    await expect(etat).toBeVisible();
    await expect(etat).toContainText('JEU CONCOURS · MAILLOT VICE CITY #6');
  });

  test('réglages : heure du tirage contrôlée avant l\'envoi, seuls les champs changés partent, erreurs du serveur claires', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer({ participants: 12 });
    await connecter(ADMIN);
    await page.goto('/admin/concours');

    const form = reglages(page);
    await expect(form.getByLabel('Heure du tirage')).toHaveValue('10:00');
    await expect(form.getByText('Publication en ligne')).toBeVisible();
    await expect(form.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    // Concours commencé, publication en ligne : le début ne change plus
    await expect(form.getByLabel('Jour du début')).toBeDisabled();
    await expect(form.getByText(/^Concours commencé le .+ : le début ne change plus\.$/)).toBeVisible();

    for (const heure of ['20:45', '08:00']) {
      await form.getByLabel('Heure du tirage').fill(heure);
      await form.getByRole('button', { name: 'Enregistrer' }).click();
      await expect(form.getByRole('alert')).toContainText('Heure du tirage refusée : choisissez entre 08:05 et 20:30');
    }
    expect(api.requetesVers('PATCH', CONCOURS)).toHaveLength(0);

    await form.getByLabel('Heure du tirage').fill('20:30');
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(toast(page, 'Réglages enregistrés')).toBeVisible();
    const jourTirage = await form.getByLabel('Jour du tirage').inputValue();
    expect(corpsVers(api, 'PATCH', CONCOURS)).toEqual([{ draw_at: instantParis(jourTirage, '20:30').toISOString() }]);
    expect(api.concours.concours.draw_at).toBe(instantParis(jourTirage, '20:30').toISOString());
    await expect(direct(page).getByText('Tirage à 20:30 · notification à 20:25')).toBeVisible();
    await expect(form.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();

    // Codes du serveur expliqués : publication introuvable ; `too_late` : message du serveur d'abord, le nôtre en repli
    let reponse = { status: 404, json: { error: 'Refus du serveur', code: 'post_not_found' } };
    api.surcharger('PATCH', CONCOURS, () => reponse);
    await form.getByLabel('Lot').fill('Maillot Vice City #6 signé');
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(form.getByRole('alert')).toHaveText('Publication introuvable : choisissez une publication de News Gang encore en ligne.');
    reponse = { status: 409, json: { error: 'Un tour est déjà tiré : l\'heure ne change plus.', code: 'too_late' } };
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(form.getByRole('alert')).toHaveText('Un tour est déjà tiré : l\'heure ne change plus.');
    reponse = { status: 409, json: { code: 'too_late' } };
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(form.getByRole('alert')).toHaveText('La notification est déjà partie : l\'heure du tirage ne change plus.');
    await form.getByRole('button', { name: 'Annuler les modifications' }).click();
    await expect(form.getByLabel('Lot')).toHaveValue('Maillot exclusif Vice City #6 · édition limitée');
  });

  test('heure du tirage verrouillée une fois la notification partie ; annuler le concours', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'soon', participants: 5 });
    await connecter(ADMIN);
    await page.goto('/admin/concours');
    const form = reglages(page);
    await expect(form.getByLabel('Heure du tirage')).toBeDisabled();
    await expect(form.getByText('La notification est partie : l’heure du tirage ne change plus.')).toBeVisible();
    await expect(direct(page).getByText(/notification envoyée à \d\d:\d\d/)).toBeVisible();
    // 4 min avant l'heure : le tirage manuel (secours) attend l'heure annoncée
    await expect(direct(page).getByText(/Tirage dans 0[34]:\d\d/)).toBeVisible();
    await expect(direct(page).getByText('Bientôt', { exact: true })).toBeVisible();
    await expect(direct(page).getByRole('button', { name: 'Lancer le tirage maintenant' })).toBeDisabled();
    await expect(direct(page).getByText(/Ce bouton ne sert qu’en secours, à partir du \S+ \d+ \S+ à \d\d:\d\d\./)).toBeVisible();

    await page.getByRole('button', { name: 'Annuler le concours' }).click();
    const confirmation = page.getByRole('alertdialog', { name: 'Annuler le concours ?' });
    await confirmation.getByRole('button', { name: 'Garder le concours' }).click();
    await expect(confirmation).toHaveCount(0);
    expect(api.requetesVers('PATCH', CONCOURS)).toHaveLength(0);
    await page.getByRole('button', { name: 'Annuler le concours' }).click();
    await page.getByRole('alertdialog', { name: 'Annuler le concours ?' }).getByRole('button', { name: 'Annuler le concours' }).click();
    await expect(toast(page, 'Concours annulé')).toBeVisible();
    expect(corpsVers(api, 'PATCH', CONCOURS)).toEqual([{ status: 'cancelled' }]);
    // Plus de concours en cours : la création revient
    await expect(creation(page)).toBeVisible();
  });

  test('participants : compteurs, recherche, écarter avec un motif puis réintégrer', async ({ page, api, connecter }) => {
    api.concours.creer({ participants: 30 });
    await connecter(ADMIN);
    await page.goto('/admin/concours');

    await expect(compteur(page, 'Valables')).toContainText('30');
    await expect(compteur(page, 'Total')).toContainText('30');
    await expect(compteur(page, 'Sans pseudo')).toContainText('4');
    const liste = participants(page).getByRole('list', { name: 'Participants du concours' });
    await expect(liste.getByRole('listitem')).toHaveCount(30);

    const recherche = participants(page).getByRole('searchbox', { name: 'Rechercher un participant' });
    await recherche.fill('khelifi');
    await expect(liste.getByRole('listitem')).toHaveCount(3);
    await recherche.fill('0012');
    await expect(liste.getByRole('listitem')).toHaveCount(1);
    await expect(liste.getByRole('listitem')).toContainText('Théo Martin');
    await expect(liste.getByRole('listitem')).toContainText('participant12@exemple.fr');
    await expect(liste.getByRole('link', { name: '@joueur.12' })).toHaveAttribute('href', 'https://www.instagram.com/joueur.12');
    await recherche.fill('@joueur.5');
    await expect(liste.getByRole('listitem')).toHaveCount(1);
    await expect(liste.getByRole('listitem')).toContainText('N° 0005');
    await recherche.fill('participant7@');
    await expect(liste.getByRole('listitem')).toHaveCount(1);
    await recherche.fill('personne');
    await expect(participants(page).getByText('Aucun participant ne correspond à « personne ».')).toBeVisible();
    await recherche.fill('');
    await participants(page).getByRole('button', { name: 'Sans pseudo' }).click();
    await expect(liste.getByRole('listitem')).toHaveCount(4);
    await participants(page).getByRole('button', { name: 'Tous' }).click();

    // Écarter N° 0012 avec un motif
    await recherche.fill('12');
    await liste.getByRole('button', { name: 'Écarter N° 0012' }).click();
    const fenetre = page.getByRole('dialog', { name: 'Écarter N° 0012 ?' });
    await fenetre.getByLabel(/Motif/).fill('Doublon de compte');
    await fenetre.getByRole('button', { name: 'Écarter du tirage' }).click();
    await expect(toast(page, 'N° 0012 écarté du tirage')).toBeVisible();
    expect(corpsVers(api, 'PATCH', `${CONCOURS}/entries/ligne-12`)).toEqual([{ excluded: true, reason: 'Doublon de compte' }]);
    await expect(liste.getByRole('listitem')).toContainText('Écarté');
    await expect(liste.getByRole('listitem')).toContainText('Motif : Doublon de compte');
    await expect(compteur(page, 'Valables')).toContainText('29');

    // Réintégrer
    await liste.getByRole('button', { name: 'Réintégrer N° 0012' }).click();
    await expect(toast(page, 'N° 0012 réintégré')).toBeVisible();
    expect(corpsVers(api, 'PATCH', `${CONCOURS}/entries/ligne-12`).at(-1)).toEqual({ excluded: false });
    await expect(liste.getByRole('button', { name: 'Écarter N° 0012' })).toBeVisible();
    await expect(compteur(page, 'Valables')).toContainText('30');
  });

  test('direct : lancer le tirage (secours), défilé sans rien qui désigne le ticket, coches, « Conforme » bloqué puis confirmé', async ({ page, api, connecter }) => {
    // Heure passée, aucun tour (l'horloge du serveur n'a pas tiré) : le secours est ouvert
    api.concours.creer({ phase: 'live', participants: 22, avecPostInstagram: true, spinMs: 4000 });
    await connecter(ADMIN);
    await page.goto('/admin/concours');

    const panneau = direct(page);
    await expect(panneau.getByText(/^Tirage à \d\d:\d\d · notification à \d\d:\d\d$/)).toBeVisible();
    await expect(panneau.getByText('L’heure est passée : le serveur tire le gagnant dans quelques secondes.')).toBeVisible();
    await expect(panneau.getByText('Secours : seulement si le tirage automatique n’est pas parti.')).toBeVisible();
    await expect(participants(page).getByRole('list', { name: 'Participants du concours' }).getByRole('listitem')).toHaveCount(22);
    const lecturesAvant = api.requetesVers('GET', `${CONCOURS}/entries`).length;

    await panneau.getByRole('button', { name: 'Lancer le tirage maintenant' }).click();
    const confirmation = page.getByRole('alertdialog', { name: 'Lancer le tirage maintenant ?' });
    await expect(confirmation).toContainText('22 participations valables');
    await confirmation.getByRole('button', { name: 'Lancer le tirage' }).click();
    await expect(toast(page, 'Tirage lancé')).toBeVisible();
    expect(api.requetesVers('POST', `${CONCOURS}/draw`)).toHaveLength(1);

    // Défilé (4 s) : le ticket seul ; dans la liste (participations relues), ni « Tiré », ni « En
    // vérification », toutes les actions attendent l'arrêt
    await expect(panneau.getByText(/Le défilé tourne sur les téléphones/)).toBeVisible();
    await expect(panneau.getByText('N° 0012', { exact: true })).toBeVisible();
    await expect.poll(() => api.requetesVers('GET', `${CONCOURS}/entries`).length).toBeGreaterThan(lecturesAvant);
    await expect(panneau.getByText(/Le défilé tourne sur les téléphones/)).toBeVisible();
    await expect(panneau.getByText(/Théo/)).toHaveCount(0);
    await expect(participants(page).getByText('Tiré · tour 1')).toHaveCount(0);
    await expect(participants(page).getByText('En vérification')).toHaveCount(0);
    await expect(participants(page).getByRole('button', { name: 'Écarter N° 0012' })).toBeDisabled();
    await expect(participants(page).getByRole('button', { name: 'Écarter N° 0001' })).toBeDisabled();

    // Arrêt : le participant tiré
    await expect(panneau.getByText('N° 0012 · Théo Martin')).toBeVisible();
    await expect(panneau.getByRole('link', { name: 'participant12@exemple.fr' })).toHaveAttribute('href', 'mailto:participant12@exemple.fr');
    await expect(panneau.getByRole('link', { name: '@joueur.12' })).toHaveAttribute('href', 'https://www.instagram.com/joueur.12');
    await expect(panneau.getByRole('link', { name: 'Voir le post Instagram' })).toHaveAttribute('href', 'https://www.instagram.com/p/concours-test/');
    await expect(participants(page).getByText('Tiré · tour 1')).toBeVisible();
    await expect(participants(page).getByText('En vérification')).toBeVisible();

    const conforme = panneau.getByRole('button', { name: 'Conforme' });
    await expect(conforme).toBeDisabled();
    await panneau.getByRole('checkbox', { name: 'Abonné à @dhomebarber_74' }).check();
    await expect.poll(() => api.concours.tourEnCours().check_follow).toBe(true);
    expect(corpsVers(api, 'PATCH', `${CONCOURS}/draws/tour-1`)).toEqual([{ check_follow: true }]);
    await expect(conforme).toBeDisabled();
    await capture(page, 'admin-390-verification');

    await panneau.getByRole('checkbox', { name: '≥ 3 identifications sous le post' }).check();
    await expect.poll(() => api.concours.tourEnCours().check_tags).toBe(true);
    await expect(conforme).toBeEnabled();
    // Décocher remet le blocage (vu par tous)
    // Décocher envoie `null` (« pas encore vérifié »), jamais `false` (« non conforme » chez tout le monde)
    await panneau.getByRole('checkbox', { name: '≥ 3 identifications sous le post' }).uncheck();
    await expect(conforme).toBeDisabled();
    await expect.poll(() => api.concours.tourEnCours().check_tags).toBe(null);
    expect(corpsVers(api, 'PATCH', `${CONCOURS}/draws/tour-1`).at(-1)).toEqual({ check_tags: null });
    await expect(panneau.getByRole('checkbox', { name: '≥ 3 identifications sous le post' })).not.toBeChecked();
    await panneau.getByRole('checkbox', { name: '≥ 3 identifications sous le post' }).check();
    await expect(conforme).toBeEnabled();

    await conforme.click();
    const gagnant = page.getByRole('alertdialog', { name: 'Confirmer le gagnant ?' });
    await expect(gagnant).toContainText('N° 0012 · Théo Martin');
    await gagnant.getByRole('button', { name: 'Confirmer le gagnant' }).click();
    await expect(toast(page, 'Gagnant confirmé : N° 0012')).toBeVisible();
    expect(api.requetesVers('POST', `${CONCOURS}/draws/tour-1/confirm`)).toHaveLength(1);
    expect(api.concours.concours.status).toBe('done');
    await expect(panneau.getByText('Gagnant confirmé', { exact: true })).toBeVisible();
    await expect(panneau.getByText('N° 0012 · Théo Martin')).toBeVisible();
    await expect(panneau.getByText('Affiché sur tous les téléphones : « Théo M. ».')).toBeVisible();
    // Tirage fait : réglages en lecture seule, plus d'écart possible
    await expect(page.getByText('Tirage fait : le concours ne se modifie plus.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Annuler le concours' })).toHaveCount(0);
    await expect(participants(page).getByRole('button', { name: /^Écarter/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Nouveau concours' })).toBeVisible();
  });

  test('direct : « Retirer » avec un motif, nouveau tour tout de suite, tours précédents', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'live', participants: 22, spinMs: 1000 });
    api.concours.tirer();
    await connecter(ADMIN);
    await page.goto('/admin/concours');

    const panneau = direct(page);
    await expect(panneau.getByText('N° 0012 · Théo Martin')).toBeVisible();
    await expect(panneau.getByText('En direct', { exact: true })).toBeVisible();
    await panneau.getByRole('button', { name: 'Retirer' }).click();
    const fenetre = page.getByRole('dialog', { name: 'Retirer N° 0012 ?' });
    await expect(fenetre).toContainText('Un nouveau ticket est tiré tout de suite');
    await fenetre.getByLabel(/Motif/).fill('Pas abonné');
    await fenetre.getByRole('button', { name: 'Retirer et relancer le tirage' }).click();
    await expect(toast(page, 'N° 0012 retiré : nouveau tirage en direct')).toBeVisible();
    expect(corpsVers(api, 'POST', `${CONCOURS}/draws/tour-1/reject`)).toEqual([{ reason: 'Pas abonné' }]);

    // Tour 2 : un autre ticket, sans pseudo Instagram
    await expect(panneau.getByText('N° 0011 · Lucas Khelifi')).toBeVisible();
    await expect(panneau.getByText('Ticket tiré · tour 2')).toBeVisible();
    await expect(panneau.getByText('Sans pseudo Instagram')).toBeVisible();
    const tours = panneau.getByRole('list', { name: 'Tours précédents' });
    await expect(tours.getByRole('listitem')).toHaveCount(1);
    await expect(tours).toContainText('Tour 1');
    await expect(tours).toContainText('N° 0012');
    await expect(tours).toContainText('Théo Martin');
    await expect(tours).toContainText('retiré');
    await expect(panneau.getByRole('checkbox', { name: 'Abonné à @dhomebarber_74' })).not.toBeChecked();
    await expect(panneau.getByRole('button', { name: 'Conforme' })).toBeDisabled();
  });

  test('0 identification exigée : pas de coche des identifications, « Conforme » avec la seule coche « Abonné »', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'live', participants: 22, spinMs: 500 });
    api.concours.concours.min_tags = 0;
    api.concours.tirer();
    await connecter(ADMIN);
    await page.goto('/admin/concours');
    const panneau = direct(page);
    await expect(panneau.getByText('N° 0012 · Théo Martin')).toBeVisible();
    await expect(panneau.getByRole('checkbox')).toHaveCount(1);
    await expect(panneau.getByText(/identifications sous le post/)).toHaveCount(0);
    const conforme = panneau.getByRole('button', { name: 'Conforme' });
    await expect(conforme).toBeDisabled();
    await expect(panneau.getByText('« Conforme » s’active quand l’abonnement est coché.')).toBeVisible();
    await panneau.getByRole('checkbox', { name: 'Abonné à @dhomebarber_74' }).check();
    await expect(conforme).toBeEnabled();
    await expect.poll(() => api.concours.tourEnCours().check_follow).toBe(true);
    await conforme.click();
    await page.getByRole('alertdialog', { name: 'Confirmer le gagnant ?' }).getByRole('button', { name: 'Confirmer le gagnant' }).click();
    await expect(toast(page, 'Gagnant confirmé : N° 0012')).toBeVisible();
    expect(api.concours.concours.status).toBe('done');
  });

  test('coupure réseau pendant « Lancer le tirage » : le tirage est peut-être parti, la page le dit', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'live', participants: 8 });
    api.surcharger('POST', `${CONCOURS}/draw`, () => RESEAU_COUPE);
    await connecter(ADMIN);
    await page.goto('/admin/concours');
    await direct(page).getByRole('button', { name: 'Lancer le tirage maintenant' }).click();
    await page.getByRole('alertdialog', { name: 'Lancer le tirage maintenant ?' }).getByRole('button', { name: 'Lancer le tirage' }).click();
    await expect(toast(page, 'Pas de connexion internet : l’action est peut-être passée.')).toBeVisible();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(direct(page).getByRole('button', { name: 'Lancer le tirage maintenant' })).toBeEnabled();
  });

  test('barber : aucune entrée de menu, la page le renvoie, aucune lecture du concours', async ({ page, api, connecter }) => {
    api.concours.creer();
    api.comptes.push({ ...KEVIN, motDePasse: 'x', birth_date: null, photo_url: null, created_date: '2026-01-15T10:00:00.000Z' });
    await connecter(KEVIN);
    await page.goto('/admin/concours');
    // Renvoyé par la mise en page admin vers sa première page (« Mon espace »)
    await expect(page).toHaveURL(/\/admin\/me$/);
    await expect(page.locator('aside').getByRole('link', { name: 'Mon espace' })).toHaveCount(1);
    await expect(page.locator('aside').getByRole('link', { name: 'Concours', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Jeu concours' })).toHaveCount(0);
    expect(api.requetesVers('GET', '/contests/admin')).toHaveLength(0);
  });

  test('concours coupé (CONTEST=off) : la page le dit, l\'entrée du menu disparaît', async ({ page, api, connecter }) => {
    api.donnees.parametresPublics.features.contest = false;
    await connecter(ADMIN);
    await page.goto('/admin/concours');
    await expect(page.getByText('Le jeu concours est coupé')).toBeVisible();
    // Paramètres publics lus (les entrées des autres drapeaux sont là), celle du concours non
    await expect(page.locator('aside').getByRole('link', { name: 'Abonnements', exact: true })).toHaveCount(1);
    await expect(page.locator('aside').getByRole('link', { name: 'Concours', exact: true })).toHaveCount(0);
    await expect(creation(page)).toHaveCount(0);
  });
});

test.describe('Jeu concours : admin à 1366 px', () => {
  test.use({ viewport: { width: 1366, height: 900 } });

  test('deux colonnes, tableau des participants, sans défilement horizontal', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer({ participants: 60 });
    api.concours.reactions.delete('participant3@exemple.fr'); // ❤️ retirée : plus valable
    await connecter(ADMIN);
    await page.goto('/admin/concours');

    await expect(direct(page).getByText(/^Tirage à 10:00 · notification à 09:55$/)).toBeVisible();
    const tableau = participants(page).getByRole('table', { name: 'Participants du concours' });
    await expect(tableau).toBeVisible();
    await expect(tableau.getByRole('columnheader')).toHaveText(['Ticket', 'Nom', 'Email', 'Instagram', 'Réaction', 'État', 'Action']);
    await expect(tableau.getByRole('row')).toHaveCount(51); // en-tête + 50 premières lignes
    const ligne3 = tableau.getByRole('row').filter({ hasText: 'N° 0003' });
    await expect(ligne3.getByRole('cell').nth(4)).toHaveText('Retirée');
    await expect(ligne3.getByRole('cell').nth(5)).toHaveText('Non valable');
    await expect(tableau.getByRole('row').filter({ hasText: 'N° 0001' }).getByRole('cell').nth(4)).toHaveText('❤️ Oui');
    await expect(compteur(page, 'Valables')).toContainText('59');
    await expect(compteur(page, 'Total')).toContainText('60');
    await participants(page).getByRole('button', { name: 'Afficher 10 de plus' }).click();
    await expect(tableau.getByRole('row')).toHaveCount(61);
    // Direct et réglages côte à côte
    const yDirect = (await direct(page).boundingBox()).y;
    const yReglages = (await page.getByRole('region', { name: 'Réglages' }).boundingBox()).y;
    expect(Math.abs(yDirect - yReglages)).toBeLessThan(4);
    await attendreSansDebordement(page, 'la page Concours à 1366 px');
    await capture(page, 'admin-1366-avant');
  });

  test('vérification d\'un tour à 1366 px', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'live', participants: 40, avecPostInstagram: true, spinMs: 800 });
    api.concours.tirer();
    await connecter(ADMIN);
    await page.goto('/admin/concours');
    await expect(direct(page).getByRole('button', { name: 'Conforme' })).toBeVisible();
    await direct(page).getByRole('checkbox', { name: 'Abonné à @dhomebarber_74' }).check();
    await expect.poll(() => api.concours.tourEnCours().check_follow).toBe(true);
    await attendreSansDebordement(page, 'le direct à 1366 px');
    await capture(page, 'admin-1366-verification');
  });

  test('création à 1366 px', async ({ page, connecter }) => {
    await connecter(ADMIN);
    await page.goto('/admin/concours');
    await expect(creation(page)).toBeVisible();
    await attendreSansDebordement(page, 'la création à 1366 px');
    await capture(page, 'admin-1366-creation');
  });
});

test.describe('Jeu concours : admin à 390 px', () => {
  test('cartes des participants, direct et réglages sans défilement horizontal', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer({ participants: 40 });
    await connecter(ADMIN);
    await page.goto('/admin/concours');
    await expect(participants(page).getByRole('list', { name: 'Participants du concours' }).getByRole('listitem')).toHaveCount(40);
    await expect(participants(page).getByRole('table')).toHaveCount(0);
    await expect(reglages(page).getByText('Publication en ligne')).toBeVisible();
    await attendreSansDebordement(page, 'la page Concours à 390 px');
    await capture(page, 'admin-390-avant');
  });
});
