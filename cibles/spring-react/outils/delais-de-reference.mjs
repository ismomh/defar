// Délais par étape calculés par le moteur de référence, que le socle doit rendre à l'identique (DelaisParEtapeTest) :
// <sortie>/suivi-achats/delais.json, { actes, lectures }. Les actes (demandes, décisions, horloge avancée) se rejouent
// tels quels ; « $nom » y désigne l'enregistrement créé sous ce nom, « $Entité:clé » celui de cette clé. Les
// identifiants, propres à chaque moteur, sont retirés des réponses.
//
//   node outils/delais-de-reference.mjs <dossier de sortie>
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { demarrer } from '../../../src/execution/demarrage.js';

const exemple = (nom) => fileURLToPath(new URL(`../../../examples/${nom}`, import.meta.url));
const [sortie] = process.argv.slice(2);
const DEMANDE = '/api/data/achats/DemandeAchat';

const creer = (nom, categorie, quantite, prixUnitaire) => ({
  nom, persona: 'awa', methode: 'POST', chemin: DEMANDE,
  corps: { objet: `Demande ${nom}`, categorie: `$achats:CategorieAchat:${categorie}`, dateBesoin: '2027-03-01', lignes: [{ designation: `Article ${nom}`, quantite, unite: '$achats:UniteMesure:U', prixUnitaire }] },
});
const jouer = (persona, transition, nom, values) => ({ persona, methode: 'POST', chemin: `${DEMANDE}/$${nom}/transitions/${transition}`, corps: { values: values ?? {} } });
const attendre = (duree) => ({ persona: null, methode: 'POST', chemin: '/api/essai/horloge', corps: { avancer: duree } });

/** Deux demandes : l'une refusée puis approuvée au second tour, l'autre visée par le chef et encore attendue ailleurs. */
const actes = [
  creer('imprimante', 'INFO', 1, 750000), jouer('awa', 'soumettre', 'imprimante'), attendre('PT6H7M'),
  jouer('mariama', 'viser', 'imprimante'), attendre('P1DT20M'),
  jouer('moussa', 'refuser', 'imprimante', { motifRefus: 'Joindre trois devis.' }), attendre('PT3H'),
  jouer('awa', 'soumettre', 'imprimante'), attendre('PT2H10M'), jouer('moussa', 'viser', 'imprimante'), attendre('PT10H'),
  jouer('mariama', 'viser', 'imprimante'),
  creer('chantier', 'FOUR', 4, 10000), jouer('awa', 'soumettre', 'chantier'), attendre('P3D'), jouer('moussa', 'viser', 'chantier'),
];

const TOUTES = ['count', 'avg:duration', 'min:duration', 'max:duration', 'sum:duration'];
const apres = { '>': [{ var: 'decidedAt' }, '2027-01-05T00:00:00Z'] };
const REQUETES = [
  { group: ['step'], measure: TOUTES },
  { group: ['circuit', 'step'], measure: ['count', 'avg:duration'], sort: ['-avg:duration'] },
  { group: ['round', 'outcome'], measure: ['count', 'max:duration'] },
  { group: ['categorie', 'step'], measure: ['count', 'avg:duration'] },
  { group: ['demandeur.structure'], measure: ['countDistinct:step', 'avg:duration'] },
  { group: ['day:decidedAt'], measure: ['count', 'min:openedAt', 'max:decidedAt'] },
  { group: ['month:openedAt', 'statut'], measure: ['count'] },
  { measure: ['countDistinct:step', 'countDistinct:round', 'avg:duration'] },
  { group: ['step'], measure: ['count', 'avg:duration'], sort: ['step'], limit: '1' },
  { group: ['step'], measure: ['count', 'avg:duration'], filter: apres },
  { group: ['step'], measure: ['count'], filter: { '==': [{ var: 'outcome' }, 'Refus'] } },
  { group: ['step'], measure: ['count'], filter: { and: [{ '==': [{ var: 'step' }, 'Chef de service'] }, { '>=': [{ var: 'duration' }, 24] }] } },
  { group: ['step'], measure: ['count'], filter: { or: [{ '==': [{ var: 'round' }, 2] }, { '==': [{ var: 'categorie.code' }, 'FOUR'] }] } },
  // Filtre sur un attribut calculé et mesure d'un attribut calculé : lus sur les vues, en mémoire.
  { group: ['circuit', 'step'], measure: TOUTES, filter: { and: [{ '>=': [{ var: 'total' }, 0] }, apres] } },
  { group: ['step', 'outcome'], measure: ['count', 'max:total', 'avg:duration'] },
  // Refus.
  { group: ['step'], measure: ['count'], source: 'etapes' },
  { group: ['step'], measure: ['count'], source: '' },
  { group: ['step.label'], measure: ['count'] },
  { group: ['step'], measure: ['sum:outcome'] },
  { group: ['duration'], measure: ['count'] },
  { group: ['step'], measure: ['count'], filter: { '==': [{ var: 'step.label' }, 'x'] } },
  { group: ['step'], measure: ['count'], filter: { '==': [{ var: 'actor' }, 'x'] } },
  { group: ['step'], measure: ['count'], filter: { '==': [{ var: 'round' }, 'deux'] } },
  { group: ['step'], measure: ['count'], filter: { '==': [{ var: 'decidedAt' }, 'hier'] } },
  { group: ['categorie'], measure: ['count'], chemin: '/api/data/achats/Fournisseur/aggregate' },
];

/** Réponse sans les identifiants, propres à chaque moteur. */
const sansId = (v) => (Array.isArray(v) ? v.map(sansId) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([cle]) => cle !== 'id').map(([cle, x]) => [cle, sansId(x)])) : v);

const { api, moteur } = await demarrer(exemple('suivi-achats'), { catalogue: exemple('catalogue') });
const noms = new Map();
const idDe = (texte) => {
  if (noms.has(texte)) return noms.get(texte);
  const [module, entite, cle] = texte.split(':');
  return moteur.parCle(`${module}:${entite}`, cle).id;
};
const resoudre = (v) => (Array.isArray(v) ? v.map(resoudre)
  : typeof v === 'string' ? (v.startsWith('$') ? idDe(v.slice(1)) : v.replace(/\/\$([a-z]+)/, (_, nom) => `/${idDe(nom)}`))
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([cle, x]) => [cle, resoudre(x)])) : v);
for (const acte of actes) {
  const r = api.traiter({ methode: acte.methode, chemin: resoudre(acte.chemin), identifiant: acte.persona ?? undefined, corps: resoudre(acte.corps), requete: {} });
  if (r.status >= 400) throw new Error(`${acte.chemin} : ${JSON.stringify(r.corps)}`);
  if (acte.nom) noms.set(acte.nom, r.corps.id);
}

const lectures = [];
for (const persona of ['ibrahima', 'fatou', 'awa']) {
  for (const { chemin = `${DEMANDE}/aggregate`, ...requete } of REQUETES) {
    const texte = Object.fromEntries(Object.entries({ source: 'steps', ...requete }).map(([cle, v]) => [cle, Array.isArray(v) ? v.join(',') : typeof v === 'string' ? v : JSON.stringify(v)]));
    const { status, corps } = api.traiter({ methode: 'GET', chemin, identifiant: persona, requete: texte });
    lectures.push({ persona, chemin, requete: texte, statut: status, corps: sansId(corps) });
  }
}
const chemin = '/api/screens/achats/pilotage-achats/export';
const requete = { table: 'delais-d-approbation', format: 'values' };
const export_ = api.traiter({ methode: 'GET', chemin, identifiant: 'ibrahima', requete });
lectures.push({ persona: 'ibrahima', chemin, requete, statut: export_.status, corps: sansId(export_.corps) });

mkdirSync(`${sortie}/suivi-achats`, { recursive: true });
writeFileSync(`${sortie}/suivi-achats/delais.json`, `${JSON.stringify({ actes, lectures }, null, 1)}\n`);
process.stdout.write(`suivi-achats : ${lectures.length} lectures de délais, ${lectures.filter((l) => l.statut === 200).length} rendues\n`);
