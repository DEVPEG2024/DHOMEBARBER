// Accueil, « News Gang » (14 nov. 2026) : quand la dernière actu est un sondage, le vrai sondage du
// fil s'affiche (réponses, vote, pourcentages) au lieu de son texte de repli « 📊 Sondage : … ».
import { test, expect } from './support/test.js';
import { CLIENT, MEMBRES, publicationFil, sondageFil } from './support/donnees.js';
import { attendreSansDebordement } from './support/outils.js';

const QUESTION = 'Quelle couleur pour le hoodie ?';
const sondageAccueil = (page) => page.getByRole('group', { name: QUESTION });

test.describe('Accueil : sondage de « News Gang »', () => {
  test.beforeEach(async ({ connecter, api }) => {
    api.tables.Post.push(
      sondageFil({ id: 'p-sondage', question: QUESTION, reponses: ['Noir', 'Vert'], minutes: 30 }),
      publicationFil({ id: 'p-ancienne', auteur: MEMBRES.camille, content: 'Ma coupe du jour', minutes: 600 }),
    );
    api.fil.votes.push({ post_id: 'p-sondage', user_email: MEMBRES.lucas.email, option_id: 'a' });
    await connecter(CLIENT);
  });

  test('les réponses à la place du texte, le vote, puis le même vote dans le fil', async ({ page, api }) => {
    await page.goto('/');
    const reponses = sondageAccueil(page);
    await expect(reponses.getByRole('button')).toHaveText(['Noir', 'Vert']);
    await expect(page.getByText(/📊 Sondage/)).toHaveCount(0);
    await expect(page.getByText('1 vote · encore 2 jours')).toBeVisible();
    await expect(page.getByText("D'Home Barber", { exact: true })).toBeVisible();
    // Pas de résultats avant mon vote
    await expect(reponses.getByText(/\d+ %/)).toHaveCount(0);

    const vert = reponses.locator('[data-poll-option="b"]');
    await vert.click();
    await expect(vert).toHaveAttribute('aria-pressed', 'true');
    await expect(vert).toContainText('50 %');
    await expect(reponses.locator('[data-poll-option="a"]')).toContainText('50 %');
    await expect(page.getByText('2 votes · encore 2 jours · tu peux changer ton vote')).toBeVisible();
    expect(api.requetesVers('POST', '/feed/p-sondage/vote').map((r) => r.corps)).toEqual([{ option_id: 'b' }]);
    await attendreSansDebordement(page, "l'accueil");
    await page.setViewportSize({ width: 320, height: 700 });
    await attendreSansDebordement(page, "l'accueil à 320 px");
    await page.setViewportSize({ width: 390, height: 844 });

    await page.getByRole('link', { name: 'Voir le feed' }).click();
    await expect(page.locator('[data-post-id="p-sondage"] [data-poll-option="b"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('serveur sans fil v2 : la carte texte d\'avant', async ({ page, api }) => {
    api.donnees.parametresPublics.features.feedV2 = false;
    await page.goto('/');
    await expect(page.getByText(/📊 Sondage : Quelle couleur pour le hoodie \?/)).toBeVisible();
    await expect(sondageAccueil(page)).toHaveCount(0);
  });
});
