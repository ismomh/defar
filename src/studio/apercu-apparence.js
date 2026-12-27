// Aperçu de l'apparence d'une application, page « Application » du studio (maquette UX-AP). Fonctions pures, importées
// par le client. Même calcul que le client des applications (clients/web/src/theme/jetons.ts), qui dépend d'Ant Design
// et ne peut pas être importé ici : clients/web/src/theme/jetons.test.ts compare les deux.
import { contraste, JETONS } from '../themes.js';

/** Couleur des applications qui n'en choisissent pas. */
export const COULEUR_PAR_DEFAUT = '#1F4E79';
/** Surfaces du thème standard que montre l'aperçu, ou que lit le calcul de l'accent. */
export const SURFACES = {
  clair: { fond: '#F6F7F9', panneau: '#FFFFFF', eleve: '#FFFFFF', survol: '#F1F3F5', enfonce: '#E9ECEF', texte: '#1A1D23', texteDiscret: '#5B6270', bordure: '#E3E6EA' },
  sombre: { fond: '#0F1115', panneau: '#16181D', eleve: '#1C1F25', survol: '#1F2228', enfonce: '#262A31', texte: '#E7E9EC', texteDiscret: '#A2A9B4', bordure: '#2A2E35' },
};

const canaux = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const melanger = (a, b, part) => `#${canaux(a).map((c, i) => Math.round(c * part + canaux(b)[i] * (1 - part)).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

function surfacesDe(mode, theme) {
  const propres = theme?.[mode === 'clair' ? 'light' : 'dark'] ?? {};
  const s = { ...SURFACES[mode] };
  for (const [jeton, nom] of Object.entries(JETONS)) if (propres[jeton] && nom in s) s[nom] = propres[jeton];
  return s;
}

function accentDe(couleur, mode, s) {
  const clair = mode === 'clair';
  for (let part = 1; part >= 0; part -= 0.02) {
    const accent = melanger(couleur, clair ? '#000000' : '#FFFFFF', part);
    const doux = melanger(accent, s.panneau, clair ? 0.1 : 0.16);
    const sur = clair ? '#FFFFFF' : melanger(couleur, '#06080C', 0.12);
    if ([s.fond, s.panneau, s.eleve, s.survol, sur].every((x) => contraste(accent, x) >= (clair ? 4.5 : 7)) && contraste(accent, doux) >= 4.5) return { accent, doux, sur };
  }
  return { accent: s.texte, doux: s.enfonce, sur: s.panneau };
}

/**
 * Couleurs de l'application en « clair » ou en « sombre ». `couleur` : couleur principale du projet, ou null ;
 * `theme` : thème de l'organisation ({ band?, light?, dark? }), dont la marque l'emporte, ou null.
 */
export function couleursDeLApercu(mode, couleur, theme = null) {
  const s = surfacesDe(mode, theme);
  const marque = theme?.light?.accent;
  const propres = theme?.[mode === 'clair' ? 'light' : 'dark'] ?? {};
  const calcule = accentDe((marque && propres.accent) || marque || couleur || COULEUR_PAR_DEFAUT, mode, s);
  const accent = marque && propres.accent ? { accent: propres.accent, doux: propres.accentSoft ?? calcule.doux, sur: propres.onAccent ?? calcule.sur } : calcule;
  return { ...s, ...accent, filet: theme?.band ?? null };
}

/** La couleur se lit-elle telle quelle en clair ? Sinon l'application la fonce d'elle-même. */
export const lisibleTelleQuelle = (couleur) => couleursDeLApercu('clair', couleur).accent === couleur.toUpperCase();
