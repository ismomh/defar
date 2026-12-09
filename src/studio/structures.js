// Structures du jeu d'essai et « voir en tant que » (docs/conception-studio-echelle.md, décision 12, sections 5 et
// 10) : l'arbre des structures que le moteur de référence charge du jeu d'essai (trial.json et données des modules,
// catalogue compris), les personas rattachés à chaque nœud, les rôles réservés à ce nœud (for), et, pour une
// personne du jeu d'essai, sa structure de rattachement, ses rôles, ceux que for écarte et l'ensemble de la portée
// de chacun (src/portee.js, par src/execution/organisation.js). Tout se lit dans le contexte d'exécution partagé
// de l'aperçu (apercu.js, contexteDExecution) : rien n'est inventé, et aucun rattachement n'est simulé (décision 12,
// question ouverte tranchée : on ne montre que les rattachements du jeu d'essai).
import { ensembleDuRole, filtreDesRoles, rattachementDe } from '../execution/organisation.js';
import { lecteurAvecCatalogue, texteCourtCondition, texteCourtPortee } from '../phrases-cloisonnement.js';

const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/**
 * Le modèle se sert-il des structures ? La capacité de projet organization est activée, ou un rôle de module porte
 * for ou scope (docs/conception-studio-echelle.md, section 10) : l'entrée « Structures » du menu n'apparaît qu'alors.
 */
export function modeleAvecStructures(espace) {
  if (espace.fichiers.get('app.json')?.activations?.organization === true) return true;
  for (const [f, doc] of espace.fichiers) {
    if (!/^modules\/[^/]+\/roles\.json$/.test(f)) continue;
    if (Object.values(estObjet(doc?.roles) ? doc.roles : {}).some((r) => estObjet(r) && (r.for !== undefined || r.scope !== undefined))) return true;
  }
  return false;
}

/** Libellé d'un code de niveau d'après l'énumération de l'attribut de niveau (modèle résolu), sinon le code. */
function libelleDuNiveau(modele, code) {
  const o = modele.organization;
  if (code === null || code === undefined || !o.level) return null;
  const membre = modele.entities[o.entity]?.members?.[o.level];
  const nom = membre?.enum;
  const en = nom ? modele.enums[nom] ?? modele.enums[`${modele.entities[o.entity].module}:${nom}`] : null;
  return en?.values?.find((v) => v.code === code)?.label ?? String(code);
}

/**
 * Arbre des structures du contexte (gardé sur le contexte, calculé une fois par état du modèle). Rend
 * { organisation: { entite, label }, structures: [{ id, cle, libelle, niveau, niveauLabel, parent (clé), profondeur,
 *   enfants: [clés], personas: [ids], reserves: [{ module, nom, label, descendants }], herites: [{ module, nom, label,
 *   depuis (clé) }] }] (ordre de l'arbre : racines, puis chaque enfant sous son parent), racines: [clés],
 *   clesInconnues: [{ module, nom, label, structure }] (rôle réservé à une clé que le jeu d'essai n'a pas),
 *   sansRattachement: [ids de personas] }
 * ou { indisponible } quand le modèle ne déclare pas l'organisation ou que le jeu d'essai ne s'exécute pas.
 */
export function arbreDesStructures(contexte) {
  if (contexte.structures) return contexte.structures;
  const r = calculerArbre(contexte);
  contexte.structures = r;
  return r;
}

function calculerArbre({ modele, essai, moteur }) {
  if (!modele) return { indisponible: 'Le modèle a des erreurs : le jeu d\'essai ne peut pas être exécuté, et l\'arbre des structures ne peut pas être montré.' };
  const o = modele.organization;
  if (!o) return { indisponible: 'Aucun module ne déclare l\'organigramme : la vue Structures est vide.' };
  if (!moteur) return { indisponible: 'Le jeu d\'essai ne déclare aucune personne : l\'arbre des structures ne peut pas être chargé.' };
  const ent = modele.entities[o.entity];
  const cleDe = (x) => String(x?.[ent.key] ?? x?.id);
  const enregistrements = moteur.magasin.tous(o.entity).filter((x) => !x._deleted);
  const parId = new Map(enregistrements.map((x) => [String(x.id), x]));
  const idParent = (x) => { const p = x[o.parent]; const id = p && typeof p === 'object' ? p.id : p; return id === null || id === undefined ? null : String(id); };
  const enfantsDe = new Map();
  const racines = [];
  for (const x of enregistrements) {
    const p = idParent(x);
    if (p !== null && parId.has(p) && p !== String(x.id)) {
      if (!enfantsDe.has(p)) enfantsDe.set(p, []);
      enfantsDe.get(p).push(String(x.id));
    } else racines.push(String(x.id));
  }
  // Ordre de l'arbre (parcours en profondeur) ; une boucle (données chargées malgré la garde) laisse ses nœuds
  // hors de l'arbre : ils sont ajoutés en racines, à la fin.
  const ordre = [];
  const profondeurs = new Map();
  const vus = new Set();
  const parcourir = (id, profondeur) => {
    if (vus.has(id)) return;
    vus.add(id);
    profondeurs.set(id, profondeur);
    ordre.push(id);
    for (const e of enfantsDe.get(id) ?? []) parcourir(e, profondeur + 1);
  };
  for (const id of racines) parcourir(id, 0);
  for (const x of enregistrements) if (!vus.has(String(x.id))) { racines.push(String(x.id)); parcourir(String(x.id), 0); }

  // Personas rattachés, par identifiant de structure.
  const personasDe = new Map();
  const sansRattachement = [];
  for (const [id, p] of Object.entries(essai?.personas ?? {})) {
    const s = p?.login ? rattachementDe(moteur, p.login) : null;
    const cle = s === null || s === undefined ? null : String(s);
    if (cle === null || !parId.has(cle)) { sansRattachement.push(id); continue; }
    if (!personasDe.has(cle)) personasDe.set(cle, []);
    personasDe.get(cle).push(id);
  }
  // Rôles réservés : à la structure même, et, avec includeDescendants, hérités par tout ce qui en dépend.
  const reservesDe = new Map();
  const clesInconnues = [];
  for (const [ref, r] of Object.entries(modele.moduleRoles ?? {})) {
    if (!r.for) continue;
    const role = { module: r.module, nom: r.name, label: r.label ?? r.name };
    const cible = moteur.parCle(o.entity, r.for.structure);
    if (!cible) { clesInconnues.push({ ...role, structure: r.for.structure }); continue; }
    const id = String(cible.id);
    if (!reservesDe.has(id)) reservesDe.set(id, []);
    reservesDe.get(id).push({ ...role, descendants: Boolean(r.for.includeDescendants), ref });
  }
  const herites = (id) => {
    const liste = [];
    const deja = new Set([id]);
    for (let p = idParent(parId.get(id)); p !== null && parId.has(p) && !deja.has(p); p = idParent(parId.get(p))) {
      deja.add(p);
      for (const r of reservesDe.get(p) ?? []) if (r.descendants) liste.push({ module: r.module, nom: r.nom, label: r.label, depuis: cleDe(parId.get(p)) });
    }
    return liste;
  };
  const structures = ordre.map((id) => {
    const x = parId.get(id);
    const p = idParent(x);
    const niveau = o.level ? x[o.level] ?? null : null;
    return {
      id,
      cle: cleDe(x),
      libelle: String(x[ent.display] ?? cleDe(x)),
      niveau,
      niveauLabel: libelleDuNiveau(modele, niveau),
      parent: p !== null && parId.has(p) ? cleDe(parId.get(p)) : null,
      profondeur: profondeurs.get(id),
      enfants: (enfantsDe.get(id) ?? []).map((e) => cleDe(parId.get(e))),
      personas: personasDe.get(id) ?? [],
      reserves: (reservesDe.get(id) ?? []).map(({ ref, ...reste }) => reste),
      herites: herites(id),
    };
  });
  return {
    organisation: { entite: o.entity, label: ent.label?.plural ?? ent.label?.singular ?? o.entity },
    structures,
    racines: racines.map((id) => cleDe(parId.get(id))),
    clesInconnues,
    sansRattachement,
  };
}

/** Rôles de module que porte un persona : ceux de ses rôles applicatifs, groupés par rôle applicatif. */
function rolesDuPersona(modele, persona) {
  const groupes = [];
  const directs = [];
  for (const nom of persona?.roles ?? []) {
    if (typeof nom !== 'string') continue;
    if (modele.moduleRoles?.[nom]) { directs.push(nom); continue; }
    const app = modele.roles?.[nom];
    if (app) groupes.push({ nom, label: app.label ?? nom, roles: (app.includes ?? []).filter((x) => modele.moduleRoles?.[x]) });
  }
  if (directs.length) groupes.push({ nom: null, label: 'Rôles de module donnés directement', roles: directs });
  return groupes;
}

/**
 * Ce que le moteur de référence fait d'une personne du jeu d'essai (« voir en tant que ») : sa structure de
 * rattachement, ses rôles applicatifs et, pour chacun de leurs rôles de module, la condition de rattachement (for)
 * et si elle vaut pour elle, la portée (scope) et son ensemble effectif (clés des structures, ou toutes). Rend
 * { id, label, structure: { cle, libelle, niveauLabel } | null, rolesApplicatifs: [{ nom, label, roles: [{ module,
 * nom, label, reserve, vaut, portee, ensemble: null | { tout: true } | { structures: [clés], libelles: [libellés] } }] }] }, ou null sans
 * organisation ou sans moteur.
 */
export function personneDuJeuDEssai(contexte, espace, id) {
  const { modele, essai, moteur } = contexte;
  const persona = essai?.personas?.[id];
  if (!modele?.organization || !moteur || !persona) return null;
  contexte.personnes ??= new Map();
  if (contexte.personnes.has(id)) return contexte.personnes.get(id);
  const arbre = arbreDesStructures(contexte);
  const parId = new Map((arbre.structures ?? []).map((s) => [s.id, s]));
  const rattache = persona.login ? rattachementDe(moteur, persona.login) : null;
  const s = rattache === null || rattache === undefined ? null : parId.get(String(rattache)) ?? null;
  const vaut = filtreDesRoles(moteur);
  const lire = lecteurAvecCatalogue(espace);
  // Libellés des structures de l'arbre : « réservé à « Site Nord » » plutôt que la clé (relecture de l'étape 5).
  const libellesStructures = new Map((arbre.structures ?? []).map((x) => [x.cle, x.libelle]));
  const cache = new Map();
  const r = {
    id,
    label: persona.label ?? id,
    structure: s ? { cle: s.cle, libelle: s.libelle, niveauLabel: s.niveauLabel } : null,
    rolesApplicatifs: rolesDuPersona(modele, persona).map((g) => ({
      ...g,
      roles: g.roles.map((ref) => {
        const def = modele.moduleRoles[ref];
        const ok = vaut(persona.login, ref);
        let ensemble = null;
        if (def.scope !== undefined && ok) {
          const e = ensembleDuRole(moteur, ref, persona.login, cache);
          const couvertes = e.tout ? [] : [...e.structures].map((x) => parId.get(String(x)) ?? { cle: String(x), libelle: String(x) });
          ensemble = e.tout ? { tout: true } : { structures: couvertes.map((x) => x.cle), libelles: couvertes.map((x) => x.libelle) };
        }
        return {
          module: def.module,
          nom: def.name,
          label: def.label ?? def.name,
          reserve: def.for ? texteCourtCondition(def.for, libellesStructures) : null,
          vaut: ok,
          portee: def.scope !== undefined ? texteCourtPortee(def.scope, lire) : null,
          ensemble,
        };
      }),
    })),
  };
  contexte.personnes.set(id, r);
  return r;
}

/** Structure de rattachement de chaque persona (clé et libellé), pour grouper « voir en tant que » par structure. */
export function structuresDesPersonas(contexte) {
  const arbre = arbreDesStructures(contexte);
  if (arbre.indisponible) return null;
  const parPersona = new Map();
  arbre.structures.forEach((s, rang) => { for (const p of s.personas) parPersona.set(p, { cle: s.cle, libelle: s.libelle, rang }); });
  return parPersona;
}
