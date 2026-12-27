// Schémas du studio (docs/refonte-studio-defar.md, sections 5 et 7.3) : les blocs et les liens d'une vue du modèle,
// calculés à partir de l'espace, sans position ni couleur (la disposition appartient à la page). Calcul pur : même modèle,
// même schéma.
import { TYPES } from '../comparaison.js';
import { empreinteDocument } from '../empreintes.js';
import { lecteurEspace, libelles } from '../lieux.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';
import { resoudre } from '../references.js';
import { libelleParDefaut } from '../resolution.js';

export class SchemaInconnu extends Error {}

const cleDe = (module, nom) => `${module}:${nom}`;

/** Relations d'un domaine : [{ entite, nom, def, cible: { module, nom } }], celles dont la cible se lit. */
const relationsDe = (domaine, module) => Object.entries(domaine?.entities ?? {}).flatMap(([entite, e]) => Object.entries(e?.relations ?? {})
  .filter(([, d]) => typeof d?.target === 'string').map(([nom, def]) => ({ module, entite, nom, def, cible: resoudre(def.target, module) })));

/**
 * Une relation et son inverse déclarée sont un seul lien : on garde celle qui contient, sinon celle qui porte la
 * référence (« plusieurs vers une »), sinon la première.
 */
function sansInverses(relations) {
  const parCle = new Map(relations.map((r) => [`${cleDe(r.module, r.entite)}.${r.nom}`, r]));
  const rang = (r) => (r.def.composition ? 0 : r.def.kind === 'manyToOne' ? 1 : 2);
  return relations.filter((r) => {
    const autre = [...parCle.values()].find((x) => x !== r && x.module === r.cible.module && x.entite === r.cible.nom && x.cible.module === r.module && x.cible.nom === r.entite
      && (x.nom === r.def.inverse || x.def.inverse === r.nom));
    if (!autre) return true;
    return rang(r) !== rang(autre) ? rang(r) < rang(autre) : relations.indexOf(r) < relations.indexOf(autre);
  });
}

/**
 * Objets d'un module et leurs relations ; les objets d'un autre module qu'ils citent, ou qui les citent, sont des
 * voisins (`voisin: true`), sans leurs attributs. `modules` : ce qu'une relation nouvelle peut viser, module par module,
 * et ce qui manquerait pour l'atteindre (dépendance à déclarer, objet à mettre à disposition).
 */
function schemaDesObjets(espace, module) {
  const lire = lecteurAvecCatalogue(espace);
  const app = espace.fichiers.get('app.json') ?? {};
  const locaux = app.modules?.local ?? [];
  const domaine = espace.fichiers.get(`modules/${module}/domain.json`);
  const L = libelles(lire);
  const objet = (m, nom) => {
    const e = lire(`modules/${m}/domain.json`)?.entities?.[nom];
    const label = e?.label?.singular ?? nom;
    return { module: m, nom, label, pluriel: e?.label?.plural ?? label };
  };
  const ici = relationsDe(domaine, module);
  const entrantes = locaux.filter((m) => m !== module).flatMap((m) => relationsDe(espace.fichiers.get(`modules/${m}/domain.json`), m).filter((r) => r.cible.module === module));
  const noeuds = Object.entries(domaine?.entities ?? {}).map(([nom, e]) => ({
    id: cleDe(module, nom), ...objet(module, nom),
    ...(e?.referenceList ? { liste: true } : {}),
    attributs: Object.entries(e?.attributes ?? {}).map(([n, d]) => ({
      nom: n, label: d?.label ?? libelleParDefaut(n), type: ['enum', 'reference'].includes(d?.type) ? 'liste' : L.typeDe(module, d ?? {}, TYPES),
      ...(d?.required ? { obligatoire: true } : {}), ...(e.display === n ? { affichage: true } : {}),
    })),
  }));
  const vus = new Set(noeuds.map((n) => n.id));
  const voisin = (m, nom) => {
    const id = cleDe(m, nom);
    if (vus.has(id)) return;
    vus.add(id);
    noeuds.push({ id, ...objet(m, nom), voisin: true, moduleLabel: L.module(m), attributs: [] });
  };
  for (const r of ici) voisin(r.cible.module, r.cible.nom);
  for (const r of entrantes) voisin(r.module, r.entite);
  const liens = sansInverses([...ici, ...entrantes]).map((r) => ({
    id: `${cleDe(r.module, r.entite)}.${r.nom}`, source: cleDe(r.module, r.entite), cible: cleDe(r.cible.module, r.cible.nom),
    module: r.module, entite: r.entite, nom: r.nom, label: r.def.label ?? libelleParDefaut(r.nom), sorte: r.def.kind,
    ...(r.def.composition ? { composition: true } : {}), ...(r.def.required ? { obligatoire: true } : {}),
  }));
  const dependances = new Set((espace.fichiers.get(`modules/${module}/module.json`)?.dependsOn ?? []).map((d) => d?.module));
  const cibles = (m, version) => {
    const exposees = lire(`modules/${m}/module.json`)?.exports?.entities ?? {};
    const noms = Object.keys(lire(`modules/${m}/domain.json`)?.entities ?? {});
    return {
      module: m, label: L.module(m), ...(version === undefined ? {} : { catalogue: true, version }),
      ...(m === module || dependances.has(m) ? {} : { aDeclarer: true }),
      // Un module du catalogue ne se modifie pas d'ici : seuls ses objets mis à disposition s'offrent.
      objets: noms.filter((n) => version === undefined || n in exposees).map((n) => { const { module: _m, ...o } = objet(m, n); return { ...o, ...(m === module || n in exposees ? {} : { aExposer: true }) }; }),
    };
  };
  const modules = [...[module, ...locaux.filter((m) => m !== module)].map((m) => cibles(m)), ...(app.modules?.catalog ?? []).map((c) => cibles(c.name, c.version ?? null))].filter((m) => m.objets.length);
  return { noeuds, liens, modules };
}

/** Schéma d'une vue : { empreinte, noeuds, liens, … }. Jette SchemaInconnu pour une vue ou un module qui n'existe pas. */
export function schemaDuModele(espace, { vue, module }) {
  if (vue !== 'objets') throw new SchemaInconnu(`vue de schéma inconnue : ${vue ?? 'aucune'} (objets)`);
  if (!module || !lecteurEspace(espace)(`modules/${module}/module.json`)) throw new SchemaInconnu(`module inconnu : ${module ?? 'aucun'}`);
  const schema = schemaDesObjets(espace, module);
  return { vue, module, empreinte: empreinteDocument(schema), ...schema };
}
