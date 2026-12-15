// Reprises de données au validateur (docs/conception-reprise.md, section 5 ; docs/validateur.md, « Reprises de
// données ») : imports.json de chaque module local (entité visée, identité, correspondance des colonnes, valeurs fixes,
// états admis, ouverture des circuits, exemptions, composition d'une seconde feuille, formats), rubrique imports des
// rôles (rôle restreint, droit d'écriture), étapes import des scénarios (reprise, fichier d'import d'essai). Appelé après
// les modules, quand les cycles de vie de tous les modules sont lus.
//
// Codes : reprise-entite-inconnue, reprise-entite-en-lecture, reprise-sans-identite, reprise-membre-inconnu,
// reprise-membre-masque, reprise-colonne-en-double, reprise-obligatoire-absent, reprise-etats, reprise-etat-d-attente,
// reprise-auteur (relation obligatoire vers les utilisateurs), reprise-exemption, reprise-sans-structure, reprise-lignes, reprise-format, reprise-role-restreint,
// reprise-sans-droit (avertissement), reprise-sans-fichier-d-essai (avertissement) ; reference-inconnue pour une
// reprise inconnue citée par un rôle ou une étape ; ressource-introuvable pour un fichier d'import d'essai absent.
// capacite-non-activee vient du contrôle des capacités (usages de la capacité import).
import { pointeur } from './anomalies.js';
import { problemesDeFormats } from './tableur/conversions.js';
import { entitesCloisonnees } from './validateur-organisation.js';
import { citerFichierDImport } from './validateur-ressources.js';

const qualifier = (m, ref) => (String(ref).includes(':') ? ref : `${m.nom}:${ref}`);
const A_UN = new Set(['manyToOne', 'oneToOne']);
const LUS_TELS_QUELS = new Set(['text', 'email', 'phone', 'url', 'integer', 'decimal', 'amount', 'date', 'datetime', 'time', 'boolean']);

/** Codes d'une énumération (« Nom » de `m`, ou « module:Nom »), ou null si elle n'est pas lisible. */
function codesDe(v, m, ref) {
  if (typeof ref !== 'string') return null;
  const [nomModule, nom] = ref.includes(':') ? ref.split(':') : [m.nom, ref];
  const def = v.examinable(nomModule)?.domain?.enums?.[nom];
  if (!def) return null;
  return (Array.isArray(def) ? def : def.values ?? []).map((x) => (typeof x === 'string' ? x : x.code));
}

/**
 * Entité visée par une reprise : { mEntite, nom, entite, locale } ou { code, message } (reprise-entite-inconnue,
 * reprise-entite-en-lecture), ou { inconnue: true } quand le catalogue n'est pas lisible (rien de plus à contrôler).
 */
function entiteVisee(v, m, ref) {
  const [prefixe, nom] = ref.includes(':') ? ref.split(':') : [m.nom, ref];
  if (prefixe === m.nom) {
    const entite = m.domain?.entities?.[nom];
    return entite ? { mEntite: m, nom, entite, locale: true } : { code: 'reprise-entite-inconnue', message: `l'entité « ${nom} » n'existe pas dans le module « ${m.nom} »` };
  }
  const dep = (m.module.dependsOn ?? []).find((d) => d.module === prefixe);
  if (!dep) return { code: 'reprise-entite-inconnue', message: `« ${ref} » : le module « ${m.nom} » ne déclare pas de dépendance vers « ${prefixe} »` };
  const cible = v.examinable(prefixe);
  if (!cible) return { inconnue: true };
  const niveau = cible.module.exports?.entities?.[nom];
  if (!niveau || !cible.domain?.entities?.[nom]) return { code: 'reprise-entite-inconnue', message: `le module « ${prefixe} » n'exporte pas d'entité « ${nom} »` };
  if (niveau !== 'write') {
    return { code: 'reprise-entite-en-lecture', message: `« ${ref} » est exportée en lecture seule par « ${prefixe} » (exports.entities : « ${niveau} ») : une reprise ne s'applique qu'à une entité que son module exporte en write` };
  }
  return { mEntite: cible, nom, entite: cible.domain.entities[nom], locale: false };
}

/** Membres d'état d'une entité : Map membre → { codes (états du cycle), attente (états de départ d'une transition à approbation) }. */
function membresDEtat(v, mEntite, nomEntite, entite) {
  const etats = new Map();
  for (const { document: w } of v.etat(mEntite).workflows ?? []) {
    if (typeof w?.entity !== 'string' || typeof w.stateField !== 'string') continue;
    const [mod, nom] = w.entity.includes(':') ? w.entity.split(':') : [mEntite.nom, w.entity];
    if (mod !== mEntite.nom || nom !== nomEntite) continue;
    const a = entite.attributes?.[w.stateField];
    const codes = new Set(codesDe(v, mEntite, a?.enum) ?? []);
    const attente = new Set((w.transitions ?? []).filter((t) => t?.approval).flatMap((t) => (Array.isArray(t.from) ? t.from : [t.from])).filter((x) => typeof x === 'string'));
    const d = etats.get(w.stateField) ?? { codes: new Set(), attente: new Set() };
    for (const c of codes) d.codes.add(c);
    for (const c of attente) d.attente.add(c);
    etats.set(w.stateField, d);
  }
  return etats;
}

/**
 * Type de lecture d'un membre (src/tableur/conversions.js) : { type, enum?, key? } ou { probleme } quand le membre ne
 * se reprend pas (inconnu, calculé, fichier, image, composition, relation vers une entité sans clé métier).
 */
function typeDeLecture(v, mEntite, entite, nom, etats) {
  const a = entite.attributes?.[nom];
  const r = entite.relations?.[nom];
  if (a) {
    if (a.computed) return { probleme: `« ${nom} » est un attribut calculé : il ne se reprend pas` };
    if (a.type === 'file' || a.type === 'image') return { probleme: `« ${nom} » est un attribut de type ${a.type === 'file' ? 'fichier' : 'image'} : les pièces jointes de l'ancien outil ne se reprennent pas` };
    if (a.type === 'reference') {
      const cible = cibleDe(v, mEntite, a.reference);
      if (!cible) return { type: 'relation', key: 'text' };
      if (!cible.entite.key) return { probleme: `« ${nom} » désigne « ${a.reference} », qui n'a pas de clé métier : une relation se lit par la clé de sa cible` };
      return { type: 'relation', key: typeDeCle(cible.entite) };
    }
    if (etats.has(nom)) return { type: 'state', enum: codesDe(v, mEntite, a.enum) ?? [] };
    if (a.type === 'enum') return { type: 'enum', enum: codesDe(v, mEntite, a.enum) ?? [] };
    if (LUS_TELS_QUELS.has(a.type)) return { type: a.type };
    return { type: 'text' };
  }
  if (r) {
    if (r.composition) return { probleme: `« ${nom} » est une composition : ses lignes se reprennent par lines, d'une seconde feuille` };
    const cible = cibleDe(v, mEntite, r.target);
    if (cible && !cible.entite.key) return { probleme: `« ${nom} » mène à « ${r.target} », qui n'a pas de clé métier : une relation se lit par la clé de sa cible` };
    return { type: A_UN.has(r.kind) ? 'relation' : 'relations', key: cible ? typeDeCle(cible.entite) : 'text' };
  }
  return { probleme: `« ${nom} » n'est ni un attribut ni une relation de l'entité` };
}

const typeDeCle = (entite) => {
  const t = entite.attributes?.[entite.key]?.type;
  return t === 'integer' ? 'integer' : t === 'date' ? 'date' : 'text';
};

/** Entité cible d'une référence vue depuis le module `m` : { m, entite, nom } ou null. */
function cibleDe(v, m, ref) {
  if (typeof ref !== 'string') return null;
  const [nomModule, nom] = qualifier(m, ref).split(':');
  const mc = v.examinable(nomModule);
  const entite = mc?.domain?.entities?.[nom];
  return entite ? { m: mc, entite, nom } : null;
}

/** Problèmes d'options d'une colonne sans objet pour son type (reprise-format). */
function optionsSansObjet(colonne, type) {
  const p = [];
  if (colonne.dateFormat !== undefined && !['date', 'datetime'].includes(type) && !((type === 'relation' || type === 'relations'))) p.push('dateFormat ne vaut que pour une date, une date-heure ou une clé date');
  if ((colonne.decimal !== undefined || colonne.thousands !== undefined) && !['integer', 'decimal', 'amount', 'relation', 'relations'].includes(type)) p.push('les séparateurs de nombre ne valent que pour un nombre');
  if ((colonne.true !== undefined || colonne.false !== undefined) && type !== 'boolean') p.push('true et false ne valent que pour un booléen');
  if (colonne.values !== undefined && type !== 'enum' && type !== 'state') p.push('values ne vaut que pour une énumération ou un état');
  if (colonne.split !== undefined && type !== 'relations') p.push('split ne vaut que pour une relation vers plusieurs');
  return p;
}

/** Vérifie imports.json d'un module, la rubrique imports de ses rôles et les étapes import de ses scénarios. */
export function verifierReprises(v) {
  const cloisonnees = entitesCloisonnees(v);
  const jouees = new Set(); // « module:nom » des reprises jouées par une étape de scénario
  const locaux = [...v.modules.values()].filter((m) => m.origine === 'local' && v.examinable(m.nom));

  // Étapes import des scénarios (avant le reste : reprise-sans-fichier-d-essai les attend).
  for (const m of locaux) {
    for (const [, f] of m.features) {
      const doc = f.scenarios?.document;
      if (!doc) continue;
      doc.scenarios.forEach((s, i) => (s.steps ?? []).forEach((etape, j) => {
        if (etape.import === undefined) return;
        const chemin = ['scenarios', i, 'steps', j];
        const [mod, nom] = etape.import.includes(':') ? etape.import.split(':') : [m.nom, etape.import];
        const mr = v.examinable(mod);
        if (mr && mr.importsPresents && !mr.imports) return; // imports.json invalide : déjà signalé
        if (!mr || mr.origine !== 'local' || !Object.hasOwn(mr.imports?.imports ?? {}, nom)) {
          v.erreur('reference-inconnue', f.scenarios.fichier, pointeur(...chemin, 'import'), `la reprise « ${etape.import} » n'est déclarée dans aucun imports.json ${mod === m.nom ? 'du module' : `du module local « ${mod} »`}`);
          return;
        }
        jouees.add(`${mod}:${nom}`);
        if (typeof etape.file === 'string') {
          const rel = `modules/${mod}/imports/${etape.file}`;
          const r = citerFichierDImport(v, rel, f.scenarios.fichier, pointeur(...chemin, 'file'));
          const format = mr.imports.imports[nom].source?.format;
          if (r && format && !rel.toLowerCase().endsWith(`.${format}`)) {
            v.erreur('reprise-format', f.scenarios.fichier, pointeur(...chemin, 'file'), `« ${etape.file} » n'est pas un fichier ${format} : la reprise « ${nom} » lit un ${format}`);
          }
        }
      }));
    }
  }

  for (const m of locaux) {
    if (m.importsPresents && !m.imports) continue; // imports.json invalide : déjà signalé par le schéma
    const reprises = m.imports?.imports ?? {};
    const fichier = m.fichiers.imports;
    for (const [nom, r] of Object.entries(reprises)) verifierReprise(v, m, nom, r, fichier, { cloisonnees, jouees });

    // Rubrique imports des rôles du module.
    for (const [nomRole, role] of Object.entries(m.roles?.roles ?? {})) {
      (role.imports ?? []).forEach((n, i) => {
        const chemin = pointeur('roles', nomRole, 'imports', i);
        const r = reprises[n];
        if (!r) {
          v.erreur('reference-inconnue', m.fichiers.roles, chemin, `la reprise « ${n} » n'est pas déclarée dans imports.json du module`);
          return;
        }
        const raisons = [];
        if (role.for) raisons.push('il est réservé à une structure (for)');
        if (role.scope !== undefined && role.scope !== 'all') raisons.push(`sa portée n'est pas all (${typeof role.scope === 'string' ? role.scope : 'level'})`);
        const visee = entiteVisee(v, m, r.entity);
        if (visee.locale) {
          const droits = role.entities?.[visee.nom];
          if (droits && typeof droits === 'object' && droits.filter) raisons.push(`il porte un filtre sur « ${visee.nom} »`);
        }
        if (raisons.length) {
          v.erreur('reprise-role-restreint', m.fichiers.roles, chemin, `le rôle « ${nomRole} » ne peut pas lancer la reprise « ${n} » : ${raisons.join(', ')} (un rôle de reprise est sans for, de portée all et sans filtre sur l'entité visée)`);
        }
      });
    }
  }
}

/** Contrôles d'une reprise. */
function verifierReprise(v, m, nom, r, fichier, { cloisonnees, jouees }) {
  const base = ['imports', nom];
  const ici = (...s) => pointeur(...base, ...s);
  const visee = entiteVisee(v, m, r.entity);
  if (visee.code) {
    v.erreur(visee.code, fichier, ici('entity'), visee.message);
    return;
  }
  if (!jouees.has(`${m.nom}:${nom}`)) {
    v.avertissement('reprise-sans-fichier-d-essai', fichier, ici(), `aucun scénario ne joue la reprise « ${nom} » (étape import) : sa correspondance n'est vérifiée sur aucun fichier d'import d'essai`);
  }
  if (visee.inconnue) return;
  const { mEntite, nom: nomEntite, entite } = visee;
  const etats = membresDEtat(v, mEntite, nomEntite, entite);
  const separateur = r.source.format === 'csv' ? (r.source.separator ?? ';') : null;
  const repris = new Map(); // membre → 'colonne' | 'constante'

  // Colonnes : membre, doublons, formats.
  const types = new Map();
  for (const [entete, colonne] of Object.entries(r.columns ?? {})) {
    const chemin = ici('columns', entete, 'member');
    const t = typeDeLecture(v, mEntite, entite, colonne.member, etats);
    if (t.probleme) { v.erreur('reprise-membre-inconnu', fichier, chemin, t.probleme); continue; }
    if (repris.has(colonne.member)) { v.erreur('reprise-colonne-en-double', fichier, chemin, `« ${colonne.member} » est déjà repris par une autre colonne`); continue; }
    repris.set(colonne.member, 'colonne');
    types.set(colonne.member, t);
    verifierFormats(v, fichier, ici('columns', entete), colonne, t, separateur);
  }
  // Valeurs fixes.
  for (const [membre, valeur] of Object.entries(r.constants ?? {})) {
    const chemin = ici('constants', membre);
    const t = typeDeLecture(v, mEntite, entite, membre, etats);
    if (t.probleme) { v.erreur('reprise-membre-inconnu', fichier, chemin, t.probleme); continue; }
    if (repris.has(membre)) { v.erreur('reprise-colonne-en-double', fichier, chemin, `« ${membre} » est repris en colonne et fixé en constante`); continue; }
    repris.set(membre, 'constante');
    types.set(membre, t);
    const probleme = problemeDeConstante(t, valeur);
    if (probleme) v.erreur(t.type === 'state' ? 'reprise-etats' : 'reprise-format', fichier, chemin, `« ${membre} » : ${probleme}`);
  }

  // Identité.
  const match = r.match ?? (entite.key ? [entite.key] : null);
  if (!match) {
    v.erreur('reprise-sans-identite', fichier, ici(), `« ${nomEntite} » n'a pas de clé métier : la reprise déclare son identité (match), un attribut unique ou les champs d'une contrainte unique`);
  } else {
    const unique = match.length === 1
      ? match[0] === entite.key || entite.attributes?.[match[0]]?.unique === true
      : (entite.constraints ?? []).some((c) => c.rule === 'unique' && Array.isArray(c.fields) && c.fields.length === match.length && match.every((x) => c.fields.includes(x)));
    if (!unique) {
      v.erreur('reprise-sans-identite', fichier, r.match ? ici('match') : ici(), match.length === 1
        ? `« ${match[0]} » n'est ni la clé métier ni un attribut unique de « ${nomEntite} »`
        : `${match.map((x) => `« ${x} »`).join(', ')} ne sont pas exactement les champs d'une contrainte unique de « ${nomEntite} »`);
    } else {
      const absents = match.filter((x) => repris.get(x) !== 'colonne');
      if (absents.length) v.erreur('reprise-sans-identite', fichier, r.match ? ici('match') : ici(), `l'identité d'une ligne se lit dans le fichier : ${absents.map((x) => `« ${x} »`).join(', ')} n'est repris par aucune colonne`);
    }
  }

  // Obligatoires.
  verifierObligatoires(v, fichier, ici(), entite, repris, nomEntite);

  // États.
  const statesDeclares = r.states ?? {};
  for (const [membre, codes] of Object.entries(statesDeclares)) {
    if (!etats.has(membre)) {
      v.erreur('reprise-etats', fichier, ici('states', membre), `« ${membre} » n'est pas le membre d'état d'un cycle de vie de « ${nomEntite} »`);
      continue;
    }
    if (!repris.has(membre)) v.erreur('reprise-etats', fichier, ici('states', membre), `« ${membre} » n'est repris ni en colonne ni en constante : ses états admis sont sans objet`);
    codes.forEach((c, i) => {
      if (!etats.get(membre).codes.has(c)) v.erreur('reprise-etats', fichier, ici('states', membre, i), `« ${c} » n'est pas un état du cycle de vie (${[...etats.get(membre).codes].join(', ')})`);
    });
  }
  for (const [membre] of etats) {
    if (!repris.has(membre)) continue;
    if (!statesDeclares[membre]) {
      v.erreur('reprise-etats', fichier, repris.get(membre) === 'colonne' ? ici('columns') : ici('constants', membre), `« ${membre} » est un membre d'état repris : la reprise déclare ses états admis (states.${membre}), écrits sans transition`);
      continue;
    }
    if (repris.get(membre) === 'constante' && !statesDeclares[membre].includes(r.constants[membre])) {
      v.erreur('reprise-etats', fichier, ici('constants', membre), `« ${r.constants[membre]} » n'est pas parmi les états admis de « ${membre} »`);
    }
    if (!r.openCircuits) {
      const attente = statesDeclares[membre].filter((c) => etats.get(membre).attente.has(c));
      if (attente.length) {
        v.erreur('reprise-etat-d-attente', fichier, ici('states', membre), `${attente.map((c) => `« ${c} »`).join(', ')} : état de départ d'une transition à approbation ; la reprise déclare openCircuits avec l'auteur à écarter des approbateurs, ou n'admet pas cet état`);
      }
    }
  }

  // Auteur des circuits ouverts.
  if (r.openCircuits) {
    const auteur = r.openCircuits.author;
    const relation = entite.relations?.[auteur];
    const utilisateurs = v.app.auth?.user?.entity ?? null;
    const versUtilisateurs = relation && A_UN.has(relation.kind) && utilisateurs && qualifier(mEntite, relation.target) === utilisateurs;
    if (!versUtilisateurs || !repris.has(auteur)) {
      v.erreur('reprise-auteur', fichier, ici('openCircuits', 'author'), !relation
        ? `« ${auteur} » n'est pas une relation de « ${nomEntite} »`
        : !versUtilisateurs ? `« ${auteur} » ne mène pas à un enregistrement de l'entité des utilisateurs (${utilisateurs ?? 'auth.user absent'})`
          : `« ${auteur} » n'est repris ni en colonne ni en constante : l'auteur d'un circuit ouvert vient du fichier`);
    } else if (repris.get(auteur) === 'colonne' && relation.required !== true) {
      // Un circuit ouvert sans auteur n'écarte personne (décision 6) : la relation est obligatoire, et la ligne dont la
      // cellule est vide est refusée à l'exécution.
      v.erreur('reprise-auteur', fichier, ici('openCircuits', 'author'), `« ${auteur} » est facultative dans « ${nomEntite} » : l'auteur d'un circuit ouvert, écarté de ses approbateurs, est une relation obligatoire`);
    }
  }

  // Exemptions.
  if (r.exempt) {
    if (!visee.locale && ((r.exempt.notInPast ?? []).length || (r.exempt.rules ?? []).length)) {
      v.erreur('reprise-exemption', fichier, ici('exempt'), `« ${r.entity} » est l'entité d'une dépendance : aucune exemption n'est admise, tous les contrôles du module fournisseur s'appliquent`);
    } else {
      (r.exempt.notInPast ?? []).forEach((membre, i) => {
        const a = entite.attributes?.[membre];
        if (!a?.notInPast) v.erreur('reprise-exemption', fichier, ici('exempt', 'notInPast', i), `« ${membre} » ne porte pas notInPast : l'exemption est sans objet`);
        else if (!repris.has(membre)) v.erreur('reprise-exemption', fichier, ici('exempt', 'notInPast', i), `« ${membre} » n'est repris ni en colonne ni en constante : l'exemption est sans objet`);
      });
      const regles = v.regles(m);
      (r.exempt.rules ?? []).forEach((n, i) => {
        const def = regles?.get(n)?.def;
        if (regles && !(def?.usage === 'validation' && def.entity === nomEntite)) {
          v.erreur('reprise-exemption', fichier, ici('exempt', 'rules', i), `« ${n} » n'est pas une règle validation de « ${nomEntite} » du module`);
        }
      });
    }
  }

  // Cloisonnement : la structure vient du fichier.
  const cloison = cloisonnees.get(`${mEntite.nom}:${nomEntite}`);
  if (cloison?.chemin) {
    const premier = cloison.chemin.split('.')[0];
    if (!repris.has(premier)) {
      v.erreur('reprise-sans-structure', fichier, ici(), `« ${nomEntite} » est cloisonnée par « ${cloison.chemin} » : la reprise reprend « ${premier} » (en colonne ou en constante), pour que la structure de chaque enregistrement vienne du fichier, jamais de l'opérateur`);
    }
  }

  // Composition d'une seconde feuille.
  if (r.lines) verifierLignes(v, m, fichier, ici, r, { mEntite, entite, nomEntite, match });

  // Membres masqués et droit d'écriture (rôles du module de l'entité).
  const roles = Object.entries(mEntite.roles?.roles ?? {});
  for (const [membre, ou] of repris) {
    const a = entite.attributes?.[membre];
    const r2 = entite.relations?.[membre];
    if (etats.has(membre) || a?.readOnly || r2?.readOnly) continue;
    for (const [nomRole, role] of roles) {
      const droits = role.entities?.[nomEntite];
      const d = typeof droits === 'string' ? { access: droits } : droits;
      if (d?.access !== 'write') continue;
      const niveau = d.attributes?.[membre];
      if (niveau === 'read' || niveau === 'none') {
        v.erreur('reprise-membre-masque', fichier, ou === 'colonne' ? ici('columns') : ici('constants', membre), `« ${membre} » est en ${niveau === 'read' ? 'lecture seule' : 'accès none'} pour le rôle « ${nomRole} »${visee.locale ? '' : ` de « ${mEntite.nom} »`}, qui écrit « ${nomEntite} » : un membre ordinaire repris doit être en write pour tout rôle qui écrit l'entité`);
        break;
      }
    }
  }
  const ecrivain = roles.some(([, role]) => {
    const droits = role.entities?.[nomEntite];
    const d = typeof droits === 'string' ? { access: droits } : droits;
    if (d?.access !== 'write' || d.create === false || d.filter) return false;
    if ((r.onExisting ?? 'reject') === 'update' && d.update === false) return false;
    return !role.for && (role.scope === undefined || role.scope === 'all');
  });
  if (!ecrivain) {
    v.avertissement('reprise-sans-droit', fichier, ici('entity'), `aucun rôle de « ${mEntite.nom} » sans for, de portée all et sans filtre n'a le droit write sur « ${nomEntite} »${(r.onExisting ?? 'reject') === 'update' ? ' (avec create et update)' : ' (avec create)'} : la reprise ne pourra être appliquée par personne`);
  }
}

/** Formats déclarés d'une colonne : liste fermée, séparateurs, options sans objet, codes de values. */
function verifierFormats(v, fichier, chemin, colonne, t, separateur) {
  const descripteur = { ...colonne, type: t.type };
  const problemes = [...problemesDeFormats(descripteur, separateur), ...optionsSansObjet(colonne, t.type)];
  if (colonne.values && t.enum) {
    for (const [source, code] of Object.entries(colonne.values)) {
      if (!t.enum.includes(code)) problemes.push(`« ${source} » donne « ${code} », qui n'est pas une valeur de l'énumération (${t.enum.join(', ')})`);
    }
  }
  if (problemes.length) v.erreur('reprise-format', fichier, chemin, problemes.join(' ; '));
}

/** Problème d'une valeur fixe pour un type de lecture, ou null. */
function problemeDeConstante(t, valeur) {
  if (t.type === 'enum' || t.type === 'state') return t.enum.includes(valeur) ? null : `« ${valeur} » n'est pas une valeur admise (${t.enum.join(', ')})`;
  if (t.type === 'boolean') return typeof valeur === 'boolean' ? null : 'un booléen est attendu';
  if (['integer'].includes(t.type)) return Number.isSafeInteger(valeur) ? null : 'un nombre entier est attendu';
  if (['decimal', 'amount'].includes(t.type)) return typeof valeur === 'number' ? null : 'un nombre est attendu';
  if (t.type === 'relations') return 'une relation vers plusieurs ne se fixe pas en constante';
  if (t.type === 'relation') return typeof valeur === 'string' || typeof valeur === 'number' ? null : 'la clé de la cible est attendue';
  if (['date', 'datetime', 'time', 'text', 'email', 'phone', 'url'].includes(t.type)) return typeof valeur === 'string' ? null : 'un texte est attendu';
  return null;
}

/** Membres obligatoires ni repris, ni constants, ni dotés d'un défaut littéral. */
function verifierObligatoires(v, fichier, chemin, entite, repris, nomEntite, exclus = new Set()) {
  const manquants = [];
  for (const [n, a] of Object.entries(entite.attributes ?? {})) {
    if (!a.required || a.computed || repris.has(n) || exclus.has(n)) continue;
    if (a.default !== undefined && (a.default === null || typeof a.default !== 'object')) continue;
    manquants.push(n);
  }
  for (const [n, r] of Object.entries(entite.relations ?? {})) {
    if (!r.required || r.composition || repris.has(n) || exclus.has(n)) continue;
    manquants.push(n);
  }
  if (manquants.length) {
    v.erreur('reprise-obligatoire-absent', fichier, chemin, `${manquants.map((x) => `« ${x} »`).join(', ')} ${manquants.length > 1 ? 'sont obligatoires' : 'est obligatoire'} pour « ${nomEntite} » : ni repris, ni fixés, ni dotés d'une valeur par défaut littérale (un défaut calculé, comme currentUser, n'est pas évalué pour une reprise)`);
  }
}

/** Seconde feuille d'une composition (lines). */
function verifierLignes(v, m, fichier, ici, r, { mEntite, entite, nomEntite, match }) {
  const l = r.lines;
  const problemes = [];
  if (r.source.format !== 'xlsx') problemes.push('une composition se reprend d\'une seconde feuille : lines ne vaut que pour une source xlsx');
  const relation = entite.relations?.[l.relation];
  if (!relation || !relation.composition) problemes.push(`« ${l.relation} » n'est pas une composition de « ${nomEntite} »`);
  const cible = relation ? qualifier(mEntite, relation.target) : null;
  if (relation && qualifier(mEntite, l.entity) !== cible) problemes.push(`l'entité des lignes est « ${l.entity} », la cible de « ${l.relation} » est « ${relation.target} »`);
  if (!match || match.length !== 1) problemes.push('le parent d\'une ligne se désigne par une identité à un seul membre (match)');
  else if (r.columns?.[l.parent]?.member !== match[0]) problemes.push(`la colonne parent « ${l.parent} » n'est pas la colonne de la première feuille qui reprend l'identité (« ${match[0]} »)`);
  if (problemes.length) {
    v.erreur('reprise-lignes', fichier, ici('lines'), problemes.join(' ; '));
    return;
  }
  const enfant = cibleDe(v, mEntite, relation.target);
  if (!enfant) return;
  const repris = new Map();
  const etats = membresDEtat(v, enfant.m, enfant.nom, enfant.entite);
  for (const [entete, colonne] of Object.entries(l.columns)) {
    const chemin = ici('lines', 'columns', entete, 'member');
    if (entete === l.parent) { v.erreur('reprise-lignes', fichier, ici('lines', 'columns', entete), `« ${entete} » est la colonne parent : elle ne se lie à aucun membre de la ligne`); continue; }
    const t = typeDeLecture(v, enfant.m, enfant.entite, colonne.member, etats);
    if (t.probleme) { v.erreur('reprise-membre-inconnu', fichier, chemin, t.probleme); continue; }
    if (repris.has(colonne.member)) { v.erreur('reprise-colonne-en-double', fichier, chemin, `« ${colonne.member} » est déjà repris par une autre colonne`); continue; }
    repris.set(colonne.member, 'colonne');
    verifierFormats(v, fichier, ici('lines', 'columns', entete), colonne, t, null);
  }
  // La relation inverse de la composition (le parent) est remplie par la ligne de la première feuille.
  const exclus = new Set(relation.inverse ? [relation.inverse] : []);
  verifierObligatoires(v, fichier, ici('lines'), enfant.entite, repris, enfant.nom, exclus);
}
