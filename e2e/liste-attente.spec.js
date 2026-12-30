// Liste d'attente par barber (30 déc. 2026) : inscription depuis l'écran Créneau, retrait depuis Mes
// rendez-vous, lien de la notification (droit à « Confirmer », place déjà prise, RDV à déplacer).
import { test, expect } from './support/test.js';
import { BARBERS, CLIENT, PRESTATIONS, rendezVous } from './support/donnees.js';
import { jour } from './support/temps.js';
import { attendreSansDebordement, echapper, libelleJour } from './support/outils.js';

const LIEN = `/booking?barber=${BARBERS.kevin.id}&services=${PRESTATIONS.coupe.id}`;
const lienNotif = (cle, heure) => `${LIEN}&date=${cle}&time=${encodeURIComponent(heure)}&liste=1`;
const INSCRIRE = "M'inscrire sur la liste d'attente";
const confirmer = (page) => page.getByRole('button', { name: 'Confirmer le rendez-vous' });

/** Kevin occupé toute la journée, de J+0 à J+(n-1). */
function remplir(api, n, debut = 0) {
  for (let i = debut; i < n; i += 1) {
    api.tables.Appointment.push({
      ...rendezVous({ id: `plein-${i}`, barber: BARBERS.kevin, prestations: [PRESTATIONS.coupe], date: jour(i), debut: '00:00' }),
      end_time: '23:59', total_duration: 1439, blocks_client: true,
    });
  }
}
const sansRdvDuClient = (api) => { api.tables.Appointment = api.tables.Appointment.filter((r) => r.client_email !== CLIENT.email); };

test.describe("Liste d'attente", () => {
  test('prochain créneau lointain : inscription, puis retrait depuis Mes rendez-vous', async ({ page, api, connecter }) => {
    await connecter(CLIENT);
    remplir(api, 4);
    await page.goto(LIEN);
    const carte = page.getByRole('region', { name: 'Plus tôt avec Kevin ?' });
    await expect(carte).toBeVisible();
    await expect(carte).toContainText('Le premier qui confirme a le rendez-vous.');
    await attendreSansDebordement(page);
    await carte.getByRole('button', { name: INSCRIRE }).click();
    await expect(page.getByText("Vous êtes sur la liste d'attente de Kevin")).toBeVisible();

    const [envoi] = api.requetesVers('POST', '/waitlist');
    expect(envoi.corps).toMatchObject({ employee_id: BARBERS.kevin.id, service_ids: [PRESTATIONS.coupe.id], from_date: jour(0) });
    // Veille du premier jour libre : au moins jusqu'au dernier jour plein
    expect(envoi.corps.until_date >= jour(3)).toBe(true);

    await page.goto('/appointments');
    const liste = page.getByRole('region', { name: "Liste d'attente" });
    await expect(liste).toContainText(`Kevin, d'ici le ${libelleJour(envoi.corps.until_date)}`);
    await liste.getByRole('button', { name: /^Me retirer/ }).click();
    await expect(liste).toHaveCount(0);
    expect(api.attente.lignes).toHaveLength(0);
  });

  test('un seul jour complet : inscription pour ce jour ; place demain : pas de carte', async ({ page, api, connecter }) => {
    await connecter(CLIENT);
    remplir(api, 3, 2);
    await page.goto(LIEN);
    await page.getByRole('region', { name: 'Choix du jour' })
      .getByRole('button', { name: new RegExp(`^${echapper(libelleJour(jour(2)))}`) }).click();
    await expect(page.getByText('Kevin est complet ce jour-là')).toBeVisible();
    await expect(page.getByRole('button', { name: INSCRIRE })).toHaveCount(0);
    await page.getByRole('button', { name: 'Me prévenir si une place se libère ce jour-là' }).click();
    await expect(page.getByText("Vous êtes sur la liste d'attente de Kevin")).toBeVisible();
    expect(api.attente.lignes[0]).toMatchObject({ from_date: jour(2), until_date: jour(2) });
  });

  test('serveur sans la liste, ou « Peu importe » : rien', async ({ page, api, connecter }) => {
    await connecter(CLIENT);
    remplir(api, 4);
    await page.goto(LIEN);
    await expect(page.getByRole('button', { name: INSCRIRE })).toBeVisible();
    await page.getByRole('button', { name: /Peu importe/ }).click();
    await expect(page.getByRole('button', { name: INSCRIRE })).toHaveCount(0);
    api.donnees.parametresPublics.features.waitlist = false;
    await page.goto(LIEN);
    await expect(page.getByRole('region', { name: 'Choix du jour' })).toBeVisible();
    await expect(page.getByRole('button', { name: /créneaux? libres?$/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: INSCRIRE })).toHaveCount(0);
  });

  test('notification : la place est déjà choisie, un seul bouton', async ({ page, api, connecter }) => {
    await connecter(CLIENT);
    sansRdvDuClient(api);
    await page.goto(lienNotif(jour(2), '15:00'));
    await expect(page.getByRole('heading', { name: 'Vérifiez et confirmez' })).toBeVisible();
    await expect(page.getByText('Elle est au premier qui confirme.')).toBeVisible();
    // Les étapes s'enchaînent d'un coup : le catalogue ne reste pas affiché par-dessus la confirmation
    await page.waitForTimeout(800);
    await expect(page.getByRole('button', { name: 'Choisir : Coupe', exact: true })).toHaveCount(0);
    await confirmer(page).click();
    await expect(page.getByRole('heading', { name: 'Rendez-vous confirmé' })).toBeVisible();
    expect(api.requetesVers('POST', '/entities/Appointment')[0].corps)
      .toMatchObject({ employee_id: BARBERS.kevin.id, date: jour(2), start_time: '15:00' });
  });

  test('notification ouverte trop tard : la place est prise, on le dit', async ({ page, api, connecter }) => {
    await connecter(CLIENT);
    remplir(api, 3, 2);
    await page.goto(lienNotif(jour(2), '15:00'));
    await expect(page.getByText("La place de 15:00 vient d'être prise. Vous serez prévenu si une autre se libère.")).toBeVisible();
    await expect(confirmer(page)).toHaveCount(0);
  });

  test('un autre client confirme juste avant : retour aux créneaux', async ({ page, api, connecter }) => {
    await connecter(CLIENT);
    sansRdvDuClient(api);
    await page.goto(lienNotif(jour(2), '15:00'));
    await expect(confirmer(page)).toBeEnabled();
    api.surcharger('POST', '/entities/Appointment', () => {
      remplir(api, 3, 2);
      return { status: 409, json: { error: "Ce créneau n'est plus disponible" } };
    });
    await confirmer(page).click();
    await expect(page.getByRole('heading', { name: 'Choisissez votre créneau' })).toBeVisible();
    await expect(page.getByText('Kevin est complet ce jour-là')).toBeVisible();
  });

  test('rendez-vous déjà pris plus tard chez ce barber : proposé en déplacement', async ({ page, api, connecter }) => {
    await connecter(CLIENT);
    sansRdvDuClient(api);
    api.tables.Appointment.push(rendezVous({
      id: 'apt-plus-tard', client: CLIENT, barber: BARBERS.kevin, prestations: [PRESTATIONS.coupe], date: jour(9), debut: '15:00',
    }));
    await page.goto(lienNotif(jour(2), '15:00'));
    await expect(confirmer(page)).toBeDisabled();
    await page.getByRole('button', { name: /^Déplacer plutôt celui du/ }).click();
    await expect(confirmer(page)).toBeEnabled();
    await confirmer(page).click();
    await expect(page.getByRole('heading', { name: 'Rendez-vous confirmé' })).toBeVisible();
    expect(api.requetesVers('POST', '/entities/Appointment')[0].corps).toMatchObject({ reschedule_of: 'apt-plus-tard', start_time: '15:00' });
  });
});
