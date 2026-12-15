// QR code « Télécharge l'app » et affiche A4 : node docs/prototypes/qr-app/rendu.mjs <dossier de sortie>
// Le QR mène à https://dhomebarber.fr/app, qui envoie un iPhone vers l'App Store et un Android vers Google Play
// (redirections de vercel.json, page public/app.html sinon). Chaque fichier n'est écrit qu'après une lecture
// réussie du QR par jsQR, à plusieurs tailles.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { qrSvg as fabriquerQr, lireQr, RACINE, require } from './qr.mjs';

const ICI = dirname(fileURLToPath(import.meta.url));
const { chromium } = require('playwright');
const LIEN = 'https://dhomebarber.fr/app';
const SORTIE = resolve(process.argv[2] || resolve(ICI, 'sortie'));
mkdirSync(SORTIE, { recursive: true });

// 1 et 2. QR stylé (qr.mjs).
const qrSvg = fabriquerQr(LIEN);

const navigateur = await chromium.launch();
const lire = (src, tailles) => lireQr(navigateur, src, tailles, LIEN);
const echec = (quoi) => { console.error(`QR illisible : ${quoi}`); process.exit(1); };

// 3. Le QR seul : SVG et PNG 2048 px.
console.log('QR seul');
if ((await lire(`data:image/svg+xml;base64,${Buffer.from(qrSvg).toString('base64')}`, [100, 160, 300, 600, 1000, 1600])).length) echec('QR seul');
writeFileSync(resolve(SORTIE, 'qr-code-app.svg'), qrSvg);
{
  const page = await navigateur.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 2 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${qrSvg.replace('width="1024" height="1024"', 'width="1024" height="1024" style="display:block"')}</body></html>`);
  await page.screenshot({ path: resolve(SORTIE, 'qr-code-app.png'), omitBackground: true, clip: { x: 0, y: 0, width: 1024, height: 1024 } });
  await page.close();
}

// 4. L'affiche A4 : PDF pour l'imprimeur, PNG 300 dpi (2480 × 3508).
const html = readFileSync(resolve(ICI, 'affiche.html'), 'utf8')
  .replace('<head>', `<head><base href="file://${RACINE}/">`)
  .replace('{{QR}}', qrSvg.replace(' width="1024" height="1024"', ''));
const temp = resolve(SORTIE, '.affiche-rendu.html');
writeFileSync(temp, html);
const page = await navigateur.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 3.125 });
await page.goto(`file://${temp}`, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
const polices = await page.evaluate(() => ['800 20px "Barlow Condensed"', '20px "Kaushan Script"', '600 20px Inter'].map((f) => document.fonts.check(f)));
if (polices.includes(false)) { console.error('Polices non chargées :', polices); process.exit(1); }
const deborde = await page.evaluate(() => { const p = document.querySelector('.page'); return p.scrollHeight - p.clientHeight; });
if (deborde > 0) console.warn(`Attention : le contenu dépasse la page de ${deborde} px`);
await page.screenshot({ path: resolve(SORTIE, 'affiche-A4.png'), clip: { x: 0, y: 0, width: 793.7, height: 1122.5 } });
await page.close();
// PDF = l'image 300 dpi posée sur une page A4 : exporté tel quel, le HTML sortait les halos flous
// (box-shadow, text-shadow) en rectangles pleins dans Aperçu.
{
  const png = readFileSync(resolve(SORTIE, 'affiche-A4.png')).toString('base64');
  const p = await navigateur.newPage();
  await p.setContent(`<html><head><style>@page{size:210mm 297mm;margin:0}html,body{margin:0}img{display:block;width:210mm;height:297mm}</style></head><body><img src="data:image/png;base64,${png}"></body></html>`);
  await p.evaluate(() => document.images[0].decode());
  await p.pdf({ path: resolve(SORTIE, 'affiche-A4.pdf'), preferCSSPageSize: true, printBackground: true });
  await p.close();
}
console.log('Affiche (PNG entier)');
if ((await lire(`data:image/png;base64,${readFileSync(resolve(SORTIE, 'affiche-A4.png')).toString('base64')}`, [800, 1240, 2480])).length) echec('affiche');
await navigateur.close();
console.log(`Fichiers dans ${SORTIE}`);
