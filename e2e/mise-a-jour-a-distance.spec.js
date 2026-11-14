// Mises à jour à distance des apps (docs/fonctions/mises-a-jour-a-distance.md) : le build écrit
// dist/ota/manifest.json et dist/ota/version.json (plugin `liveUpdateManifest` de vite.config.js) ;
// les apps lisent le premier sur
// dhomebarber.fr ; src/lib/liveUpdatePolicy.js décide s'il faut le télécharger. Le module natif ne
// tourne pas dans Chromium : on vérifie ici le manifeste servi, la règle de décision, et que le
// site lui-même ne s'en sert jamais.
import { createHash } from 'node:crypto';
import { test, expect } from './support/test.js';
import {
  LIVE_UPDATE_ORIGIN,
  decideUpdate,
  manifestEntries,
  parseManifest,
  parseVersionFile,
  versionTime,
} from '../src/lib/liveUpdatePolicy.js';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const H = 'a'.repeat(64);

function manifeste(over = {}) {
  return parseManifest({
    format: 1,
    version: '20261114120000-abc1234',
    content: 'c'.repeat(16),
    enabled: true,
    minNative: { ios: 22, android: 23 },
    files: [{ path: 'index.html', hash: H }, { path: 'assets/index-x.js', hash: 'b'.repeat(64) }],
    ...over,
  });
}

test.describe('Manifeste écrit par le build', () => {
  test('liste chaque fichier de l’app avec sa vraie empreinte, et la version à part du code', async ({ request }) => {
    const res = await request.get('/ota/manifest.json');
    expect(res.ok()).toBe(true);
    const brut = await res.json();
    const m = parseManifest(brut);
    expect(m, 'manifeste illisible pour l’app').not.toBeNull();
    expect(versionTime(m.version)).toMatch(/^20\d{12}$/);
    expect(m.minNative.ios).toBeGreaterThanOrEqual(22);
    expect(m.minNative.android).toBeGreaterThanOrEqual(23);
    if (process.env.LIVE_UPDATE !== 'off') expect(m.enabled).toBe(true);

    const chemins = m.files.map((f) => f.path);
    expect(chemins.filter((p) => p.startsWith('ota/')), 'le manifeste ne se liste pas lui-même').toEqual(['ota/version.json']);
    const app = chemins.filter((p) => !p.startsWith('ota/'));
    expect(app).toEqual([...app].sort());

    // version.json : même version et même contenu que le manifeste, listé avec sa vraie empreinte ;
    // `content` = empreinte de tous les fichiers de l'app (même contenu = pas de mise à jour)
    const versionBrute = await (await request.get('/ota/version.json')).body();
    const version = parseVersionFile(JSON.parse(versionBrute.toString('utf8')));
    expect(version).toEqual({ version: m.version, content: m.content });
    expect(m.files.find((f) => f.path === 'ota/version.json').hash).toBe(sha256(versionBrute));
    const lignes = m.files.filter((f) => !f.path.startsWith('ota/')).map((f) => `${f.path}:${f.hash}`).join('\n');
    expect(m.content).toBe(sha256(lignes).slice(0, 16));

    // index.html et tout ce qu'il charge sont dans la liste, avec l'empreinte du fichier servi
    const index = await (await request.get('/index.html')).body();
    expect(m.files.find((f) => f.path === 'index.html').hash).toBe(sha256(index));
    const charges = [...index.toString('utf8').matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)].map((x) => x[1]);
    expect(charges.length).toBeGreaterThan(0);
    for (const chemin of charges) {
      const fichier = m.files.find((f) => f.path === chemin);
      expect(fichier, `${chemin} absent du manifeste`).toBeTruthy();
      expect(fichier.hash).toBe(sha256(await (await request.get(`/${chemin}`)).body()));
    }

    // La version n'est jamais écrite dans le code : sinon presque tous les fichiers JS changeraient
    // à chaque build (cascade des imports de Vite), et chaque déploiement, même sans changement,
    // ferait retélécharger 5 Mo à chaque téléphone (mesuré sur le simulateur le 14 nov. 2026)
    const principal = charges.find((p) => /^assets\/index-[^/]+\.js$/.test(p));
    expect(principal).toBeTruthy();
    const code = (await (await request.get(`/${principal}`)).body()).toString('utf8');
    expect(code).not.toContain(m.version);
    expect(code).not.toContain(m.content);
  });

  test('un manifeste douteux est refusé', () => {
    expect(manifeste()).not.toBeNull();
    expect(manifeste({ format: 2 })).toBeNull();
    expect(manifeste({ version: '2026-11-14' })).toBeNull();
    expect(manifeste({ content: 'abc' }), 'empreinte du contenu invalide').toBeNull();
    expect(parseVersionFile({ version: '20261114120000-abc1234', content: 'c'.repeat(16) })).not.toBeNull();
    expect(parseVersionFile({ version: 'dev', content: 'c'.repeat(16) })).toBeNull();
    expect(manifeste({ files: [] })).toBeNull();
    expect(manifeste({ files: [{ path: 'assets/a.js', hash: H }] }), 'sans index.html').toBeNull();
    for (const path of ['../index.html', '/index.html', 'assets/../../x', 'a\\b', 'assets//x.js']) {
      expect(manifeste({ files: [{ path: 'index.html', hash: H }, { path, hash: H }] }), path).toBeNull();
    }
    expect(manifeste({ files: [{ path: 'index.html', hash: 'xyz' }] }), 'empreinte invalide').toBeNull();
    expect(manifeste({ files: [{ path: 'index.html', hash: H }, { path: 'index.html', hash: H }] }), 'doublon').toBeNull();
    expect(manifeste({ enabled: false }).enabled).toBe(false);
  });

  test('chaque fichier est demandé sur dhomebarber.fr seulement', () => {
    const m = manifeste({ files: [{ path: 'index.html', hash: H }, { path: 'badges/app store#1.svg', hash: H }] });
    const entrees = manifestEntries(m);
    expect(LIVE_UPDATE_ORIGIN).toBe('https://dhomebarber.fr');
    expect(entrees).toEqual([
      { file_name: 'index.html', file_hash: H, download_url: 'https://dhomebarber.fr/index.html' },
      { file_name: 'badges/app store#1.svg', file_hash: H, download_url: 'https://dhomebarber.fr/badges/app%20store%231.svg' },
    ]);
  });
});

test.describe('Décision de télécharger', () => {
  const STORE = '20261110090000-aaaaaaa'; // version embarquée par le build store
  const OTA = '20261112090000-bbbbbbb'; // version reçue à distance, qui tourne
  const base = { platform: 'ios', nativeBuild: 22, builtin: STORE, current: OTA };
  const raison = (opts) => decideUpdate({ ...base, ...opts }).reason;

  test('suit la version du site, jamais en dessous du build store', () => {
    expect(decideUpdate({ ...base, manifest: manifeste({ version: '20261114090000-ccccccc' }) }))
      .toEqual({ download: true, reason: 'follow_site' });
    expect(raison({ manifest: manifeste({ version: OTA }) })).toBe('up_to_date');
    // Déploiement sans changement de l'app (documentation) : autre heure, même contenu, rien
    expect(raison({ currentContent: 'c'.repeat(16), manifest: manifeste({ version: '20261114090000-ccccccc' }) })).toBe('up_to_date');
    expect(raison({ currentContent: 'd'.repeat(16), manifest: manifeste({ version: '20261114090000-ccccccc' }) })).toBe('follow_site');
    // Retour arrière sur Vercel : l'app suit, tant que ce n'est pas plus ancien que son build store
    expect(raison({ manifest: manifeste({ version: '20261111090000-ddddddd' }) })).toBe('follow_site');
    expect(raison({ manifest: manifeste({ version: '20261109090000-eeeeeee' }) })).toBe('older_than_store');
    // Sur la version du build store, le build Vercel du même commit (fait avant) ne se télécharge pas
    expect(raison({ current: STORE, manifest: manifeste({ version: '20261110085500-aaaaaaa' }) })).toBe('older_than_store');
    // Build store inconnu : plus récent seulement
    expect(raison({ builtin: null, manifest: manifeste({ version: '20261111090000-ddddddd' }) })).toBe('older_than_store');
    expect(raison({ builtin: null, manifest: manifeste({ version: '20261114090000-ccccccc' }) })).toBe('follow_site');
    expect(raison({ builtin: null, current: 'dev', manifest: manifeste() })).toBe('unknown_current');
  });

  test('respecte le build natif minimal, la coupure et les versions qui n’ont pas démarré', () => {
    const m = manifeste({ version: '20261114090000-ccccccc', minNative: { ios: 23, android: 24 } });
    expect(raison({ manifest: m })).toBe('native_too_old');
    expect(raison({ manifest: m, nativeBuild: 23 })).toBe('follow_site');
    expect(raison({ manifest: m, platform: 'android', nativeBuild: 23 })).toBe('native_too_old');
    expect(raison({ manifest: m, nativeBuild: 'abc' })).toBe('native_too_old');
    expect(raison({ manifest: manifeste({ version: '20261114090000-ccccccc', enabled: false }) })).toBe('disabled');
    expect(raison({ manifest: manifeste({ version: '20261114090000-ccccccc' }), failed: ['20261114090000-ccccccc'] })).toBe('failed_before');
    expect(raison({ manifest: manifeste(), platform: 'web' })).toBe('not_native');
    expect(raison({ manifest: null })).toBe('no_manifest');
  });
});

test('sur le site, l’app ne demande jamais le manifeste', async ({ page }) => {
  const demandes = [];
  page.on('request', (req) => { if (new URL(req.url()).pathname.startsWith('/ota/')) demandes.push(req.url()); });
  await page.goto('/');
  await expect(page.locator('#root')).not.toBeEmpty();
  await page.waitForTimeout(500);
  expect(demandes).toEqual([]);
});
