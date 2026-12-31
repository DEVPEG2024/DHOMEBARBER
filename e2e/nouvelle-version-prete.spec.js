// « Nouvelle version prête » dans les apps (LiveUpdateNotice.jsx, src/lib/liveUpdate.js) : l'app se
// croit sur Android (faux pont Capacitor, module de mise à jour simulé), le manifeste de
// dhomebarber.fr annonce une version plus récente.
import { test, expect } from './support/test.js';
import { CLIENT } from './support/donnees.js';

const NOUVELLE = '20991231120000-abc1234';
const H = 'a'.repeat(64);

async function fausseApp(page, { active = 'builtin', reloadEchoue = false, build = '25' } = {}) {
  await page.addInitScript(({ active, reloadEchoue, build }) => {
    window.appels = [];
    // Fenêtre des notifications déjà vue : elle passerait par-dessus le message
    localStorage.setItem('dhb-notif-prompt', JSON.stringify({ denied: { count: 2, last: 0 } }));
    const reponses = {
      CapacitorUpdater: {
        notifyAppReady: () => ({ bundle: { id: active } }),
        getFailedUpdate: () => ({}),
        list: () => ({ bundles: [] }),
        download: (o) => ({ id: 'recue', version: o.version, status: 'success' }),
        next: (o) => ({ id: o.id }),
        reload: () => { if (reloadEchoue) throw new Error('Reload failed'); return {}; },
      },
      App: { getInfo: () => ({ build, version: '1.0.24' }) },
      PushNotifications: { checkPermissions: () => ({ receive: 'denied' }), requestPermissions: () => ({ receive: 'denied' }), register: () => ({}) },
      StatusBar: { setStyle: () => ({}), setBackgroundColor: () => ({}) },
      SplashScreen: { hide: () => ({}) },
      Keyboard: {},
      Haptics: { impact: () => ({}) },
    };
    window.androidBridge = { postMessage() {} };
    window.Capacitor = {
      PluginHeaders: Object.entries(reponses).map(([name, m]) => ({
        name,
        methods: [...Object.keys(m).map((n) => ({ name: n, rtype: 'promise' })),
          { name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'callback' }],
      })),
      nativePromise: async (plugin, methode, options) => {
        window.appels.push({ plugin, methode, options });
        return reponses[plugin][methode](options || {});
      },
      nativeCallback: () => 'ecouteur',
    };
  }, { active, reloadEchoue, build });
}

async function manifeste(context, over = {}) {
  await context.route('https://dhomebarber.fr/ota/manifest.json**', (route) => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: {
      format: 1, version: NOUVELLE, content: 'c'.repeat(16), enabled: true,
      minNative: { ios: 22, android: 23 }, files: [{ path: 'index.html', hash: H }], ...over,
    },
  }));
}

const appels = (page, methode) => page.evaluate((m) => window.appels.filter((a) => a.methode === m), methode);
const message = (page) => page.getByText('Nouvelle version prête');

test('version téléchargée : le message propose « Actualiser », qui la prend tout de suite', async ({ page, context, connecter, api: _api }) => {
  await fausseApp(page);
  await manifeste(context);
  await connecter(CLIENT);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Réserver', exact: true }).last()).toBeVisible();
  await page.clock.runFor(5000);
  await expect(message(page)).toBeVisible();
  expect(await appels(page, 'next')).toHaveLength(1);
  expect(await appels(page, 'reload')).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE, animations: 'disabled' });

  // Jamais pendant une réservation ; de retour sur l'accueil, il est encore là
  await page.getByRole('link', { name: 'Réserver', exact: true }).last().click();
  await expect(page).toHaveURL(/\/booking/);
  await expect(message(page)).toHaveCount(0);
  await page.getByRole('link', { name: 'Accueil' }).click();
  await page.getByRole('button', { name: 'Actualiser' }).click();
  await expect.poll(async () => (await appels(page, 'reload')).length).toBe(1);
});

test('la croix cache le message, sans rien appliquer', async ({ page, context, connecter }) => {
  await fausseApp(page);
  await manifeste(context);
  await connecter(CLIENT);
  await page.goto('/');
  await page.clock.runFor(5000);
  await page.getByRole('status').filter({ hasText: 'Nouvelle version prête' }).getByRole('button', { name: 'Fermer' }).click();
  await expect(message(page)).toHaveCount(0);
  expect(await appels(page, 'reload')).toHaveLength(0);
});

test('rechargement impossible : le message dit de rouvrir l’app', async ({ page, context, connecter }) => {
  await fausseApp(page, { reloadEchoue: true });
  await manifeste(context);
  await connecter(CLIENT);
  await page.goto('/');
  await page.clock.runFor(5000);
  await page.getByRole('button', { name: 'Actualiser' }).click();
  await expect(page.getByText('Ferme l’app puis rouvre-la pour l’avoir.')).toBeVisible();
});

test('build du store trop ancien : ni téléchargement ni message', async ({ page, context, connecter }) => {
  await fausseApp(page, { build: '22' });
  await manifeste(context);
  await connecter(CLIENT);
  await page.goto('/');
  const lu = page.waitForResponse(/ota\/manifest\.json/);
  await page.clock.runFor(5000);
  await lu;
  await page.clock.runFor(1000);
  expect(await appels(page, 'download')).toHaveLength(0);
  await expect(message(page)).toHaveCount(0);
});

for (const [cas, active, refus, attendu] of [
  ['version reçue à distance', 'recue', false, 1],
  ['version du store', 'builtin', false, 0],
  ['mesure d’audience refusée', 'recue', true, 0],
]) {
  test(`version notée dans la mesure d’audience : ${cas}`, async ({ page, context, connecter, api, request }) => {
    const { version } = await (await request.get('/ota/version.json')).json();
    await fausseApp(page, { active });
    await manifeste(context, { enabled: false });
    if (refus) await page.addInitScript(() => localStorage.setItem('dhb-analytics-optout', '1'));
    await connecter(CLIENT);
    const notes = () => api.requetes.filter((r) => r.chemin === '/analytics/collect')
      .flatMap((r) => r.corps?.events || []).filter((e) => e.name === 'live_update_applied');
    await page.goto('/');
    await expect(page.locator('#root')).not.toBeEmpty();
    await expect.poll(() => appels(page, 'getFailedUpdate')).toHaveLength(1);
    await page.clock.runFor(20000);
    await expect.poll(() => notes().length).toBe(attendu);
    if (attendu) expect(notes()[0].props).toEqual({ version });
    // Une seule fois par appareil et par version
    await page.reload();
    await expect.poll(() => appels(page, 'getFailedUpdate')).toHaveLength(1);
    await page.clock.runFor(20000);
    await page.waitForTimeout(300);
    expect(notes()).toHaveLength(attendu);
  });
}
