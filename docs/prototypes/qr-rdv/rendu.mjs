// Affiche « Prenez rendez-vous » : node docs/prototypes/qr-rdv/rendu.mjs <dossier de sortie>
// Remplace l'affiche dont le QR menait à qrco.de (« QR Code Generator », lien bloqué comme « potentiellement dangereux » le 15 déc. 2026).
// Le QR mène à https://dhomebarber.fr/app : iPhone → App Store, Android → Google Play, ordinateur → page
// avec les deux boutons (vercel.json, public/app.html). Le domaine est au salon : le QR n'expire jamais et
// sa destination se change sans réimprimer. Écrit affiche-rdv.png (2488 × 4000), affiche-rdv.pdf et
// qr-code-rdv.png (le QR seul, à coller sur une affiche déjà imprimée), seulement après relecture par jsQR.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { qrSvg as fabriquerQr, lireQr, RACINE, require } from '../qr-app/qr.mjs';

const ICI = dirname(fileURLToPath(import.meta.url));
const { chromium } = require('playwright');
const LIEN = 'https://dhomebarber.fr/app';
const SORTIE = resolve(process.argv[2] || resolve(ICI, 'sortie'));
mkdirSync(SORTIE, { recursive: true });

const qrSvg = fabriquerQr(LIEN);
const navigateur = await chromium.launch();
const lire = (src, tailles) => lireQr(navigateur, src, tailles, LIEN);
const echec = (quoi) => { console.error(`QR illisible : ${quoi}`); process.exit(1); };
const png64 = (f) => `data:image/png;base64,${readFileSync(f).toString('base64')}`;

// 1. Le QR seul, PNG 2048 px (fond transparent autour du carré blanc).
{
  const page = await navigateur.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 2 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${qrSvg.replace('width="1024" height="1024"', 'width="1024" height="1024" style="display:block"')}</body></html>`);
  await page.screenshot({ path: resolve(SORTIE, 'qr-code-rdv.png'), omitBackground: true, clip: { x: 0, y: 0, width: 1024, height: 1024 } });
  await page.close();
}
console.log('QR seul');
if ((await lire(png64(resolve(SORTIE, 'qr-code-rdv.png')), [100, 160, 300, 600, 1000, 1600])).length) echec('QR seul');

// 2. L'affiche, 622 × 1000 comme l'originale, rendue × 4.
const html = readFileSync(resolve(ICI, 'affiche.html'), 'utf8')
  .replace('<head>', `<head><base href="file://${RACINE}/">`)
  .replace('{{QR}}', qrSvg.replace(' width="1024" height="1024"', ''));
const temp = resolve(SORTIE, '.affiche-rendu.html');
writeFileSync(temp, html);
const page = await navigateur.newPage({ viewport: { width: 622, height: 1000 }, deviceScaleFactor: 4 });
await page.goto(`file://${temp}`, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
const polices = await page.evaluate(() => ['800 20px Inter', '400 20px Inter'].map((f) => document.fonts.check(f)));
if (polices.includes(false)) { console.error('Polices non chargées :', polices); process.exit(1); }
const deborde = await page.evaluate(() => { const p = document.querySelector('.page'); return p.scrollHeight - p.clientHeight; });
if (deborde > 0) console.warn(`Attention : le contenu dépasse l'affiche de ${deborde} px`);
await page.screenshot({ path: resolve(SORTIE, 'affiche-rdv.png'), clip: { x: 0, y: 0, width: 622, height: 1000 } });
await page.close();
rmSync(temp);

// 3. PDF = l'image posée sur une page aux mêmes proportions (15,55 × 25 cm).
{
  const p = await navigateur.newPage();
  await p.setContent(`<html><head><style>@page{size:155.5mm 250mm;margin:0}html,body{margin:0}img{display:block;width:155.5mm;height:250mm}</style></head><body><img src="${png64(resolve(SORTIE, 'affiche-rdv.png'))}"></body></html>`);
  await p.evaluate(() => document.images[0].decode());
  await p.pdf({ path: resolve(SORTIE, 'affiche-rdv.pdf'), preferCSSPageSize: true, printBackground: true });
  await p.close();
}
console.log('Affiche (PNG entier)');
if ((await lire(png64(resolve(SORTIE, 'affiche-rdv.png')), [622, 1000, 1500, 2488])).length) echec('affiche');
await navigateur.close();
console.log(`Fichiers dans ${SORTIE}`);
