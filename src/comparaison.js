// Comparaison sémantique de deux espaces de travail et résumés en français, calculés à partir des
// métadonnées (jamais rédigés par l'IA) : c'est ce que le studio montre à l'analyste (voir docs/edition.md).
//
// Changement = { nature: 'ajout' | 'suppression' | 'modification' | 'renommage', bloc, fichier,
//                chemin (pointeur JSON de l'élément), resume, details? (liste de phrases) }.
import { clonerEspace } from './espace.js';
import { renommerDansEspace, sorteDeFichier } from './references.js';
import { pointeur } from './anomalies.js';

const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const guillemets = (texte) => `« ${texte} »`;

const TYPES = {
  text: 'texte', integer: 'nombre entier', decimal: 'nombre décimal', amount: 'montant', date: 'date',
  datetime: 'date et heure', time: 'heure', boolean: 'oui/non', email: 'adresse e-mail', phone: 'téléphone',
  url: 'adresse web', file: 'fichier', image: 'image',
};
const CARDINALITES = { manyToOne: 'plusieurs vers une', oneToMany: 'une vers plusieurs', manyToMany: 'plusieurs vers plusieurs', oneToOne: 'une vers une' };
const ACCES = { read: 'lecture', write: 'modification', none: 'aucun accès' };
const USAGES = { validation: 'validation', computation: 'calcul', condition: 'condition', approver: 'approbateur', filter: 'filtre' };
const OPTIONS = {
  maxLength: 'longueur maximale', min: 'minimum', max: 'maximum', default: 'valeur par défaut', precision: 'précision',
  scale: 'décimales', currency: 'devise', pattern: 'motif', multiline: 'plusieurs lignes', notInPast: 'pas dans le passé',
  help: 'aide', description: 'description', accept: 'types acceptés', maxSize: 'taille maximale',
};
const GENRES = { entite: "l'entité", membre: "l'attribut", role: 'le rôle', regle: 'la règle' };

/** Lecture des libellés dans un espace (pour des résumés lisibles). */
function libelles(espace) {
  const domaine = (module) => espace.fichiers.get(`modules/${module}/domain.json`);
  const entite = (module, nom) => {
    const e = domaine(module)?.entities?.[nom];
    return e?.label?.singular ?? nom;
  };
  const typeDe = (module, def) => {
    if (def.type === 'enum') return `liste ${guillemets(def.enum)}`;
    if (def.type === 'reference') {
      const [m, n] = def.reference.includes(':') ? def.reference.split(':') : [module, def.reference];
      return `liste de référence ${guillemets(entite(m, n))}`;
    }
    return TYPES[def.type] ?? def.type;
  };
  const fonctionnalite = (module, nom) => {
    for (const [f, doc] of espace.fichiers) if (f === `modules/${module}/features/${nom}/feature.json`) return doc.label ?? nom;
    return nom;
  };
  const role = (module, nom) => espace.fichiers.get(`modules/${module}/roles.json`)?.roles?.[nom]?.label ?? nom;
  return { entite, typeDe, fonctionnalite, role };
}

/** Options d'un attribut, en clair (obligatoire, unique…). */
function options(def) {
  const o = [];
  if (def.required) o.push('obligatoire');
  if (def.unique) o.push('unique');
  if (def.readOnly) o.push('lecture seule');
  if (def.computed) o.push(def.computed.toImplement ? 'calculé (à développer)' : 'calculé');
  if (def.maxLength) o.push(`${def.maxLength} caractères au plus`);
  if (def.min !== undefined) o.push(`minimum ${def.min}`);
  if (def.max !== undefined) o.push(`maximum ${def.max}`);
  if (def.default !== undefined) o.push(`par défaut ${JSON.stringify(def.default)}`);
  return o;
}

/** Différences de propriétés d'un attribut, en clair. */
function differencesAttribut(L, module, avant, apres) {
  const d = [];
  const booleens = { required: ['devient obligatoire', "n'est plus obligatoire"], unique: ['devient unique', "n'est plus unique"], readOnly: ['passe en lecture seule', "n'est plus en lecture seule"] };
  for (const cle of new Set([...Object.keys(avant), ...Object.keys(apres)])) {
    if (egal(avant[cle], apres[cle])) continue;
    if (booleens[cle]) d.push(apres[cle] ? booleens[cle][0] : booleens[cle][1]);
    else if (cle === 'type' || cle === 'enum' || cle === 'reference') d.push(`type : ${L.typeDe(module, avant)} → ${L.typeDe(module, apres)}`);
    else if (cle === 'label') d.push(`libellé : ${guillemets(avant.label ?? '—')} → ${guillemets(apres.label ?? '—')}`);
    else if (cle === 'computed') d.push('calcul modifié');
    else d.push(`${OPTIONS[cle] ?? cle} : ${avant[cle] === undefined ? '—' : JSON.stringify(avant[cle])} → ${apres[cle] === undefined ? '—' : JSON.stringify(apres[cle])}`);
  }
  return [...new Set(d)];
}

/** Valeurs qui diffèrent entre deux documents (« /chemin ajouté | retiré | modifié »), pour les comparaisons génériques. */
function cheminsDifferents(avant, apres, chemin = []) {
  if (egal(avant, apres)) return [];
  const objets = avant && apres && typeof avant === 'object' && typeof apres === 'object' && Array.isArray(avant) === Array.isArray(apres);
  if (!objets) {
    const quoi = avant === undefined ? 'ajouté' : apres === undefined ? 'retiré' : 'modifié';
    return [`${pointeur(...chemin) || '/'} ${quoi}`];
  }
  return [...new Set([...Object.keys(avant), ...Object.keys(apres)])].flatMap((k) => cheminsDifferents(avant[k], apres[k], [...chemin, k]));
}

/** Compare deux objets indexés par clé : appelle ajout / suppression / modification. */
function parCle(avant = {}, apres = {}, { ajout, suppression, modification }) {
  for (const cle of Object.keys(apres)) if (!Object.hasOwn(avant, cle)) ajout(cle, apres[cle]);
  for (const cle of Object.keys(avant)) {
    if (!Object.hasOwn(apres, cle)) suppression(cle, avant[cle]);
    else if (!egal(avant[cle], apres[cle])) modification(cle, avant[cle], apres[cle]);
  }
}

const parId = (liste = []) => Object.fromEntries(liste.map((x) => [x.id, x]));

/** Comparateurs par sorte de fichier. */
const COMPARATEURS = {
  domain(L, module, fichier, avant, apres, sortie) {
    const bloc = 'domaine';
    parCle(avant.entities, apres.entities, {
      ajout: (nom, e) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('entities', nom),
        resume: `Ajout de l'entité ${guillemets(e.label?.singular ?? nom)}${e.referenceList ? ', liste de référence' : ''}, ${Object.keys(e.attributes ?? {}).length} attribut(s).` }),
      suppression: (nom, e) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('entities', nom), resume: `Suppression de l'entité ${guillemets(e.label?.singular ?? nom)}.` }),
      modification: (nom, a, b) => {
        const libelle = b.label?.singular ?? nom;
        parCle(a.attributes, b.attributes, {
          ajout: (n, def) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('entities', nom, 'attributes', n),
            resume: `Ajout de l'attribut ${guillemets(def.label ?? n)} à ${guillemets(libelle)} : ${[L.typeDe(module, def), ...options(def)].join(', ')}.` }),
          suppression: (n, def) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('entities', nom, 'attributes', n),
            resume: `Suppression de l'attribut ${guillemets(def.label ?? n)} de ${guillemets(libelle)}.` }),
          modification: (n, x, y) => {
            const details = differencesAttribut(L, module, x, y);
            sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('entities', nom, 'attributes', n),
              resume: `Modification de l'attribut ${guillemets(y.label ?? n)} de ${guillemets(libelle)} : ${details.join(' ; ')}.`, details });
          },
        });
        parCle(a.relations, b.relations, {
          ajout: (n, r) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('entities', nom, 'relations', n),
            resume: `Ajout de la relation ${guillemets(r.label ?? n)} de ${guillemets(libelle)} vers ${guillemets(r.target)} (${CARDINALITES[r.kind]}${r.composition ? ', composition' : ''}${r.required ? ', obligatoire' : ''}).` }),
          suppression: (n, r) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('entities', nom, 'relations', n),
            resume: `Suppression de la relation ${guillemets(r.label ?? n)} de ${guillemets(libelle)}.` }),
          modification: (n, x, y) => {
            const details = cheminsDifferents(x, y).map((p) => p.slice(1));
            sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('entities', nom, 'relations', n),
              resume: `Modification de la relation ${guillemets(y.label ?? n)} de ${guillemets(libelle)}.`, details });
          },
        });
        for (const cle of ['label', 'display', 'description', 'referenceList', 'behaviors', 'constraints']) {
          if (egal(a[cle], b[cle])) continue;
          const quoi = { label: 'libellé', display: "attribut d'affichage", description: 'description', referenceList: 'liste de référence', behaviors: 'comportements', constraints: 'contraintes' }[cle];
          sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('entities', nom, cle), resume: `Modification de ${guillemets(libelle)} : ${quoi}.` });
        }
      },
    });
    parCle(avant.enums, apres.enums, {
      ajout: (nom) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('enums', nom), resume: `Ajout de la liste ${guillemets(nom)}.` }),
      suppression: (nom) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('enums', nom), resume: `Suppression de la liste ${guillemets(nom)}.` }),
      modification: (nom, a, b) => {
        const codes = (d) => (Array.isArray(d) ? d : d.values.map((v) => v.code));
        const ajoutes = codes(b).filter((c) => !codes(a).includes(c));
        const retires = codes(a).filter((c) => !codes(b).includes(c));
        const details = [...ajoutes.map((c) => `valeur ${c} ajoutée`), ...retires.map((c) => `valeur ${c} retirée`)];
        sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('enums', nom), resume: `Modification de la liste ${guillemets(nom)}${details.length ? ` : ${details.join(', ')}` : ''}.`, details });
      },
    });
  },

  roles(L, module, fichier, avant, apres, sortie) {
    const bloc = 'roles';
    parCle(avant.roles, apres.roles, {
      ajout: (nom, r) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('roles', nom), resume: `Ajout du rôle ${guillemets(r.label ?? nom)}, accès à ${(r.features ?? []).length} fonctionnalité(s).` }),
      suppression: (nom, r) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('roles', nom), resume: `Suppression du rôle ${guillemets(r.label ?? nom)}.` }),
      modification: (nom, a, b) => {
        const libelle = b.label ?? nom;
        for (const f of (b.features ?? []).filter((x) => !(a.features ?? []).includes(x))) {
          sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('roles', nom, 'features'), resume: `Le rôle ${guillemets(libelle)} a désormais accès à ${guillemets(L.fonctionnalite(module, f))}.` });
        }
        for (const f of (a.features ?? []).filter((x) => !(b.features ?? []).includes(x))) {
          sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('roles', nom, 'features'), resume: `Le rôle ${guillemets(libelle)} n'a plus accès à ${guillemets(L.fonctionnalite(module, f))}.` });
        }
        const acces = (d) => (typeof d === 'string' ? d : d?.access);
        parCle(a.entities, b.entities, {
          ajout: (e, d) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('roles', nom, 'entities', e), resume: `Droits du rôle ${guillemets(libelle)} sur ${guillemets(L.entite(module, e))} : ${ACCES[acces(d)]}.` }),
          suppression: (e) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('roles', nom, 'entities', e), resume: `Le rôle ${guillemets(libelle)} n'a plus de droits sur ${guillemets(L.entite(module, e))}.` }),
          modification: (e, x, y) => sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('roles', nom, 'entities', e),
            resume: acces(x) !== acces(y)
              ? `Droits du rôle ${guillemets(libelle)} sur ${guillemets(L.entite(module, e))} : ${ACCES[acces(x)]} → ${ACCES[acces(y)]}.`
              : `Droits détaillés du rôle ${guillemets(libelle)} sur ${guillemets(L.entite(module, e))} modifiés (attributs ou filtre).` }),
        });
        for (const cle of ['label', 'description']) {
          if (!egal(a[cle], b[cle])) sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('roles', nom, cle), resume: `Modification du rôle ${guillemets(libelle)} : ${cle === 'label' ? 'libellé' : 'description'}.` });
        }
      },
    });
  },

  rules(L, module, fichier, avant, apres, sortie) {
    const bloc = 'regles';
    const decrire = (nom, r) => `${guillemets(r.label ?? nom)} (${USAGES[r.usage]}${r.toImplement ? ', à développer' : ''})`;
    parCle(avant.rules, apres.rules, {
      ajout: (nom, r) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('rules', nom), resume: `Ajout de la règle ${decrire(nom, r)}.` }),
      suppression: (nom, r) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('rules', nom), resume: `Suppression de la règle ${decrire(nom, r)}.` }),
      modification: (nom, a, b) => {
        const details = cheminsDifferents(a, b).map((p) => p.slice(1));
        sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('rules', nom), resume: `Modification de la règle ${decrire(nom, b)}.`, details });
      },
    });
  },

  events(L, module, fichier, avant, apres, sortie) {
    const bloc = 'evenements';
    parCle(avant.events, apres.events, {
      ajout: (nom, e) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('events', nom), resume: `Ajout de l'événement ${guillemets(e.label ?? nom)} sur ${guillemets(L.entite(module, e.entity))}.` }),
      suppression: (nom, e) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('events', nom), resume: `Suppression de l'événement ${guillemets(e.label ?? nom)}.` }),
      modification: (nom, a, b) => sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('events', nom),
        resume: `Modification de l'événement ${guillemets(b.label ?? nom)}${a.version === b.version && !egal(a.payload, b.payload) ? ' (charge utile modifiée sans changement de version)' : ''}.`,
        details: cheminsDifferents(a, b).map((p) => p.slice(1)) }),
    });
  },

  subscriptions(L, module, fichier, avant, apres, sortie) {
    const bloc = 'evenements';
    parCle(parId(avant.subscriptions), parId(apres.subscriptions), {
      ajout: (id, a) => sortie({ nature: 'ajout', bloc, fichier, chemin: '/subscriptions', resume: `Ajout de l'abonnement ${guillemets(a.label ?? id)} à ${guillemets(a.event)}.` }),
      suppression: (id, a) => sortie({ nature: 'suppression', bloc, fichier, chemin: '/subscriptions', resume: `Suppression de l'abonnement ${guillemets(a.label ?? id)}.` }),
      modification: (id, a, b) => sortie({ nature: 'modification', bloc, fichier, chemin: '/subscriptions', resume: `Modification de l'abonnement ${guillemets(b.label ?? id)}.` }),
    });
  },

  feature(L, module, fichier, avant, apres, sortie) {
    const bloc = 'fonctionnalites';
    const nom = apres.label ?? apres.name;
    parCle(parId(avant.menu), parId(apres.menu), {
      ajout: (id, e) => sortie({ nature: 'ajout', bloc, fichier, chemin: '/menu', resume: `Ajout de l'entrée de menu ${guillemets(e.label)} dans ${guillemets(nom)}.` }),
      suppression: (id, e) => sortie({ nature: 'suppression', bloc, fichier, chemin: '/menu', resume: `Suppression de l'entrée de menu ${guillemets(e.label)} de ${guillemets(nom)}.` }),
      modification: (id, a, b) => sortie({ nature: 'modification', bloc, fichier, chemin: '/menu', resume: `Modification de l'entrée de menu ${guillemets(b.label)} de ${guillemets(nom)}.` }),
    });
    parCle(parId(avant.api), parId(apres.api), {
      ajout: (id, a) => sortie({ nature: 'ajout', bloc, fichier, chemin: '/api', resume: `Ajout de l'API ${guillemets(a.label ?? id)} (${a.operation}${a.visibility === 'external' ? ', externe' : ''}) dans ${guillemets(nom)}.` }),
      suppression: (id, a) => sortie({ nature: 'suppression', bloc, fichier, chemin: '/api', resume: `Suppression de l'API ${guillemets(a.label ?? id)}.` }),
      modification: (id, a, b) => sortie({ nature: 'modification', bloc, fichier, chemin: '/api', resume: `Modification de l'API ${guillemets(b.label ?? id)}.` }),
    });
    for (const cle of ['label', 'description']) {
      if (!egal(avant[cle], apres[cle])) sortie({ nature: 'modification', bloc, fichier, chemin: `/${cle}`, resume: `Modification de la fonctionnalité ${guillemets(nom)} : ${cle === 'label' ? 'libellé' : 'description'}.` });
    }
  },
};

/** Comparaison générique d'un fichier sans comparateur dédié (écran, workflow, manifeste…). */
function comparaisonGenerique(sorte, fichier, avant, apres, sortie) {
  const blocs = { screen: 'ecrans', element: 'elements', app: 'projet', module: 'module' };
  const doc = apres ?? avant;
  const lieu = guillemets(fichier.split('/').slice(-2).join('/'));
  // « du » ou « de l' » selon le nom qui suit.
  const deNom = sorte === 'screen' ? `de l'écran ${guillemets(doc.title)}`
    : sorte === 'element' ? (doc.type === 'workflow' ? `du workflow ${lieu}` : `de l'élément ${doc.type} ${lieu}`)
      : sorte === 'app' ? 'du manifeste du projet' : `du descripteur ${guillemets(fichier)}`;
  if (avant === undefined) { sortie({ nature: 'ajout', bloc: blocs[sorte] ?? 'autre', fichier, chemin: '', resume: `Ajout ${deNom}.` }); return; }
  if (apres === undefined) { sortie({ nature: 'suppression', bloc: blocs[sorte] ?? 'autre', fichier, chemin: '', resume: `Suppression ${deNom}.` }); return; }
  const details = cheminsDifferents(avant, apres);
  sortie({ nature: 'modification', bloc: blocs[sorte] ?? 'autre', fichier, chemin: '', resume: `Modification ${deNom} (${details.length} changement(s)).`, details });
}

/**
 * Compare deux espaces. Les renommages du journal (opérations « renommer ») sont présentés comme un
 * seul changement chacun : on les rejoue sur l'espace d'origine avant de comparer le reste.
 */
export function comparer(avant, apres, { journal = [] } = {}) {
  const changements = [];
  const sortie = (c) => changements.push(c);
  let reference = avant;
  const renommages = journal.filter((j) => j.operation.op === 'renommer');
  if (renommages.length) {
    reference = clonerEspace(avant);
    for (const { operation, modifications } of renommages) {
      renommerDansEspace(reference, operation);
      const L = libelles(avant);
      let quoi = `${GENRES[operation.genre]} ${guillemets(operation.ancien)}`;
      if (operation.genre === 'membre') {
        const e = avant.fichiers.get(`modules/${operation.module}/domain.json`)?.entities?.[operation.entite];
        const genre = e?.relations?.[operation.ancien] ? 'la relation' : "l'attribut";
        quoi = `${genre} ${guillemets(operation.ancien)} de ${guillemets(L.entite(operation.module, operation.entite))}`;
      }
      sortie({ nature: 'renommage', bloc: { entite: 'domaine', membre: 'domaine', role: 'roles', regle: 'regles' }[operation.genre], fichier: '', chemin: '',
        resume: `Renommage de ${quoi} en ${guillemets(operation.nouveau)} (${modifications?.length ?? 0} référence(s) mise(s) à jour).`,
        details: (modifications ?? []).map((m) => `${m.fichier} ${pointeur(...m.chemin)} : ${m.avant} → ${m.apres}`) });
    }
  }
  const L = libelles(apres);
  const fichiers = [...new Set([...reference.fichiers.keys(), ...apres.fichiers.keys()])].sort();
  for (const fichier of fichiers) {
    const a = reference.fichiers.get(fichier);
    const b = apres.fichiers.get(fichier);
    if (egal(a, b)) continue;
    const { sorte, module } = sorteDeFichier(fichier);
    const comparateur = COMPARATEURS[sorte];
    if (comparateur && a !== undefined && b !== undefined) comparateur(L, module, fichier, a, b, sortie);
    else if (comparateur) comparateur(L, module, fichier, a ?? {}, b ?? {}, sortie);
    else comparaisonGenerique(sorte, fichier, a, b, sortie);
  }
  return changements;
}
