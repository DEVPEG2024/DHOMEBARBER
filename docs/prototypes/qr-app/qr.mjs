// QR stylé du salon, partagé par les affiches (qr-app/rendu.mjs, qr-rdv/rendu.mjs).
// qrSvg(lien) : modules arrondis, yeux aux pupilles vert et rouge du drapeau, icône de l'app au centre.
// lireQr(navigateur, src, tailles, lien) : relit une image avec jsQR à plusieurs tailles, rend les échecs.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const require = createRequire(resolve(RACINE, 'package.json'));

export function qrSvg(lien) {
  // 1. Matrice du QR (niveau H : 30 % de redondance, le logo du centre en masque moins de 8 %).
  const brut = renderToStaticMarkup(createElement(QRCodeSVG, { value: lien, level: 'H', marginSize: 0 }));
  const n = Number(brut.match(/viewBox="0 0 (\d+) \1"/)[1]);
  const d = [...brut.matchAll(/<path[^>]*d="([^"]+)"/g)].map((x) => x[1]).pop();
  const m = Array.from({ length: n }, () => Array(n).fill(0));
  for (const r of d.matchAll(/M(\d+)[ ,](\d+) ?h(\d+)v1H\d+z/g)) {
    const [x, y, k] = [r[1], r[2], r[3]].map(Number);
    for (let i = 0; i < k; i++) m[y][x + i] = 1;
  }

  // 2. QR stylé : modules arrondis qui se touchent (des points séparés se lisent mal en grand format),
  //    yeux dessinés aux pupilles vert et rouge du drapeau, icône de l'app au centre sur 9 × 9 modules dégagés.
  const Q = 4, W = n + 2 * Q, c = Math.floor(n / 2), TROU = 4;
  const ENCRE = '#0d0d0d', VERT = '#009246', ROUGE = '#CE2B37';
  const dansOeil = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  const dansTrou = (x, y) => Math.abs(x - c) <= TROU && Math.abs(y - c) <= TROU;
  const rr = (x, y, w, h, k) => `M${x + k} ${y}H${x + w - k}A${k} ${k} 0 0 1 ${x + w} ${y + k}V${y + h - k}A${k} ${k} 0 0 1 ${x + w - k} ${y + h}H${x + k}A${k} ${k} 0 0 1 ${x} ${y + h - k}V${y + k}A${k} ${k} 0 0 1 ${x + k} ${y}Z`;
  const oeil = (x, y, pupille) =>
    `<path fill="${ENCRE}" fill-rule="evenodd" d="${rr(x, y, 7, 7, 2.1)} ${rr(x + 1, y + 1, 5, 5, 1.3)}"/>` +
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.95" fill="${pupille}"/>`;
  const modules = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (m[y][x] && !dansOeil(x, y) && !dansTrou(x, y)) modules.push(`<rect x="${x + Q}" y="${y + Q}" width="1" height="1" rx="0.3"/>`);
  }
  const icone = readFileSync(resolve(RACINE, 'public/icons/icon-256.png')).toString('base64');
  const t = 7.2, tx = c + Q + 0.5 - t / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${W}" width="1024" height="1024">` +
    `<rect width="${W}" height="${W}" rx="2.6" fill="#fff"/><g fill="${ENCRE}">${modules.join('')}</g>` +
    oeil(Q, Q, VERT) + oeil(Q + n - 7, Q, ROUGE) + oeil(Q, Q + n - 7, ENCRE) +
    `<clipPath id="tuile"><rect x="${tx}" y="${tx}" width="${t}" height="${t}" rx="1.7"/></clipPath>` +
    `<rect x="${tx}" y="${tx}" width="${t}" height="${t}" rx="1.7" fill="#000"/>` +
    `<image href="data:image/png;base64,${icone}" x="${tx}" y="${tx}" width="${t}" height="${t}" clip-path="url(#tuile)"/></svg>`;
}

export async function lireQr(navigateur, src, tailles, lien) {
  const jsqr = readFileSync(require.resolve('jsqr/dist/jsQR.js'), 'utf8');
  const page = await navigateur.newPage();
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ content: jsqr });
  const res = await page.evaluate(async ({ src, tailles }) => {
    const img = new Image(); img.src = src; await img.decode();
    return tailles.map((w) => {
      const h = Math.round((w * img.naturalHeight) / img.naturalWidth);
      const cv = document.createElement('canvas'); cv.width = w + 40; cv.height = h + 40;
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(img, 20, 20, w, h);
      const px = g.getImageData(0, 0, cv.width, cv.height);
      const r = window.jsQR(px.data, px.width, px.height);
      return { w, data: r && r.data };
    });
  }, { src, tailles });
  await page.close();
  for (const r of res) console.log(`  ${r.data === lien ? 'lu    ' : 'ÉCHEC '} ${r.w} px`);
  return res.filter((r) => r.data !== lien);
}
