// Jetons des applications : mêmes valeurs que le système de design, et contrastes tenus dans les deux thèmes.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APPARENCE_PAR_DEFAUT, relireApparence } from './apparence';
import type { ThemeDOrganisation } from '../api/types';
// @ts-expect-error module JavaScript du studio, sans types
import { couleursDeLApercu } from '../../../../src/studio/apercu-apparence.js';
import { accentDuTheme, ACCENT_PAR_DEFAUT, contraste, COULEURS, couleursDuTheme, DENSITES, ESSAI, GRAPHIQUE, JETONS_D_ORGANISATION, MOUVEMENT, PAPIER, POLICE, RAYONS, variablesCss, type Theme } from './jetons';

const systeme = JSON.parse(readFileSync(join(process.cwd(), '../../docs/design/systeme-applications/tokens.json'), 'utf8'));
const THEMES: Theme[] = ['clair', 'sombre'];

describe('jetons', () => {
  it('sont ceux du système de design des applications', () => {
    expect(COULEURS).toEqual(systeme.color);
    expect({ ESSAI, PAPIER, GRAPHIQUE, DENSITES, RAYONS, MOUVEMENT, POLICE, ACCENT_PAR_DEFAUT })
      .toEqual({ ESSAI: systeme.essai, PAPIER: systeme.papier, GRAPHIQUE: systeme.graphique, DENSITES: systeme.densite, RAYONS: systeme.rayon, MOUVEMENT: systeme.mouvement, POLICE: systeme.police, ACCENT_PAR_DEFAUT: systeme.accent.default });
  });

  it.each(THEMES)('tiennent 4,5:1 pour les textes et 3:1 pour les contours et le focus (%s)', (theme) => {
    const s = COULEURS[theme];
    for (const fond of [s.fond, s.panneau, s.eleve, s.survol, s.enfonce]) {
      expect(contraste(s.texte, fond), `texte sur ${fond}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(s.texteDiscret, fond), `texte discret sur ${fond}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const ton of ['succes', 'attention', 'erreur', 'info', 'neutre'] as const) {
      expect(contraste(s[ton], s[`${ton}Doux`]), `${ton} sur son fond`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(s[ton], s.panneau), `${ton} sur un panneau`).toBeGreaterThanOrEqual(4.5);
    }
    for (const fond of [s.fond, s.panneau, s.eleve]) {
      expect(contraste(s.bordureChamp, fond), `contour d'un champ sur ${fond}`).toBeGreaterThanOrEqual(3);
      expect(contraste(s.focus, fond), `focus sur ${fond}`).toBeGreaterThanOrEqual(3);
    }
    for (const ton of ['texte', 'titre'] as const) expect(contraste(ESSAI[ton], ESSAI.fondRaye)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['#1F4E79', '#1E6B3A', '#654331', '#FFD400', '#FFFFFF', '#000000', '#0f0', '#E11D48', '#808080', '#8CB8E3'])("l'accent tiré de %s se lit partout", (couleur) => {
    for (const theme of THEMES) {
      const s = COULEURS[theme];
      const a = accentDuTheme(couleur, theme);
      for (const fond of [s.fond, s.panneau, s.eleve, s.survol, a.doux, a.sur]) expect(contraste(a.accent, fond), `${theme} : ${a.accent} sur ${fond}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('gardent la couleur du projet en clair quand elle se lit, et l\'assombrissent sinon', () => {
    expect(accentDuTheme('#1F4E79', 'clair').accent).toBe('#1F4E79');
    expect(accentDuTheme('#FFD400', 'clair').accent).not.toBe('#FFD400');
  });

  it('donnent les mêmes variables aux deux thèmes', () => {
    expect(Object.keys(variablesCss('clair', '#1F4E79', 'compacte'))).toEqual(Object.keys(variablesCss('sombre', '#1F4E79', 'confortable')));
  });
});

describe("thème d'organisation", () => {
  const { themes } = JSON.parse(readFileSync(join(process.cwd(), '../../deploiement/themes/themes.json'), 'utf8')) as { themes: Record<string, ThemeDOrganisation> };
  const bceao = { ...themes.bceao!, name: 'bceao' };

  it('suit la même table de jetons que le serveur', () => {
    const source = readFileSync(join(process.cwd(), '../../src/themes.js'), 'utf8');
    const table = source.slice(source.indexOf('export const JETONS'), source.indexOf('};', source.indexOf('export const JETONS')));
    expect(Object.fromEntries([...table.matchAll(/(\w+): '(\w+)'/g)].map((m) => [m[1], m[2]]))).toEqual(JETONS_D_ORGANISATION);
  });

  it("remplace les couleurs qu'il donne, garde les autres, et sa marque l'emporte sur la couleur du projet", () => {
    const clair = variablesCss('clair', '#1E6B3A', 'compacte', bceao);
    expect(clair).toMatchObject({ '--df-texte': '#1D2939', '--df-panneau': COULEURS.clair.panneau, '--df-attention': '#B54708', '--df-accent': '#654331', '--df-accent-doux': '#F5EEE8', '--df-filet': '#E8AD19' });
    expect(couleursDuTheme('sombre', bceao)).toEqual(COULEURS.sombre);
    expect(variablesCss('sombre', '#1E6B3A', 'compacte', bceao)['--df-accent']).toBe('#D2AE96');
  });

  it("sans marque, laisse la couleur du projet ; sans thème, rien ne change ; une couleur mal écrite est ignorée", () => {
    const sansMarque = { name: 'sobre', light: { text: '#000000', background: 'url(x)' } };
    expect(variablesCss('clair', '#1E6B3A', 'compacte', sansMarque)).toMatchObject({ '--df-accent': '#1E6B3A', '--df-texte': '#000000', '--df-fond': COULEURS.clair.fond });
    expect(variablesCss('clair', '#1E6B3A', 'compacte', null)).toEqual(variablesCss('clair', '#1E6B3A', 'compacte'));
  });

  it('donne un accent lisible en sombre quand il ne fixe sa marque que pour le clair', () => {
    const v = variablesCss('sombre', '#1E6B3A', 'compacte', { name: 'x', light: { accent: '#654331' } });
    expect(contraste(v['--df-accent']!, COULEURS.sombre.panneau)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('aperçu du studio', () => {
  // La page « Application » du studio refait ce calcul sans Ant Design (src/studio/apercu-apparence.js).
  const { themes } = JSON.parse(readFileSync(join(process.cwd(), '../../deploiement/themes/themes.json'), 'utf8')) as { themes: Record<string, ThemeDOrganisation> };
  const CAS: [string, ThemeDOrganisation | null][] = [['sans thème', null], ['thème complet', { ...themes.bceao!, name: 'bceao' }], ['marque en clair seule', { name: 'x', light: { accent: '#654331' } }], ['sans marque', { name: 'x', light: { text: '#000000' } }]];
  it.each(CAS)('montre les couleurs que l\'application aura : %s', (_nom, theme) => {
    for (const mode of THEMES) for (const couleur of [null, '#0F766E', '#FFD400', '#FFFFFF', '#000000']) {
      const v = variablesCss(mode, couleur ?? ACCENT_PAR_DEFAUT, 'compacte', theme);
      expect(couleursDeLApercu(mode, couleur, theme), `${mode} ${couleur}`).toMatchObject({ fond: v['--df-fond'], panneau: v['--df-panneau'], texte: v['--df-texte'], texteDiscret: v['--df-texte-discret'], bordure: v['--df-bordure'], accent: v['--df-accent'], doux: v['--df-accent-doux'], sur: v['--df-sur-accent'] });
    }
  });
});

describe('feuilles de style', () => {
  const feuilles = (dossier: string): string[] => readdirSync(dossier).flatMap((n) => {
    const chemin = join(dossier, n);
    return statSync(chemin).isDirectory() ? feuilles(chemin) : n.endsWith('.css') ? [chemin] : [];
  });

  it('n\'ont aucune couleur en dur, et ne lisent que des variables qui existent', () => {
    const lues = feuilles(join(process.cwd(), 'src')).map((chemin) => ({ chemin, css: readFileSync(chemin, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/unicode-range:[^;]*;/g, '') }));
    // --df-police est posée avec la police du projet (App.tsx) ; les autres viennent des jetons ou des feuilles.
    const connues = new Set([...Object.keys(variablesCss('clair', '#1F4E79', 'compacte')), '--df-police', ...lues.flatMap(({ css }) => [...css.matchAll(/(--df-[\w-]+)\s*:/g)].map((m) => m[1]!))]);
    for (const { chemin, css } of lues) {
      expect(css.match(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|:\s*(white|black)\b/gi) ?? [], chemin).toEqual([]);
      const inconnues = [...css.matchAll(/var\((--df-[\w-]+)\)/g)].map((m) => m[1]!).filter((v) => !connues.has(v));
      expect([...new Set(inconnues)], chemin).toEqual([]);
    }
  });
});

describe('préférences d\'apparence', () => {
  it('se relisent, et reviennent au défaut dès qu\'elles sont illisibles', () => {
    expect(relireApparence('{"theme":"sombre","densite":"confortable","menuReplie":true}')).toEqual({ theme: 'sombre', densite: 'confortable', menuReplie: true });
    expect(relireApparence('{"theme":"fluo","densite":3}')).toEqual(APPARENCE_PAR_DEFAUT);
    expect(relireApparence('pas du JSON')).toEqual(APPARENCE_PAR_DEFAUT);
    expect(relireApparence(null)).toEqual(APPARENCE_PAR_DEFAUT);
  });
});
