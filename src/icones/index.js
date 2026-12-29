// Bibliothèque d'icônes lue sur le disque (src/icones/tabler.json, 2 Mo : une seule fois, à la première demande).
import { readFileSync } from 'node:fs';
import { dansLaBibliotheque, dessinDeBibliotheque, dessinDuProjet, iconesDuContenu, svgDe } from './dessin.js';

let lue = null;
export const bibliotheque = () => (lue ??= JSON.parse(readFileSync(new URL('tabler.json', import.meta.url), 'utf8')));

/** Vrai si une icône de ce nom existe dans la bibliothèque (sa version pleine comprise) ou dans le projet. */
export const iconeConnue = (nom, duProjet = {}) => Object.hasOwn(duProjet, nom) || Boolean(dansLaBibliotheque(bibliotheque(), nom));
/** Dessin d'une icône, ou null si elle n'existe pas. */
export const dessinDe = (nom, duProjet = {}) => (Object.hasOwn(duProjet, nom) ? dessinDuProjet(duProjet[nom]) : dessinDeBibliotheque(bibliotheque(), nom));

/** Dessins des icônes citées par un modèle résolu (menu et écrans), triés par nom : ce que l'application emporte. */
export function dessinsDuModele(modele, duProjet = {}) {
  const noms = new Set([
    ...modele.menu.flatMap((g) => [g.icon, ...g.items.map((e) => e.icon)]),
    ...Object.values(modele.screens).flatMap((e) => iconesDuContenu(e.content).map((x) => x.nom)),
  ].filter(Boolean));
  return Object.fromEntries([...noms].sort().map((n) => [n, dessinDe(n, duProjet)]).filter(([, d]) => d));
}

/** Icônes propres au projet (icons.json) d'un espace. */
export const iconesDuProjet = (espace) => espace.fichiers.get('icons.json')?.icons ?? {};
/** Leurs dessins ; celles dont la forme n'est pas la bonne (le validateur la refuse) n'en ont pas. */
export const dessinsDuProjet = (espace) => Object.fromEntries(Object.entries(iconesDuProjet(espace)).flatMap(([nom, icone]) => { try { const d = dessinDuProjet(icone); svgDe(d); return [[nom, d]]; } catch { return []; } }));

/**
 * Où sert chaque icône d'un espace : Map nom → [{ sorte: 'groupe' | 'entree' | 'ecran', label, module?, nom? }].
 * Le nom d'une icône ne se renomme pas (seul son libellé change) : elle n'entre donc pas dans REFERENCES_NOYAU.
 */
export function usagesDesIcones(espace) {
  const usages = new Map();
  const noter = (nom, usage) => { if (!usages.has(nom)) usages.set(nom, []); if (!usages.get(nom).some((u) => JSON.stringify(u) === JSON.stringify(usage))) usages.get(nom).push(usage); };
  for (const [fichier, doc] of espace.fichiers) {
    if (fichier === 'app.json') for (const g of doc?.menu ?? []) if (g?.icon) noter(g.icon, { sorte: 'groupe', label: g.group });
    const [, module, fonctionnalite, reste] = /^modules\/([^/]+)\/features\/([^/]+)\/(.+)$/.exec(fichier) ?? [];
    if (reste === 'feature.json') for (const e of doc?.menu ?? []) if (e?.icon) noter(e.icon, { sorte: 'entree', label: e.label, module, nom: fonctionnalite });
    if (reste?.startsWith('screens/')) for (const { nom } of iconesDuContenu(doc?.content)) noter(nom, { sorte: 'ecran', label: doc.title ?? doc.id, module, nom: doc.id });
  }
  return usages;
}
