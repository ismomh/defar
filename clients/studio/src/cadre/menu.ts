// Menu du studio (docs/refonte-studio-defar.md, section 4.7) : quatre verbes, dans l'ordre du travail. Un compteur ne
// s'affiche que s'il appelle une action. Calcul pur, testé sans page.
import type { NomIcone } from '../atelier/Icone';
import type { Index, Projet } from '../api/types';
import { attendUneDecision } from '../metier/revue';

export interface Entree { cle: string; libelle: string; href: string; icone: NomIcone; compteur?: number; quoi?: string; alerte?: boolean }
export interface Groupe { titre: string | null; entrees: Entree[]; plus?: Entree[] }

/** Vues réunies sous une même entrée, avec leurs onglets. */
export const ONGLETS: Record<string, { vue: string; libelle: string; href: string; aussi?: string[]; web?: boolean }[]> = {
  scenarios: [{ vue: 'scenarios', libelle: 'Scénarios', href: '#/modele/scenarios' }, { vue: 'essai', libelle: 'Jeu d\'essai', href: '#/modele/essai' }],
  changements: [{ vue: 'propositions', libelle: 'Propositions', href: '#/propositions', aussi: ['revue', 'nouvelle'] }, { vue: 'brouillon', libelle: 'Brouillon', href: '#/brouillon', aussi: ['relecture', 'publier'] }, { vue: 'versions', libelle: 'Versions publiées', href: '#/versions', web: true }],
  livraison: [{ vue: 'bon', libelle: 'Bon de livraison', href: '#/bon' }, { vue: 'livrees', libelle: 'Mise en service', href: '#/livrees', aussi: ['effet'] }, { vue: 'dossier', libelle: 'Dossier à imprimer', href: '#/dossier' }],
};
/** Entrée du menu qui porte une vue. */
export const entreeDe = (vue: string): string => Object.entries(ONGLETS).find(([, l]) => l.some((o) => o.vue === vue || o.aussi?.includes(vue)))?.[0] ?? vue;

const RARES: { cle: string; libelle: string; icone: NomIcone; compte: (i: Index) => number }[] = [
  { cle: 'automatismes', libelle: 'Automatismes', icone: 'automatismes', compte: (i) => i.modules.reduce((n, m) => n + (m.numeros?.length ?? 0) + (m.fonctionnalites ?? []).reduce((k, f) => k + (f.automatismes?.length ?? 0) + (f.reactions?.length ?? 0), 0), 0) },
  { cle: 'documents', libelle: 'Documents', icone: 'documents', compte: (i) => i.modules.reduce((n, m) => n + (m.documents?.length ?? 0), 0) },
  { cle: 'reprises', libelle: 'Reprises', icone: 'reprises', compte: (i) => i.modules.reduce((n, m) => n + (m.reprises?.length ?? 0), 0) },
  { cle: 'structures', libelle: 'Structures', icone: 'structures', compte: () => 0 },
  { cle: 'parametres', libelle: 'Paramètres', icone: 'parametres', compte: (i) => i.modules.reduce((n, m) => n + (m.parametres?.length ?? 0), 0) },
];

/** Entrées de « Plus » que le projet utilise : elles remontent dans « Décrire ». */
export const utilisees = (projet: Projet | undefined, index: Index | undefined): string[] => RARES.filter((r) => (index ? r.compte(index) > 0 : false) || (r.cle === 'structures' && projet?.vues?.structures)).map((r) => r.cle);

export function menu({ projet, index, propositions = [], conversation, assistant = true, remontees = [] }: { projet?: Projet; index?: Index; propositions?: any[]; conversation?: any; assistant?: boolean; remontees?: string[] }): Groupe[] {
  const attente = propositions.filter(attendUneDecision).length;
  const erreurs = projet?.validation.erreurs ?? 0;
  const aConfirmer = projet?.besoin?.aConfirmer ?? 0;
  const enHaut = new Set([...remontees, ...utilisees(projet, index)]);
  const rare = (r: (typeof RARES)[number]): Entree => ({ cle: r.cle, libelle: r.libelle, icone: r.icone, href: `#/modele/${r.cle}` });
  return [
    { titre: null, entrees: [
      { cle: 'accueil', libelle: 'Accueil', href: '#/', icone: 'accueil' },
      { cle: 'besoin', libelle: 'Besoin', href: '#/besoin', icone: 'besoin', ...(aConfirmer ? { compteur: aConfirmer, quoi: 'à confirmer' } : {}) },
    ] },
    { titre: 'Décrire', entrees: [
      { cle: 'objets', libelle: 'Objets gérés', href: '#/modele/objets', icone: 'objets' },
      { cle: 'regles', libelle: 'Fonctionnalités', href: '#/modele/regles', icone: 'regles' },
      { cle: 'cycles', libelle: 'Cycles de vie', href: '#/modele/cycles', icone: 'cycles' },
      { cle: 'ecrans', libelle: 'Écrans', href: '#/modele/ecrans', icone: 'ecrans' },
      { cle: 'droits', libelle: 'Droits', href: '#/modele/droits', icone: 'droits' },
      ...RARES.filter((r) => enHaut.has(r.cle)).map(rare),
    ], plus: RARES.filter((r) => !enHaut.has(r.cle)).map(rare) },
    { titre: 'Vérifier', entrees: [
      { cle: 'scenarios', libelle: 'Scénarios', href: '#/modele/scenarios', icone: 'scenarios' },
      { cle: 'anomalies', libelle: 'Anomalies', href: '#/anomalies', icone: 'anomalies', ...(erreurs ? { compteur: erreurs, quoi: 'à corriger', alerte: true } : {}) },
    ] },
    { titre: 'Changer', entrees: [
      ...(assistant ? [{ cle: 'assistant', libelle: conversation?.statut === 'en cours' ? 'Assistant, au travail' : 'Assistant', href: '#/assistant', icone: 'assistant' as const }] : []),
      { cle: 'changements', libelle: 'Changements', href: attente || !projet?.brouillon ? '#/propositions' : '#/brouillon', icone: 'changements', ...(attente ? { compteur: attente, quoi: 'à relire', alerte: true } : {}) },
    ] },
    { titre: 'Livrer', entrees: [{ cle: 'livraison', libelle: 'Livraison', href: '#/bon', icone: 'livraison' }] },
  ];
}
