// Image d'un schéma (SVG ou PNG), dessinée depuis ses blocs et leurs positions, sans copier la page : le fichier est
// lisible partout, en clair, et ses textes restent du texte.
import { fondDuRetour, hautDuDetour, tailleDe, traceDuDetour, traceDuRetour, type Positions } from './disposition';
import { MOTS, type LienSchema, type NoeudSchema } from './types';

const x = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const couper = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const COULEURS = { ajoute: '#1e7a3a', modifie: '#9a5200', retire: '#b3261e' } as const;

export function svgDuSchema(nom: string, noeuds: NoeudSchema[], liens: LienSchema[], positions: Positions): { svg: string; largeur: number; hauteur: number } {
  const boites = new Map(noeuds.map((n) => [n.id, { ...tailleDe(n), ...(positions[n.id] ?? { x: 0, y: 0 }) }]));
  const tous = [...boites.values()];
  const x0 = Math.min(0, ...tous.map((b) => b.x)) - 24;
  let detours = 0;
  const hauts = new Map(liens.map((l) => [l.id, fondDuRetour(l, noeuds, positions) === null ? hautDuDetour(l, noeuds, positions) : null] as const).filter((h): h is [string, number] => h[1] !== null).map(([id, h]) => [id, h - 24 * detours++]));
  const y0 = Math.min(0, ...tous.map((b) => b.y), ...hauts.values()) - 24;
  const largeur = Math.max(200, ...tous.map((b) => b.x + b.width)) - x0 + 24;
  let bas = Math.max(100, ...tous.map((b) => b.y + b.height));
  let retours = 0;
  const traits = liens.map((l) => {
    const a = boites.get(l.source);
    const b = boites.get(l.cible);
    if (!a || !b) return '';
    const couleur = l.marque ? COULEURS[l.marque] : l.alerte ? COULEURS.retire : l.accent ? '#0058b0' : '#86868b';
    const texte = [l.repere && `(${l.repere})`, l.libelle, l.marque && MOTS[l.marque], l.note].filter(Boolean).join(' · ');
    const dessin = (chemin: string, cx: number, cy: number) => `<path d="${chemin}" fill="none" stroke="${couleur}" stroke-width="1.4"${l.pointille ? ' stroke-dasharray="5 4"' : ''} marker-end="url(#f)"/>${texte ? `<text x="${cx}" y="${cy}" text-anchor="middle" font-size="11" fill="#3a3a3c" stroke="#fff" stroke-width="4" paint-order="stroke">${x(couper(texte, l.note ? 60 : 34))}</text>` : ''}`;
    const fond = fondDuRetour(l, noeuds, positions);
    if (fond !== null) {
      const y = fond + 24 * retours++;
      bas = Math.max(bas, y);
      return dessin(traceDuRetour(a.x + a.width, a.y + a.height / 2, b.x, b.y + b.height / 2, y), (a.x + a.width + b.x) / 2, y + 4);
    }
    const haut = hauts.get(l.id);
    if (haut !== undefined) return dessin(traceDuDetour(a.x + a.width, a.y + a.height / 2, b.x, b.y + b.height / 2, haut), (a.x + a.width + b.x) / 2, haut + 4);
    const versLaDroite = b.x >= a.x + a.width / 2;
    const [ax, ay] = [versLaDroite ? a.x + a.width : a.x, a.y + a.height / 2];
    const [bx, by] = [versLaDroite ? b.x : b.x + b.width, b.y + b.height / 2];
    const c = Math.max(36, Math.abs(bx - ax) / 2) * (versLaDroite ? 1 : -1);
    return dessin(`M${ax} ${ay}C${ax + c} ${ay} ${bx - c} ${by} ${bx} ${by}`, (ax + bx) / 2, (ay + by) / 2 - 5);
  }).join('');
  const hauteur = bas - y0 + 24;
  const blocs = noeuds.map((n) => {
    const b = boites.get(n.id)!;
    const rond = ['etat', 'fin', 'depart'].includes(n.forme ?? '');
    const bord = n.marque ? COULEURS[n.marque] : '#86868b';
    const cadre = `<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" rx="${rond ? 19 : 9}" fill="${n.estompe ? '#f7f7f9' : n.forme === 'evenement' ? '#f0f0f3' : '#ffffff'}" stroke="${bord}" stroke-width="${n.marque ? 2 : 1}"/>${n.forme === 'fin' ? `<rect x="${b.x + 3}" y="${b.y + 3}" width="${b.width - 6}" height="${b.height - 6}" rx="16" fill="none" stroke="${bord}"/>` : ''}`;
    const cx = rond ? b.x + b.width / 2 : b.x + 12;
    const ancre = rond ? ' text-anchor="middle"' : '';
    const titre = `<text x="${cx}" y="${b.y + 23}"${ancre} font-size="13" font-weight="600" fill="#1d1d1f">${x(couper(n.titre, 26))}</text>`;
    const detail = [n.detail, n.marque && MOTS[n.marque]].filter(Boolean).join(' · ');
    const lignes = (n.lignes ?? []).map((l, i) => `<text x="${b.x + 12}" y="${b.y + 55 + (n.detail || n.marque ? 19 : 0) + i * 24}" font-size="12" fill="#3a3a3c">${x(couper(l.detail ? `${l.texte}, ${l.detail}` : l.texte, 32))}</text>`).join('');
    return `<g>${cadre}${titre}${detail ? `<text x="${cx}" y="${b.y + 41}"${ancre} font-size="11" fill="#6e6e73">${x(couper(detail, 32))}</text>` : ''}${lignes}${n.repere ? `<text x="${b.x + 2}" y="${b.y - 5}" font-size="12" font-weight="700" fill="#0058b0">${x(`Note ${n.repere}`)}</text>` : ''}</g>`;
  }).join('');
  return { largeur, hauteur, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${largeur} ${hauteur}" width="${largeur}" height="${hauteur}" font-family="system-ui, sans-serif"><title>${x(nom)}</title><defs><marker id="f" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="#86868b"/></marker></defs><rect x="${x0}" y="${y0}" width="100%" height="100%" fill="#ffffff"/>${traits}${blocs}</svg>` };
}

function enregistrer(url: string, nom: string) { const a = document.createElement('a'); a.href = url; a.download = nom; a.click(); }

export async function exporterImage(format: 'svg' | 'png', nom: string, noeuds: NoeudSchema[], liens: LienSchema[], positions: Positions) {
  const { svg, largeur, hauteur } = svgDuSchema(nom, noeuds, liens, positions);
  const fichier = nom.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'schema';
  const donnees = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  if (format === 'svg') { enregistrer(donnees, `${fichier}.svg`); return; }
  const image = new Image();
  image.src = donnees;
  await image.decode();
  // Double densité, bornée pour rester dans ce qu'un canevas accepte.
  const echelle = Math.min(2, 8000 / Math.max(largeur, hauteur));
  const c = document.createElement('canvas');
  c.width = largeur * echelle;
  c.height = hauteur * echelle;
  c.getContext('2d')!.drawImage(image, 0, 0, c.width, c.height);
  enregistrer(c.toDataURL('image/png'), `${fichier}.png`);
}
