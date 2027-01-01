// Liste d'attente, page de l'admin (docs/fonctions/liste-attente.md, section 7).
import { test, expect, RESEAU_COUPE } from './support/test.js';
import { ADMIN, BARBERS, PRESTATIONS } from './support/donnees.js';
import { instantParis, jour } from './support/temps.js';
import { attendreSansDebordement, libelleJour } from './support/outils.js';

const inscrit = (id, barber, reste = {}) => ({
  id, email: `${id}@exemple.fr`, client_name: null, client_phone: null, employee_id: barber.id, employee_name: barber.name,
  service_ids: [PRESTATIONS.coupe.id], duration: PRESTATIONS.coupe.duration, from_date: jour(0), until_date: jour(5),
  created_at: instantParis(jour(-1), '22:06').toISOString(), last_slot: null, ...reste,
});
const TEL = '06 12 34 56 78';

function remplir(api) {
  api.attente.lignes.push(
    inscrit('lucas', BARBERS.dom, { client_name: 'Lucas Martin', client_phone: TEL, last_slot: { date: jour(2), time: '14:00', notified_at: instantParis(jour(0), '09:00').toISOString() } }),
    inscrit('thomas', BARBERS.dom, { client_name: 'Thomas Roche', from_date: jour(3), until_date: jour(3) }),
    inscrit('enzo', BARBERS.kevin, { client_name: 'Enzo Blanc', client_phone: '0655443322' }),
  );
  api.attente.terminees.push(inscrit('yanis', BARBERS.kevin, { client_name: 'Yanis Petit', status: 'booked', ended_at: instantParis(jour(0), '08:30').toISOString() }));
}

test.describe("Liste d'attente, admin", () => {
  for (const [nom, taille] of [['téléphone', { width: 320, height: 700 }], ['ordinateur', { width: 1366, height: 800 }]]) {
    test(`qui attend, chez qui, jusqu'à quand (${nom})`, async ({ page, api, connecter }) => {
      await page.setViewportSize(taille);
      await connecter(ADMIN);
      remplir(api);
      await page.goto('/admin/waitlist');
      await expect(page.getByRole('heading', { name: "Liste d'attente" })).toBeVisible();
      await expect(page.getByRole('tab', { name: 'En attente (3)' })).toHaveAttribute('aria-selected', 'true');
      const lucas = page.getByRole('listitem').filter({ hasText: 'Lucas Martin' });
      await expect(lucas).toContainText(`${BARBERS.dom.name} · ${PRESTATIONS.coupe.name}`);
      await expect(lucas).toContainText(`D'ici le ${libelleJour(jour(5))}`);
      await expect(lucas).toContainText(`Dernière place annoncée : le ${libelleJour(jour(2))} à 14:00`);
      await expect(lucas.getByRole('link', { name: 'Appeler Lucas Martin' })).toHaveAttribute('href', 'tel:0612345678');
      const thomas = page.getByRole('listitem').filter({ hasText: 'Thomas Roche' });
      await expect(thomas).toContainText(`Le ${libelleJour(jour(3))}`);
      await expect(thomas.getByRole('link', { name: 'Écrire à Thomas Roche' })).toHaveAttribute('href', 'mailto:thomas@exemple.fr');
      await attendreSansDebordement(page);

      await page.getByRole('button', { name: `${BARBERS.kevin.name} (1)` }).click();
      await expect(page.getByText('Enzo Blanc')).toBeVisible();
      await expect(lucas).toHaveCount(0);
      await page.getByRole('tab', { name: 'Terminées' }).click();
      const yanis = page.getByRole('listitem').filter({ hasText: 'Yanis Petit' });
      await expect(yanis).toContainText('RDV pris');
      await expect(yanis.getByRole('link')).toHaveCount(0);
    });
  }

  test('entrée du menu selon le serveur, liste vide', async ({ page, api, connecter }) => {
    await page.setViewportSize({ width: 1366, height: 800 });
    await connecter(ADMIN);
    await page.goto('/admin/clients');
    await page.getByRole('link', { name: "Liste d'attente" }).first().click();
    await expect(page.getByText("Personne n'est en liste d'attente.")).toBeVisible();
    api.donnees.parametresPublics.features.waitlistAdmin = false;
    await page.goto('/admin/clients');
    await expect(page.getByRole('link', { name: 'Clients', exact: true }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: "Liste d'attente" })).toHaveCount(0);
  });

  test('coupure réseau : Réessayer, jamais « Personne »', async ({ page, api, connecter }) => {
    await connecter(ADMIN);
    remplir(api);
    api.surcharger('GET', '/waitlist/admin', () => RESEAU_COUPE);
    await page.goto('/admin/waitlist');
    await expect(page.getByRole('button', { name: /Réessayer/ })).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("Personne n'est en liste d'attente.")).toHaveCount(0);
  });
});
