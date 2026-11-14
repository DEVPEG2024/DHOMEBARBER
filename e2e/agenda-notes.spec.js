// Agenda : petite pastille jaune sur la carte d'un rendez-vous qui porte une note (14 nov. 2026),
// celle du client à la réservation ou celle de l'équipe. Les repères écrits par l'app ou le serveur
// (last minute repris, Last Minute automatique, carte cadeau, déplacement) ne comptent pas.
import { test, expect } from './support/test.js';
import { ADMIN, BARBERS, PRESTATIONS, rendezVous } from './support/donnees.js';
import { jour } from './support/temps.js';

const client = (prenom) => ({ full_name: `${prenom} Test`, email: `${prenom.toLowerCase()}.test@exemple.fr`, phone: '0611111111' });
const rdv = (id, prenom, barber, debut, champs = {}) => rendezVous({
  id, client: client(prenom), barber, prestations: [PRESTATIONS.coupe], date: jour(0), debut, ...champs,
});

const carte = (page, prenom) => page.locator('[data-block]', { hasText: `${prenom} Test` });
const pastille = (page, prenom) => carte(page, prenom).getByRole('img', { name: 'Note sur le rendez-vous' });

test.describe('Agenda : pastille jaune des notes', () => {
  test.beforeEach(async ({ connecter, api }) => {
    await connecter(ADMIN);
    api.tables.Appointment.push(
      rdv('note-client', 'Alice', BARBERS.kevin, '11:00', { notes: 'Allergique au gel fixant' }),
      rdv('note-equipe', 'Bruno', BARBERS.kevin, '12:00', { internal_notes: '[last_minute] Garder la longueur sur le dessus' }),
      rdv('reperes', 'Chloe', BARBERS.kevin, '13:00', {
        internal_notes: '[last_minute] Créneau libre publié automatiquement [Carte cadeau 4K7Q2M : 20,00 €]',
      }),
      rdv('sans-note', 'David', BARBERS.kevin, '14:00'),
    );
  });

  test('vue Jour : pastille avec une note du client ou de l\'équipe, jamais pour un repère automatique', async ({ page }) => {
    await page.goto(`/admin/agenda?view=day&date=${jour(0)}&barber=${BARBERS.kevin.id}`);

    await expect(pastille(page, 'Alice')).toBeVisible();
    await expect(carte(page, 'Alice')).toHaveAttribute('title', /Note : Allergique au gel fixant$/);
    await expect(pastille(page, 'Bruno')).toBeVisible();
    await expect(carte(page, 'Bruno')).toHaveAttribute('title', /Note : Garder la longueur sur le dessus$/);

    await expect(carte(page, 'Chloe')).toBeVisible();
    await expect(pastille(page, 'Chloe')).toHaveCount(0);
    await expect(carte(page, 'Chloe')).not.toHaveAttribute('title', /Note :/);
    await expect(carte(page, 'David')).toBeVisible();
    await expect(pastille(page, 'David')).toHaveCount(0);

    // La note se lit dans la fiche
    await carte(page, 'Alice').click();
    await expect(page.getByRole('dialog').getByText('Allergique au gel fixant')).toBeVisible();
  });

  test('vue Semaine sur téléphone : la pastille tient dans la carte étroite', async ({ page }) => {
    await page.goto(`/admin/agenda?view=week&date=${jour(0)}&barber=${BARBERS.kevin.id}`);

    const boite = await carte(page, 'Alice').boundingBox();
    const point = await pastille(page, 'Alice').boundingBox();
    expect(point.width).toBeGreaterThan(0);
    expect(point.x + point.width).toBeLessThanOrEqual(boite.x + boite.width);
    expect(point.y + point.height).toBeLessThanOrEqual(boite.y + boite.height);
    await expect(pastille(page, 'David')).toHaveCount(0);
  });
});
