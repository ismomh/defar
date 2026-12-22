// Fiche d'un scénario (docs/conception-ecrans-scenarios.md, section 6), partagée par la page du studio et l'outil
// element_lire de l'assistant : ce qu'il démontre, ce qu'il vérifie, et ses étapes en phrases. Le résultat de son dernier
// passage n'y est pas.
import { ciblesDUnCheminDElement } from '../utilisations.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';
import { libelles } from '../lieux.js';
import { phrasesDuScenario } from './phrases-scenario.js';

/** Exigences et hypothèses du besoin que le scénario vérifie : { exigences: [{ id, texte }], hypotheses: [{ id, texte }] }. */
function citations(espace, module, id) {
  const doc = espace.fichiers.get('requirements.json');
  const citent = (liste) => (liste ?? []).filter((x) => (x?.verifiedBy ?? []).includes(`${module}:${id}`)).map((x) => ({ id: x.id, texte: x.text }));
  return { exigences: citent(doc?.requirements), hypotheses: citent(doc?.assumptions) };
}

/** Élément qu'un scénario dit couvrir (`covers`), avec son libellé : { cle, label, sorte?, module?, nom?… }. */
function couvert(espace, module, cle) {
  const L = libelles(lecteurAvecCatalogue(espace));
  const [categorie, nom] = cle.split('.');
  const e = ciblesDUnCheminDElement(cle, module).at(-1);
  const LABELS = {
    entite: () => L.entite(module, e.nom), membre: () => `${L.entite(module, e.entite)} › ${L.membre(module, e.entite, e.nom)}`, regle: () => L.regle(module, e.nom), role: () => L.role(module, e.nom), parametre: () => L.parametre(module, e.nom),
  };
  if (e) return { cle, ...e, label: LABELS[e.sorte]?.() ?? e.nom };
  if (categorie === 'features') return { cle, sorte: 'fonctionnalite', module, nom, label: L.fonctionnalite(module, nom) };
  if (categorie === 'events') return { cle, label: L.evenement(module, nom) };
  for (const [f, d] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/([^/]+)\/(?:screens\/([^/]+)|subscriptions)\.json$/.exec(f);
    if (m?.[1] !== module) continue;
    if (categorie === 'screens' && m[3] === nom) return { cle, sorte: 'ecran', module, fonctionnalite: m[2], nom, label: typeof d?.title === 'string' ? d.title : nom };
    if (categorie === 'subscriptions' && !m[3]) { const a = d?.subscriptions?.find((x) => x?.id === nom); if (a) return { cle, label: a.label ?? nom }; }
  }
  return { cle, label: nom ?? cle };
}

export function ficheDuScenario(espace, module, s) {
  return {
    description: s.description ?? null,
    ...(s.holdout ? { tenu: true } : {}),
    ...citations(espace, module, s.id),
    couvre: (s.covers ?? []).map((cle) => couvert(espace, module, cle)),
    ...phrasesDuScenario(espace, module, s),
    definition: s,
  };
}
