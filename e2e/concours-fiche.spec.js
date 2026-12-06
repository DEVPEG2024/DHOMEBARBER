// Jeu concours : fiche épinglée de News Gang, fenêtre de participation, ticket, règlement dans
// l'app (contrat docs/fonctions/concours-contrat.md, section 6). Faux serveur `api.concours`
// (e2e/support/fauxConcours.js) ; horloge figée : mardi 10:00 (Paris).
import { test, expect, RESEAU_COUPE } from './support/test.js';
import { ADMIN, CLIENT, MEMBRES, publicationFil } from './support/donnees.js';
import { toast, attendreSansDebordement } from './support/outils.js';

const ENTRER = '/contests/concours-1/enter';
const RETIRER = '/contests/concours-1/leave';

/** La publication du fil liée au concours (`contests.post_id`) et une publication ordinaire. */
function remplirFil(api) {
  api.tables.Post.push(
    publicationFil({ id: 'post-concours', auteur: MEMBRES.salon, content: '🎁 JEU CONCOURS · MAILLOT VICE CITY #6 : like pour participer', minutes: 600 }),
    publicationFil({ id: 'p-yanis', auteur: MEMBRES.yanis, content: 'Merci Kevin pour la coupe !', minutes: 90 }),
  );
}

const fiche = (page) => page.getByRole('article', { name: 'Maillot Vice City #6' });
const corpsVers = (api, methode, chemin) => api.requetesVers(methode, chemin).map((r) => r.corps);

test.describe('Jeu concours : fiche épinglée du fil', () => {
  test('ouverte : en tête du fil, avant « Quoi de neuf », et la publication liée sort de la liste', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer();
    await connecter(CLIENT);
    await page.goto('/feed');

    const carte = fiche(page);
    await expect(carte).toBeVisible();
    await expect(carte.getByText('Épinglé · jeu concours')).toBeVisible();
    await expect(carte.getByRole('img', { name: /Affiche du jeu concours/ })).toBeVisible();
    await expect(carte.getByText(/^En direct · /)).toBeVisible();
    await expect(carte.getByText(/^1[78] J · \d\d H · \d\d MIN$/)).toBeVisible();
    await expect(carte.getByRole('list', { name: 'Les 4 conditions' }).getByRole('listitem')).toHaveCount(4);
    await expect(carte.getByRole('link', { name: 'Ouvrir @dhomebarber_74 sur Instagram' }))
      .toHaveAttribute('href', 'https://www.instagram.com/dhomebarber_74');
    await expect(carte.getByRole('button', { name: 'Like pour participer' })).toBeVisible();
    await expect(carte.getByText(/214\s*participants/)).toBeVisible();
    await expect(carte.getByRole('link', { name: 'Règlement' })).toHaveAttribute('href', '/concours/reglement');

    // Publication ordinaire visible, publication du concours retirée (doublon de la fiche)
    await expect(page.getByText('Merci Kevin pour la coupe !')).toBeVisible();
    await expect(page.getByText(/JEU CONCOURS · MAILLOT VICE CITY #6/)).toHaveCount(0);

    // Sous l'en-tête, au-dessus de la carte « Quoi de neuf » et du fil
    const yFiche = (await carte.boundingBox()).y;
    const yTitre = (await page.getByRole('heading', { level: 1, name: 'Ca dit quoi le Gang ?' }).boundingBox()).y;
    const yPost = (await page.getByText('Merci Kevin pour la coupe !').boundingBox()).y;
    expect(yFiche).toBeGreaterThan(yTitre);
    expect(yFiche).toBeLessThan(yPost);
  });

  test('drapeau `features.contest` faux : aucune fiche, la publication du concours reste dans le fil', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer();
    api.donnees.parametresPublics.features.contest = false;
    await connecter(CLIENT);
    await page.goto('/feed');

    await expect(page.getByText(/JEU CONCOURS · MAILLOT VICE CITY #6/)).toBeVisible();
    await expect(page.getByText('Merci Kevin pour la coupe !')).toBeVisible();
    await expect(fiche(page)).toHaveCount(0);
    await expect(page.getByText('Épinglé · jeu concours')).toHaveCount(0);
    expect(api.requetesVers('GET', '/contests/current')).toHaveLength(0);
  });

  test('aucun concours courant : pas de fiche, fil normal', async ({ page, api, connecter }) => {
    remplirFil(api);
    await connecter(CLIENT);
    await page.goto('/feed');
    await expect(page.getByText(/JEU CONCOURS · MAILLOT VICE CITY #6/)).toBeVisible();
    await expect.poll(() => api.requetesVers('GET', '/contests/current').length).toBeGreaterThan(0);
    await expect(page.getByText('Épinglé · jeu concours')).toHaveCount(0);
  });

  test('participation complète : pseudo invalide refusé, règlement obligatoire, ticket « N° 0215 »', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer({ participants: 214 });
    await connecter(CLIENT);
    await page.goto('/feed');

    await fiche(page).getByRole('button', { name: 'Like pour participer' }).click();
    const fenetre = page.getByRole('dialog', { name: 'Presque fini !' });
    await expect(fenetre).toBeVisible();
    await expect(fenetre.getByText(/Donne ton @Instagram avec ton like : sans lui, le salon ne pourra pas vérifier ta participation si tu es tiré\./)).toBeVisible();
    await expect(fenetre.getByText(/ni organisateurs ni partenaires/)).toBeVisible();
    await expect(fenetre.getByText(/passe dans le défilé/)).toBeVisible();
    await expect(fenetre.getByRole('link', { name: 'Lire le règlement' })).toHaveAttribute('href', '/concours/reglement');
    await expect(fenetre.getByRole('link', { name: /S'abonner/ })).toHaveAttribute('href', 'https://www.instagram.com/dhomebarber_74');

    // Pseudo invalide : refusé sur l'appareil, rien n'est envoyé
    const champ = fenetre.getByLabel('Ton pseudo Instagram');
    await champ.fill('camille dhb !');
    await fenetre.getByRole('button', { name: 'Valider ma participation' }).click();
    await expect(fenetre.getByRole('alert')).toContainText("Ce pseudo Instagram n'est pas valide");
    await expect(champ).toHaveAttribute('aria-invalid', 'true');

    // Pseudo valide, règlement pas coché : refusé, rien n'est envoyé
    await champ.fill('@Camille.DHB');
    await fenetre.getByRole('button', { name: 'Valider ma participation' }).click();
    await expect(fenetre.getByRole('alert')).toHaveText('Accepte le règlement pour participer.');
    expect(api.requetesVers('POST', ENTRER)).toHaveLength(0);

    await fenetre.getByLabel("J'ai lu le règlement et je l'accepte.").check();
    await fenetre.getByRole('button', { name: 'Valider ma participation' }).click();
    await expect(fenetre).toHaveCount(0);
    expect(corpsVers(api, 'POST', ENTRER)).toEqual([{ instagram: 'camille.dhb', accept_rules: true }]);

    // Ticket : numéro, pseudo, date du tirage, actions
    const carte = page.getByRole('article', { name: 'N° 0215' });
    await expect(carte).toBeVisible();
    await expect(carte.getByText('Tu participes')).toBeVisible();
    await expect(carte.getByText('@camille.dhb')).toBeVisible();
    await expect(carte.getByText(/^ENCORE 1[78] J · /)).toBeVisible();
    await expect(carte.getByRole('button', { name: 'Modifier mon pseudo' })).toBeVisible();
    await expect(carte.getByRole('button', { name: 'Inviter des potes' })).toBeVisible();
    await expect(carte.getByText(/215\s*participants/)).toBeVisible();
    await expect(toast(page, "C'est validé. Bonne chance, Camille !")).toBeVisible();

    // Modifier mon pseudo : même fenêtre, pseudo et règlement repris, même route
    await carte.getByRole('button', { name: 'Modifier mon pseudo' }).click();
    const modif = page.getByRole('dialog', { name: 'Ton pseudo Instagram' });
    await expect(modif.getByLabel('Ton pseudo Instagram')).toHaveValue('camille.dhb');
    await expect(modif.getByLabel("J'ai lu le règlement et je l'accepte.")).toBeChecked();
    await modif.getByLabel('Ton pseudo Instagram').fill('instagram.com/camille_74');
    await modif.getByRole('button', { name: 'Enregistrer mon pseudo' }).click();
    await expect(modif).toHaveCount(0);
    await expect(page.getByRole('article', { name: 'N° 0215' }).getByText('@camille_74')).toBeVisible();
    expect(corpsVers(api, 'POST', ENTRER)[1]).toEqual({ instagram: 'camille_74', accept_rules: true });
  });

  test('la croix ferme la fenêtre sans rien envoyer ; le fond ne la ferme pas', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer();
    await connecter(CLIENT);
    await page.goto('/feed');

    await fiche(page).getByRole('button', { name: 'Like pour participer' }).click();
    const fenetre = page.getByRole('dialog', { name: 'Presque fini !' });
    await expect(fenetre).toBeVisible();
    await page.mouse.click(195, 40);
    await expect(fenetre).toBeVisible();
    await fenetre.getByRole('button', { name: 'Fermer' }).click();
    await expect(fenetre).toHaveCount(0);
    expect(api.requetesVers('POST', ENTRER)).toHaveLength(0);
  });

  test('réagi sans pseudo (app ancienne, fil) : il participe déjà (ticket), bandeau « Ajoute ton @Instagram »', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer({ moi: 'like' });
    await connecter(CLIENT);
    await page.goto('/feed');

    // La réaction suffit : ticket affiché, jamais « Like pour participer »
    const carte = page.getByRole('article', { name: 'N° 0215' });
    await expect(carte.getByText('Tu participes')).toBeVisible();
    await expect(carte.getByText('Pseudo Instagram à ajouter')).toBeVisible();
    const bandeau = carte.getByRole('status').filter({ hasText: 'Ajoute ton @Instagram' });
    await expect(bandeau).toHaveText(/^Ajoute ton @Instagram : sans lui, le salon ne pourra pas vérifier ta participation si tu es tiré\./);
    await expect(page.getByRole('button', { name: 'Like pour participer' })).toHaveCount(0);
    await expect(page.getByText(/pour valider ta participation/)).toHaveCount(0);

    await carte.getByRole('button', { name: 'Ajouter mon @Instagram' }).click();
    const fenetre = page.getByRole('dialog', { name: 'Ton pseudo Instagram' });
    await expect(fenetre.getByLabel("J'ai lu le règlement et je l'accepte.")).not.toBeChecked();
    await fenetre.getByLabel('Ton pseudo Instagram').fill('camille.dhb');
    await fenetre.getByLabel("J'ai lu le règlement et je l'accepte.").check();
    await fenetre.getByRole('button', { name: 'Enregistrer mon pseudo' }).click();
    await expect(page.getByRole('article', { name: 'N° 0215' }).getByText('@camille.dhb')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Ajoute ton @Instagram' })).toHaveCount(0);
  });

  test('pseudo : lien de profil (m.instagram.com) accepté, lien de publication refusé', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer();
    await connecter(CLIENT);
    await page.goto('/feed');

    await fiche(page).getByRole('button', { name: 'Like pour participer' }).click();
    const fenetre = page.getByRole('dialog', { name: 'Presque fini !' });
    await fenetre.getByLabel("J'ai lu le règlement et je l'accepte.").check();
    await fenetre.getByLabel('Ton pseudo Instagram').fill('instagram.com/p/XYZ');
    await fenetre.getByRole('button', { name: 'Valider ma participation' }).click();
    await expect(fenetre.getByRole('alert')).toContainText("Ce pseudo Instagram n'est pas valide");
    expect(api.requetesVers('POST', ENTRER)).toHaveLength(0);

    await fenetre.getByLabel('Ton pseudo Instagram').fill('https://m.instagram.com/x');
    await fenetre.getByRole('button', { name: 'Valider ma participation' }).click();
    await expect(fenetre).toHaveCount(0);
    expect(corpsVers(api, 'POST', ENTRER)).toEqual([{ instagram: 'x', accept_rules: true }]);
    await expect(page.getByRole('article', { name: 'N° 0215' }).getByText('@x', { exact: true })).toBeVisible();
  });

  test('« Me retirer du jeu » : confirmation, réaction retirée, le bouton de participation revient (même ticket au retour)', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer({ moi: { instagram: 'camille.dhb' } });
    await connecter(CLIENT);
    await page.goto('/feed');

    const ticket = page.getByRole('article', { name: 'N° 0215' });
    await ticket.getByRole('button', { name: 'Me retirer du jeu' }).click();
    const confirmation = page.getByRole('dialog', { name: 'Me retirer du jeu ?' });
    await expect(confirmation).toContainText('N° 0215');
    // « Garder ma participation » : rien n'est envoyé
    await confirmation.getByRole('button', { name: 'Garder ma participation' }).click();
    await expect(confirmation).toHaveCount(0);
    expect(api.requetesVers('POST', RETIRER)).toHaveLength(0);

    await ticket.getByRole('button', { name: 'Me retirer du jeu' }).click();
    await page.getByRole('dialog', { name: 'Me retirer du jeu ?' }).getByRole('button', { name: 'Oui, me retirer du jeu' }).click();
    await expect(page.getByRole('dialog', { name: 'Me retirer du jeu ?' })).toHaveCount(0);
    expect(api.requetesVers('POST', RETIRER)).toHaveLength(1);
    await expect(toast(page, 'Tu es retiré du jeu')).toBeVisible();
    await expect(fiche(page).getByRole('button', { name: 'Like pour participer' })).toBeVisible();
    await expect(fiche(page).getByText(/214\s*participants/)).toBeVisible();

    // Retour avant le tirage : même numéro, pseudo et règlement redemandés
    await fiche(page).getByRole('button', { name: 'Like pour participer' }).click();
    const fenetre = page.getByRole('dialog', { name: 'Presque fini !' });
    await expect(fenetre.getByLabel('Ton pseudo Instagram')).toHaveValue('');
    await fenetre.getByLabel('Ton pseudo Instagram').fill('camille.dhb');
    await fenetre.getByLabel("J'ai lu le règlement et je l'accepte.").check();
    await fenetre.getByRole('button', { name: 'Valider ma participation' }).click();
    await expect(page.getByRole('article', { name: 'N° 0215' })).toBeVisible();
  });

  test('« Lire le règlement » depuis la fenêtre garde la saisie : la fenêtre se rouvre au retour', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer();
    await connecter(CLIENT);
    await page.goto('/feed');

    await fiche(page).getByRole('button', { name: 'Like pour participer' }).click();
    let fenetre = page.getByRole('dialog', { name: 'Presque fini !' });
    await fenetre.getByLabel('Ton pseudo Instagram').fill('camille.dhb');
    await fenetre.getByRole('link', { name: 'Lire le règlement' }).click();
    await expect(page).toHaveURL(/\/concours\/reglement$/);
    await page.getByRole('button', { name: 'Fermer le règlement' }).click();
    await expect(page).toHaveURL(/\/feed$/);

    fenetre = page.getByRole('dialog', { name: 'Presque fini !' });
    await expect(fenetre.getByLabel('Ton pseudo Instagram')).toHaveValue('camille.dhb');
    await fenetre.getByLabel("J'ai lu le règlement et je l'accepte.").check();
    await fenetre.getByRole('button', { name: 'Valider ma participation' }).click();
    await expect(page.getByRole('article', { name: 'N° 0215' }).getByText('@camille.dhb')).toBeVisible();
  });

  test('lecture du concours en panne : pas de fiche, la publication liée reste dans le fil', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer();
    api.surcharger('GET', '/contests/current', () => ({ status: 503, json: { error: 'Service indisponible' } }));
    await connecter(CLIENT);
    await page.goto('/feed');

    await expect(page.getByText(/JEU CONCOURS · MAILLOT VICE CITY #6/)).toBeVisible();
    await expect.poll(() => api.requetesVers('GET', '/contests/current').length).toBeGreaterThan(0);
    await expect(page.getByText('Épinglé · jeu concours')).toHaveCount(0);
  });

  test('compte de l\'équipe : fiche visible, « L\'équipe du salon ne participe pas », publication liée gardée (modération)', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer();
    await connecter(ADMIN);
    await page.goto('/feed');

    const carte = fiche(page);
    await expect(carte).toBeVisible();
    await expect(carte.getByRole('note')).toHaveText("L'équipe du salon ne participe pas");
    await expect(carte.getByRole('button', { name: 'Like pour participer' })).toHaveCount(0);
    // L'admin voit la publication liée dans le fil : ses commentaires restent à modérer
    await expect(page.getByText(/JEU CONCOURS · MAILLOT VICE CITY #6/)).toBeVisible();
  });

  test('admin dans l\'espace admin (/admin/feed) : fiche et publication liée', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer();
    await connecter(ADMIN);
    await page.goto('/admin/feed');
    await expect(fiche(page).getByRole('note')).toHaveText("L'équipe du salon ne participe pas");
    await expect(page.getByText(/JEU CONCOURS · MAILLOT VICE CITY #6/)).toBeVisible();
  });

  test('5 dernières minutes : « EN DIRECT », « Regarder le tirage » vers le direct', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer({ phase: 'soon', moi: { instagram: 'camille.dhb' } });
    await connecter(CLIENT);
    await page.goto('/feed');

    const carte = fiche(page);
    await expect(carte.getByText('En direct', { exact: true })).toBeVisible();
    await expect(carte.getByText(/^DANS 0\d MIN · \d\d S$/)).toBeVisible();
    await expect(carte.getByText(/Ton ticket\s*N° 0215\s*est dans le défilé/)).toBeVisible();
    await expect(carte.getByRole('link', { name: 'Regarder le tirage' })).toHaveAttribute('href', '/concours/direct');
    await expect(carte.getByRole('button', { name: 'Like pour participer' })).toHaveCount(0);
  });

  test('tirage commencé : « C\'EST MAINTENANT » ; un clic ouvre /concours/direct', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer({ phase: 'live' });
    await connecter(CLIENT);
    await page.goto('/feed');

    const carte = fiche(page);
    await expect(carte.getByText("C'EST MAINTENANT")).toBeVisible();
    await expect(carte.getByRole('button', { name: 'Participer avant le tirage' })).toHaveCount(0);
    await carte.getByRole('link', { name: 'Regarder le tirage' }).click();
    await expect(page).toHaveURL(/\/concours\/direct$/);
  });

  test('tirage fait : le gagnant (prénom + initiale + ticket) ; « C\'est toi ! » pour lui', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer({ phase: 'done', moi: { instagram: 'camille.dhb' } });
    await connecter(CLIENT);
    await page.goto('/feed');

    const carte = page.getByRole('article', { name: /^Gagnant : / });
    await expect(carte).toHaveAccessibleName('Gagnant : Théo R. · N° 0087');
    await expect(carte.getByText(/Pas cette fois, Camille\. Merci d'avoir joué ! Ton ticket : N° 0215\./)).toBeVisible();
    await expect(page.getByText("C'est toi !")).toHaveCount(0);
  });

  test('tirage fait, je suis le gagnant : « C\'est toi ! »', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer({ phase: 'live', moi: { instagram: 'camille.dhb' } });
    api.concours.tirer({ moi: true }).cocher({ follow: true, tags: true }).confirmer();
    await connecter(CLIENT);
    await page.goto('/feed');

    const carte = page.getByRole('article', { name: /Bravo Camille/ });
    await expect(carte.getByText("C'est toi !")).toBeVisible();
    await expect(carte.getByText('Camille T. · N° 0215')).toBeVisible();
    await expect(carte.getByRole('link', { name: 'Réserver ma prochaine coupe' })).toHaveAttribute('href', '/booking');
  });
});

test.describe('Jeu concours : règlement dans l\'app et lien du direct', () => {
  test('« Règlement » ouvre /concours/reglement (champs du concours, mention Apple / Google / Instagram), la croix revient au fil', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer({ avecPostInstagram: true });
    await connecter(CLIENT);
    await page.goto('/feed');

    await fiche(page).getByRole('link', { name: 'Règlement' }).click();
    await expect(page).toHaveURL(/\/concours\/reglement$/);
    const reglement = page.getByRole('region', { name: 'Règlement' });
    await expect(reglement.getByRole('heading', { level: 1, name: 'Règlement' })).toBeVisible();
    await expect(reglement.getByText('Jeu concours Maillot Vice City #6')).toBeVisible();
    await expect(reglement.getByRole('link', { name: '@dhomebarber_74' })).toHaveAttribute('href', 'https://www.instagram.com/dhomebarber_74');
    await expect(reglement.getByText(/identifier au moins 3 personnes en commentaire/)).toBeVisible();
    await expect(reglement.getByText(/ou sur dhomebarber\.fr avec son compte, aller dans News Gang et aimer \(❤️\) la publication du jeu concours ; toute autre réaction compte aussi\./)).toBeVisible();
    await expect(reglement.getByText(/le salon vérifie en direct l'abonnement et les identifications \(la réaction est vérifiée par l'app\)/)).toBeVisible();
    await expect(reglement.getByText(/Chacun peut se retirer du jeu jusqu'au tirage, avec « Me retirer du jeu »/)).toBeVisible();
    await expect(reglement.getByText(/au salon dans les 30 jours/)).toBeVisible();
    await expect(reglement.getByRole('link', { name: 'publication Instagram du jeu concours' }))
      .toHaveAttribute('href', 'https://www.instagram.com/p/concours-test/');
    await expect(reglement.getByText(/Maillot exclusif Vice City #6 · édition limitée\. Il n'est ni échangé/)).toBeVisible();
    await expect(reglement.getByText(/Apple, Google et Instagram \(Meta\) ne sont ni organisateurs, ni partenaires/)).toBeVisible();
    await expect(reglement.getByRole('link', { name: 'politique de confidentialité' })).toHaveAttribute('href', '/privacy.html');

    await reglement.getByRole('button', { name: 'Fermer le règlement' }).click();
    await expect(page).toHaveURL(/\/feed$/);
    await expect(fiche(page)).toBeVisible();
  });

  test('ouvert directement sans concours : message, lien vers le règlement public', async ({ page, api, connecter }) => {
    await connecter(CLIENT);
    await page.goto('/concours/reglement');
    await expect(page.getByText(/Aucun jeu concours en cours pour le moment/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'dhomebarber.fr/concours' }).first()).toHaveAttribute('href', 'https://dhomebarber.fr/concours');
    await page.getByRole('button', { name: 'Fermer le règlement' }).click();
    await expect(page).toHaveURL(/\/feed$/);
    expect(api.requetesVers('GET', '/contests/current').length).toBeGreaterThan(0);
  });

  test('règlement hors connexion : « Pas de connexion internet » et Réessayer, jamais « aucun jeu concours »', async ({ page, api, connecter }) => {
    api.concours.creer();
    let coupe = true;
    api.surcharger('GET', '/contests/current', () => (coupe ? RESEAU_COUPE : undefined));
    await connecter(CLIENT);
    await page.goto('/concours/reglement');

    const reglement = page.getByRole('region', { name: 'Règlement' });
    await expect(reglement.getByRole('alert')).toContainText('Pas de connexion internet');
    await expect(page.getByText(/Aucun jeu concours en cours/)).toHaveCount(0);

    coupe = false;
    await reglement.getByRole('button', { name: 'Réessayer' }).click();
    await expect(reglement.getByText(/Apple, Google et Instagram \(Meta\) ne sont ni organisateurs/)).toBeVisible();
    await expect(reglement.getByRole('alert')).toHaveCount(0);
  });

  test('/feed?concours=direct (push du tirage) ouvre le direct quand le concours est montré', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'soon' });
    await connecter(CLIENT);
    await page.goto('/feed?concours=direct');
    await expect(page).toHaveURL(/\/concours\/direct$/);
  });

  test('/feed?concours=direct sans concours montré : on reste sur le fil, paramètre retiré', async ({ page, api, connecter }) => {
    remplirFil(api);
    api.concours.creer({ phase: 'soon' });
    api.donnees.parametresPublics.features.contest = false;
    await connecter(CLIENT);
    await page.goto('/feed?concours=direct');
    await expect(page).toHaveURL(/\/feed$/);
    await expect(page.getByText('Merci Kevin pour la coupe !')).toBeVisible();
  });
});

test.describe('Jeu concours : petits écrans', () => {
  for (const largeur of [320, 390, 430]) {
    test(`${largeur} px : fiche, fenêtre et ticket sans défilement horizontal`, async ({ page, api, connecter }) => {
      await page.setViewportSize({ width: largeur, height: 760 });
      remplirFil(api);
      api.concours.creer({ avecPostInstagram: true });
      await connecter(CLIENT);
      await page.goto('/feed');

      await expect(fiche(page).getByRole('button', { name: 'Like pour participer' })).toBeVisible();
      await attendreSansDebordement(page, `la fiche du concours (${largeur} px)`);

      await fiche(page).getByRole('button', { name: 'Like pour participer' }).click();
      const fenetre = page.getByRole('dialog', { name: 'Presque fini !' });
      await expect(fenetre.getByRole('link', { name: /Ouvrir le post/ })).toBeVisible();
      await attendreSansDebordement(page, `la fenêtre de participation (${largeur} px)`);
      await fenetre.getByLabel('Ton pseudo Instagram').fill('camille.dhb');
      await fenetre.getByLabel("J'ai lu le règlement et je l'accepte.").check();
      await fenetre.getByRole('button', { name: 'Valider ma participation' }).click();

      const ticket = page.getByRole('article', { name: 'N° 0215' });
      await expect(ticket).toBeVisible();
      await attendreSansDebordement(page, `le ticket du concours (${largeur} px)`);
      // Le numéro du ticket tient sur une ligne, à côté du talon du tirage
      const numero = await ticket.getByRole('heading', { name: 'N° 0215' }).boundingBox();
      expect(numero.height).toBeLessThan(60);
    });
  }
});

/**
 * Polices réelles pour les captures (les tests reçoivent une réponse vide de Google Fonts) :
 * `CAPTURE_POLICES=<dossier>` (même format que e2e/snake-pages.spec.js : `fonts.css` et ses fichiers).
 */
async function policesLocales(page) {
  const dossier = process.env.CAPTURE_POLICES;
  if (!dossier) return;
  const { readFileSync } = await import('node:fs');
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: readFileSync(`${dossier}/fonts.css`, 'utf8') }));
  await page.route('https://fonts.gstatic.com/**', (route) => {
    const nom = new URL(route.request().url()).pathname.slice(1).replace(/\//g, '_');
    route.fulfill({ contentType: 'font/woff2', body: readFileSync(`${dossier}/${nom}`) });
  });
}

// Captures pour la revue (CAPTURE_CONCOURS=<dossier>) : chaque état de la fiche à 390 px
test('captures de la fiche à 390 px (CAPTURE_CONCOURS)', async ({ page, api, connecter }) => {
  test.skip(!process.env.CAPTURE_CONCOURS, 'captures seulement sur demande');
  const dossier = process.env.CAPTURE_CONCOURS;
  await policesLocales(page);
  remplirFil(api);
  await connecter(CLIENT);
  await page.setViewportSize({ width: 390, height: 844 });
  // Fenêtre arrivée (fondu fini) avant la capture
  const posee = (fenetre) => expect.poll(() => fenetre.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  const prendre = async (nom, cible) => {
    await page.evaluate(() => document.fonts.ready);
    await cible.screenshot({ path: `${dossier}/concours-${nom}-390.png` });
  };

  api.concours.creer({ avecPostInstagram: true });
  await page.goto('/feed');
  await expect(fiche(page)).toBeVisible();
  await prendre('fiche', fiche(page));
  await fiche(page).getByRole('button', { name: 'Like pour participer' }).click();
  const fenetre = page.getByRole('dialog', { name: 'Presque fini !' });
  await fenetre.getByLabel('Ton pseudo Instagram').fill('camille.dhb');
  await fenetre.getByLabel("J'ai lu le règlement et je l'accepte.").check();
  await posee(fenetre);
  await prendre('fenetre', page);
  await fenetre.getByRole('button', { name: 'Valider ma participation' }).click();
  await expect(fenetre).toHaveCount(0);
  await expect(page.getByRole('article', { name: 'N° 0215' })).toBeVisible();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 });
  await prendre('ticket', page.getByRole('article', { name: 'N° 0215' }));

  await page.getByRole('article', { name: 'N° 0215' }).getByRole('button', { name: 'Me retirer du jeu' }).click();
  await posee(page.getByRole('dialog', { name: 'Me retirer du jeu ?' }));
  await prendre('retrait', page);
  await page.getByRole('dialog', { name: 'Me retirer du jeu ?' }).getByRole('button', { name: 'Garder ma participation' }).click();
  await expect(page.getByRole('dialog', { name: 'Me retirer du jeu ?' })).toHaveCount(0);

  api.concours.creer({ moi: 'like' });
  await page.reload();
  await expect(page.getByRole('article', { name: 'N° 0215' }).getByRole('button', { name: 'Ajouter mon @Instagram' })).toBeVisible();
  await prendre('sans-pseudo', page.getByRole('article', { name: 'N° 0215' }));

  api.concours.creer({ phase: 'soon', moi: { instagram: 'camille.dhb' } });
  await page.reload();
  await expect(fiche(page).getByRole('link', { name: 'Regarder le tirage' })).toBeVisible();
  await prendre('direct', fiche(page));

  api.concours.creer({ phase: 'done', moi: { instagram: 'camille.dhb' } });
  await page.reload();
  await expect(page.getByRole('article', { name: /^Gagnant : / })).toBeVisible();
  await prendre('resultat', page.getByRole('article', { name: /^Gagnant : / }));

  api.concours.creer({ phase: 'live', moi: { instagram: 'camille.dhb' } });
  api.concours.tirer({ moi: true }).cocher({ follow: true, tags: true }).confirmer();
  await page.reload();
  await expect(page.getByRole('article', { name: /Bravo Camille/ })).toBeVisible();
  await prendre('gagnant', page.getByRole('article', { name: /Bravo Camille/ }));

  api.concours.creer({ avecPostInstagram: true });
  await page.goto('/concours/reglement');
  await expect(page.getByRole('region', { name: 'Règlement' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${dossier}/concours-reglement-390.png`, fullPage: true });
});
