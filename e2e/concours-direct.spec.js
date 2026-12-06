// Jeu concours : tirage en direct, « le défilé des profils » (/concours/direct, contrat
// docs/fonctions/concours-contrat.md, sections 4 et 6). Faux serveur `api.concours`
// (e2e/support/fauxConcours.js) : 214 participants (tickets 1 à 214), ma participation = ticket 215
// avec `moi`. Animations réduites par défaut : pas de défilé, la carte gagnante apparaît à
// `reveal_at` ; un test rejoue le vrai défilé (animations permises) et mesure l'arrêt au centre.
import { test, expect, RESEAU_COUPE } from './support/test.js';
import { ADMIN, CLIENT } from './support/donnees.js';
import { attendreSansDebordement } from './support/outils.js';

const DIRECT = '/concours/direct';
const LIVE = '/contests/concours-1/live';
const PARAMETRES = '/api/apps/public/prod/public-settings/by-id/prod';
const MOI = { instagram: 'camille.dhb' };

const bande = (page) => page.getByRole('img', { name: /Bande des participants|La bande|Carte gagnante|Tirage en cours/ });
const carteGagnante = (page) => page.locator('[data-cl-winner]');
const coche = (page, texte) => page.getByRole('listitem').filter({ hasText: texte });

/** Écart (px) entre le centre de la carte et le repère au centre de la bande. */
async function ecartAuCentre(carte, laBande) {
  const c = await carte.boundingBox();
  const b = await laBande.boundingBox();
  return Math.abs((c.x + c.width / 2) - (b.x + b.width / 2));
}

/** Nom court du faux serveur pour un ticket (« Théo R. » pour le 87). */
const nomDuTicket = (api, ticket) => {
  const l = api.concours.lignes.find((x) => x.ticket === ticket);
  const [p, ...r] = l.name.split(' ');
  return `${p} ${r[r.length - 1][0]}.`;
};

test.describe('Jeu concours : tirage en direct', () => {
  test('attente (5 dernières minutes) : compte à rebours, ma carte entourée au centre, participants, spectateurs', async ({ page, api, connecter }) => {
    // Initiales de ma carte comme le serveur : premier et dernier mot (« Camille Marie Test » → « CT »)
    api.comptes.find((c) => c.email === CLIENT.email).full_name = 'Camille Marie Test';
    api.concours.creer({ phase: 'soon', moi: MOI });
    await connecter(CLIENT);
    await page.goto(DIRECT);

    await expect(page.getByRole('heading', { name: 'Tirage en direct' })).toBeVisible();
    await expect(page.getByText('Maillot Vice City #6')).toBeVisible();
    await expect(page.getByText('EN DIRECT', { exact: true })).toBeVisible();
    const minuteur = page.getByRole('timer');
    await expect(minuteur).toHaveText(/^0[34]:\d\d$/);
    await expect(minuteur).toHaveAttribute('aria-label', /^Tirage dans [34] min \d+ s$/);
    await expect(page.getByText(/^avant le tirage de \d\d:\d\d$/)).toBeVisible();

    // Ma carte (ticket 215) n'est pas dans la bande du serveur (tickets 1 à 40) : ajoutée, au centre
    const laBande = bande(page);
    await expect(laBande).toHaveAttribute('aria-label', /ta carte N° 0215 est entourée/);
    const maCarte = page.locator('[data-ticket="215"]');
    await expect(maCarte).toHaveCount(1);
    await expect(maCarte).toContainText('N° 0215');
    await expect(maCarte).toContainText('CT'); // initiales, jamais le nom
    await expect(maCarte).toHaveCSS('border-top-color', 'rgb(255, 255, 255)'); // entourée de blanc
    expect(await ecartAuCentre(maCarte, laBande)).toBeLessThanOrEqual(1);
    await expect(page.getByText('Ta carte est dans le défilé')).toBeVisible();
    await expect(page.getByText(/^215 participants · le défilé démarre à \d\d:\d\d$/)).toBeVisible();
    await expect(page.getByText('138 regardent')).toBeVisible();

    // Jamais de nom sur une carte : photo ou initiales + numéro
    const textes = await page.locator('[data-ticket]').allInnerTexts();
    for (const t of textes) expect(t.replace(/\s+/g, ' ').trim()).toMatch(/^([A-Z]{1,2} )?N° \d{4}$/);

    // La croix quitte le direct vers le fil
    await page.getByRole('button', { name: 'Quitter le direct' }).click();
    await expect(page).toHaveURL(/\/feed$/);
  });

  test('attente longue, sans participation : jours restants, « Participer dans News Gang »', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'open' });
    await connecter(CLIENT);
    await page.goto(DIRECT);

    await expect(page.getByText('TIRAGE À VENIR')).toBeVisible();
    await expect(page.getByRole('timer')).toHaveText(/^1[78] j \d\d h$/);
    await expect(page.getByText(/^avant le tirage du /)).toBeVisible();
    await expect(page.getByText('Tu n’as pas de carte dans ce tirage')).toBeVisible();
    await expect(page.getByText('214 participants', { exact: true })).toBeVisible();
    await expect(page.locator('[data-ticket="215"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Participer dans News Gang' }).click();
    await expect(page).toHaveURL(/\/feed$/);
  });

  test('l’équipe regarde sans carte', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'soon' });
    await connecter(ADMIN);
    await page.goto(DIRECT);
    await expect(page.getByText('L’équipe du salon ne participe pas : profite du direct !')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Participer dans News Gang' })).toHaveCount(0);
  });

  test('après l’heure sans tour : « Le tirage va commencer… »', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'live', moi: MOI });
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByText('Le tirage va commencer…')).toBeVisible();
    await expect(page.getByRole('timer')).toHaveCount(0);
    await expect(page.getByText('Ta carte est dans le défilé')).toBeVisible();
  });

  test('tirage : défilé, puis arrêt pile sur le ticket tiré, nom affiché à l’arrêt seulement', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'live', spinMs: 4000 });
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByText('Le tirage va commencer…')).toBeVisible();

    api.concours.tirer({ ticket: 87 });
    const nom = nomDuTicket(api, 87);
    // Animations réduites : pas de défilé, bande atténuée sous une carte « ? » (aucune carte
    // quelconque immobile sous le repère), puis la carte gagnante à `reveal_at`
    await expect(page.getByRole('heading', { name: 'Tirage en cours…' })).toBeVisible();
    await expect(bande(page)).toHaveAttribute('aria-label', 'Tirage en cours : la carte gagnante s’affiche dans un instant');
    const opaciteBande = await page.evaluate(() => getComputedStyle(document.querySelector('[data-ticket]').parentElement).opacity);
    expect(Number(opaciteBande)).toBeLessThan(0.3);
    await expect(page.getByText('Une seule s’arrête au centre')).toBeVisible();
    await expect(page.getByText(nom)).toHaveCount(0);

    await expect(page.getByRole('heading', { name: 'STOP !' })).toBeVisible();
    await expect(carteGagnante(page)).toHaveAttribute('data-ticket', '87');
    await expect(carteGagnante(page)).toContainText('N° 0087');
    await expect(bande(page)).toHaveAttribute('aria-label', 'La bande s’est arrêtée sur la carte N° 0087');
    expect(await ecartAuCentre(carteGagnante(page), bande(page))).toBeLessThanOrEqual(1);
    await expect(page.getByText(nom, { exact: true })).toBeVisible();
    // Le nom n'est jamais écrit sur une carte
    await expect(page.locator('[data-ticket]').filter({ hasText: nom.split(' ')[0] })).toHaveCount(0);
    await expect(page.getByText('C’est ta carte !')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Le salon vérifie en direct l’abonnement et les identifications' })).toBeVisible();
    // Le ticket tiré n'apparaît qu'une fois dans la bande (index 50)
    await expect(page.locator('[data-ticket="87"]')).toHaveCount(1);
  });

  test('« C’est ta carte ! » et coches de la vérification qui s’allument en direct', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'live', moi: MOI, spinMs: 1200 });
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByText('Le tirage va commencer…')).toBeVisible();

    api.concours.tirer({ moi: true });
    await expect(page.getByText('C’est ta carte !')).toBeVisible();
    await expect(carteGagnante(page)).toHaveAttribute('data-ticket', '215');
    await expect(page.getByText('Camille T.', { exact: true })).toBeVisible();

    // La réaction est déjà vérifiée par l'app : seules l'abonnement et les identifications
    await expect(page.getByRole('heading', { name: 'Le salon vérifie en direct l’abonnement et les identifications' })).toBeVisible();
    await expect(page.getByText('A liké la publication')).toHaveCount(0);
    await expect(coche(page, 'Abonné à @dhomebarber_74')).toContainText('en cours');
    await expect(coche(page, '3 identifications sous le post')).toContainText('en cours');

    api.concours.cocher({ follow: true });
    await expect(coche(page, 'Abonné à @dhomebarber_74')).toContainText(': validé');
    await expect(coche(page, '3 identifications sous le post')).toContainText('en cours');

    api.concours.cocher({ tags: true });
    await expect(coche(page, '3 identifications sous le post')).toContainText(': validé');
  });

  test('gagnant confirmé, vu par le gagnant : « C’est toi, Camille ! »', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'live', moi: MOI, spinMs: 1000 });
    api.concours.tirer({ moi: true });
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByText('C’est ta carte !')).toBeVisible();

    api.concours.cocher({ follow: true, tags: true }).confirmer();
    await expect(page.getByRole('heading', { name: /C’est toi,\s*Camille !/ })).toBeVisible();
    await expect(page.getByText('GAGNANT CONFIRMÉ')).toBeVisible();
    await expect(page.getByText('Le lot est à toi !')).toBeVisible();
    await expect(page.getByText('Ticket N° 0215 · validé par le salon')).toBeVisible();
    await expect(page.getByText('Passe au salon dans les 30 jours pour récupérer ton lot.')).toBeVisible();
    await page.getByRole('button', { name: 'Retour au fil' }).click();
    await expect(page).toHaveURL(/\/feed$/);
  });

  test('gagnant confirmé, vu par un autre participant : « Le gagnant est … »', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'live', moi: MOI, spinMs: 1000 });
    api.concours.tirer({ ticket: 87 });
    const nom = nomDuTicket(api, 87);
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByRole('heading', { name: 'STOP !' })).toBeVisible();

    api.concours.cocher({ follow: true, tags: true }).confirmer();
    await expect(page.getByRole('heading', { name: `Le gagnant est ${nom}` })).toBeVisible();
    await expect(page.getByText('GAGNANT CONFIRMÉ')).toBeVisible();
    await expect(carteGagnante(page)).toHaveAttribute('data-ticket', '87');
    await expect(page.getByText('Merci d’avoir participé !')).toBeVisible();
    await expect(page.getByRole('heading', { name: /C’est toi/ })).toHaveCount(0);
  });

  test('concours déjà tiré : le gagnant tout de suite', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'done' });
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByRole('heading', { name: `Le gagnant est ${nomDuTicket(api, 87)}` })).toBeVisible();
  });

  test('retrait : bandeau « Participation non conforme : nouveau tirage », puis nouveau défilé et nouvel arrêt', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'live', spinMs: 1000 });
    api.concours.tirer({ ticket: 87 });
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByText(nomDuTicket(api, 87), { exact: true })).toBeVisible();

    // Le nouveau tour défile 6 s : la page le voit forcément avant l'arrêt (relue toutes les 1,5 s)
    api.concours.spinMs = 6000;
    api.concours.retirer('Pas abonné');
    const nouveau = api.concours.tourEnCours();
    expect(nouveau.ticket).not.toBe(87);
    await expect(page.getByText('Participation non conforme : nouveau tirage')).toBeVisible();
    await expect(page.getByText('Le N° 0087 est retiré. Une nouvelle carte est tirée, en direct.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tirage en cours…' })).toBeVisible();

    await expect(page.getByRole('heading', { name: 'STOP !' })).toBeVisible({ timeout: 10_000 });
    await expect(carteGagnante(page)).toHaveAttribute('data-ticket', String(nouveau.ticket));
    await expect(page.getByText(nomDuTicket(api, nouveau.ticket), { exact: true })).toBeVisible();
    await expect(page.getByText('Le N° 0087 a été retiré : participation non conforme.')).toBeVisible();
  });

  test('panne réseau : « Pas de connexion internet » et Réessayer, jamais un écran vide', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'soon', moi: MOI });
    let coupe = true;
    api.surcharger('GET', LIVE, () => (coupe ? RESEAU_COUPE : undefined));
    await connecter(CLIENT);
    await page.goto(DIRECT);

    await expect(page.getByText('Pas de connexion internet')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tirage en direct' })).toHaveCount(0);
    // « Réessayer » relance la lecture (encore en panne ici : l'écran d'erreur reste)
    const avant = api.requetesVers('GET', LIVE).length;
    await page.getByRole('button', { name: 'Réessayer' }).click();
    await expect.poll(() => api.requetesVers('GET', LIVE).length).toBeGreaterThan(avant);
    await expect(page.getByText('Pas de connexion internet')).toBeVisible();

    // Le réseau revient : le direct reprend seul (relu toutes les 1,5 s)
    coupe = false;
    await expect(page.getByRole('heading', { name: 'Tirage en direct' })).toBeVisible();
    await expect(page.getByText('Ta carte est dans le défilé')).toBeVisible();
  });

  test('aucun concours, ou drapeau fermé : un message et le retour au fil', async ({ page, api, connecter }) => {
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByRole('heading', { name: 'Aucun tirage en direct' })).toBeVisible();

    api.donnees.parametresPublics.features.contest = false;
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Pas de tirage en direct' })).toBeVisible();
    await page.getByRole('button', { name: 'Retour au fil' }).click();
    await expect(page).toHaveURL(/\/feed$/);
  });

  test('sans identification exigée (`min_tags` = 0) : seule la coche de l’abonnement', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'live', spinMs: 1000 });
    api.concours.concours.min_tags = 0;
    api.concours.tirer({ ticket: 87 });
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByRole('heading', { name: 'Le salon vérifie en direct l’abonnement', exact: true })).toBeVisible();
    await expect(coche(page, 'Abonné à @dhomebarber_74')).toBeVisible();
    await expect(page.getByText(/identifications? sous le post/)).toHaveCount(0);
  });

  test('ma carte une seule fois : bande d’une seule personne complétée de cartes neutres, puis tirée', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'soon', participants: 0, moi: MOI, spinMs: 1000 });
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByText(/^1 participant · le défilé démarre à/)).toBeVisible();
    const maCarte = page.locator('[data-ticket="1"]');
    await expect(maCarte).toHaveCount(1);
    await expect(maCarte).toContainText('CT');
    await expect(page.locator('[data-cl-ghost]')).toHaveCount(8);

    api.concours.concours.draw_at = new Date(api.maintenant().getTime() - 1000).toISOString();
    api.concours.tirer({ moi: true });
    await expect(page.getByText('C’est ta carte !')).toBeVisible();
    await expect(maCarte).toHaveCount(1);
    await expect(carteGagnante(page)).toHaveAttribute('data-ticket', '1');
  });

  test('heure passée sans participation valable : « Aucune participation valable pour l’instant »', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'live', participants: 0 });
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByText('Aucune participation valable pour l’instant')).toBeVisible();
    await expect(page.getByText('Le tirage va commencer…')).toHaveCount(0);

    // Un seul participant, retiré : plus personne à tirer (le nom d'un tour retiré n'arrive jamais)
    api.concours.creer({ phase: 'live', participants: 1, spinMs: 800 });
    api.concours.tirer();
    await expect(page.getByRole('heading', { name: 'STOP !' })).toBeVisible();
    api.concours.retirer('Pas abonné');
    await expect(page.getByText('Participation non conforme', { exact: true })).toBeVisible();
    await expect(page.getByText('Aucune participation valable pour l’instant')).toBeVisible();
    await expect(page.getByText(nomDuTicket(api, 1))).toHaveCount(0);
  });

  test('concours annulé pendant le direct : « Ce tirage est annulé » et `/current` relu', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'soon', moi: MOI });
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByText('Ta carte est dans le défilé')).toBeVisible();
    const lectures = api.requetesVers('GET', '/contests/current').length;

    api.concours.concours.status = 'cancelled';
    await expect(page.getByRole('heading', { name: 'Ce tirage est annulé' })).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => api.requetesVers('GET', '/contests/current').length).toBeGreaterThan(lectures);
    await expect(page.getByText('Pas de connexion internet')).toHaveCount(0);
    await page.getByRole('button', { name: 'Retour au fil' }).click();
    await expect(page).toHaveURL(/\/feed$/);
  });

  test('panne en lisant le drapeau : « Pas de connexion », jamais « Pas de tirage »', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'soon', moi: MOI });
    let coupe = true;
    api.surcharger('GET', PARAMETRES, () => (coupe ? RESEAU_COUPE : undefined));
    await connecter(CLIENT);
    await page.goto(DIRECT);
    // Le drapeau est réessayé 3 fois (1 s, 2 s, 4 s) avant l'écran d'erreur
    await expect(page.getByText('Pas de connexion internet')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Pas de tirage en direct' })).toHaveCount(0);
    coupe = false;
    await page.getByRole('button', { name: 'Réessayer' }).click();
    await expect(page.getByText('Ta carte est dans le défilé')).toBeVisible();
  });

  test('la croix : retour en arrière depuis le fil, sinon le fil de l’équipe pour l’admin', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'soon', moi: MOI });
    await connecter(CLIENT);
    await page.goto('/feed');
    await page.getByRole('link', { name: 'Regarder le tirage' }).click();
    await expect(page).toHaveURL(/\/concours\/direct$/);
    await expect(page.getByText('Ta carte est dans le défilé')).toBeVisible();
    await page.getByRole('button', { name: 'Quitter le direct' }).click();
    await expect(page).toHaveURL(/\/feed$/);
    // Retour en arrière (et non une nouvelle page) : l'avant-dernière entrée est restée la page d'avant
    await page.goForward();
    await expect(page).toHaveURL(/\/concours\/direct$/);
  });

  test('la croix sans historique : l’admin retrouve le fil de l’équipe', async ({ page, api, connecter }) => {
    api.concours.creer({ phase: 'soon' });
    await connecter(ADMIN);
    await page.goto(DIRECT);
    await expect(page.getByText('L’équipe du salon ne participe pas : profite du direct !')).toBeVisible();
    await page.getByRole('button', { name: 'Quitter le direct' }).click();
    await expect(page).toHaveURL(/\/admin\/feed$/);
  });

  test('320 px : attente, arrêt et gagnant sans défilement horizontal', async ({ page, api, connecter }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    api.concours.creer({ phase: 'soon', moi: MOI, spinMs: 800 });
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByText('Ta carte est dans le défilé')).toBeVisible();
    await attendreSansDebordement(page, 'le direct en attente (320 px)');
    expect(await ecartAuCentre(page.locator('[data-ticket="215"]'), bande(page))).toBeLessThanOrEqual(1);

    // L'heure du tirage passée, le tour tombe sur moi
    api.concours.concours.draw_at = new Date(api.maintenant().getTime() - 1000).toISOString();
    api.concours.tirer({ moi: true });
    await expect(page.getByText('C’est ta carte !')).toBeVisible();
    await attendreSansDebordement(page, 'l’arrêt sur le gagnant (320 px)');

    api.concours.cocher({ follow: true, tags: true }).confirmer();
    await expect(page.getByText('GAGNANT CONFIRMÉ')).toBeVisible();
    await attendreSansDebordement(page, 'le gagnant (320 px)');
  });

  test('animations permises : la bande défile puis s’arrête pile au centre sur le ticket tiré', async ({ page, api, connecter }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    api.concours.creer({ phase: 'live', spinMs: 6000 });
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByText('Le tirage va commencer…')).toBeVisible();

    api.concours.tirer({ ticket: 87 });
    await expect(page.getByRole('heading', { name: 'Ça défile…' })).toBeVisible();
    await expect(page.getByText('Guette ton numéro, ça va ralentir')).toBeVisible();
    // La bande bouge (transform seulement) : la carte gagnante n'est pas encore au centre
    const carte = page.locator('[data-ticket="87"]');
    await expect(carte).toHaveCount(1);
    const x1 = (await carte.boundingBox()).x;
    await expect.poll(async () => (await carte.boundingBox()).x).not.toBe(x1);

    await expect(page.getByRole('heading', { name: 'STOP !' })).toBeVisible();
    await expect(carteGagnante(page)).toHaveAttribute('data-ticket', '87');
    // Après l'arrêt (et le grossissement de la carte), centre exact sous le repère
    await expect.poll(() => ecartAuCentre(carteGagnante(page), bande(page)), { timeout: 15_000 }).toBeLessThanOrEqual(1);
    await expect(page.getByText(nomDuTicket(api, 87), { exact: true })).toBeVisible();
  });

  test('animations permises, arrivé en cours de défilé : la bande reprend au bon endroit', async ({ page, api, connecter }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    api.concours.creer({ phase: 'live' });
    api.concours.tirer({ ticket: 87 });
    // Défilé de 12 s commencé il y a 6 s (heure du serveur) : courbe à 1 − 0,5³ = 87,5 % du trajet
    const tour = api.concours.tourEnCours();
    const t = api.maintenant().getTime();
    tour.drawn_at = new Date(t - 6000).toISOString();
    tour.reveal_at = new Date(t + 6000).toISOString();
    await connecter(CLIENT);
    await page.goto(DIRECT);
    await expect(page.getByRole('heading', { name: 'Ça défile…' })).toBeVisible();

    // Carte sous le repère d'après la position de la bande (92 px + 10 px par carte, départ sur la 4)
    const carteAuCentre = await page.evaluate(() => {
      const bandeEl = document.querySelector('[data-ticket]').parentElement;
      const m = new DOMMatrixReadOnly(getComputedStyle(bandeEl).transform);
      return (-m.m41 - 46) / 102;
    });
    expect(carteAuCentre).toBeGreaterThan(43);
    expect(carteAuCentre).toBeLessThanOrEqual(50);

    await expect(page.getByRole('heading', { name: 'STOP !' })).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => ecartAuCentre(carteGagnante(page), bande(page)), { timeout: 15_000 }).toBeLessThanOrEqual(1);
  });
});
