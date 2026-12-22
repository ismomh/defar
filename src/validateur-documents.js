// Documents d'un enregistrement au validateur (docs/conception-documents.md, section 6 ; docs/validateur.md,
// « Documents ») : documents.json (entité, gabarit et son inventaire, correspondance des champs et compatibilité des
// sources, registre des spécimens), rubrique documents de roles.json, action produce de business-lifecycle 2.4.0
// (enregistrée par le contexte des éléments, vérifiée ici), registres renderOnly du domaine ; puis, après les modules :
// chemin vers une entité cloisonnée dans un document figé (document-chemin-cloisonne), membre affiché à un rôle qui
// ne le lit pas (document-revele-membre), spécimen lu hors du rendu (specimen-lu-hors-rendu).
import { pointeur } from './anomalies.js';
import { controlerRessource } from './ressources.js';
import { typeAdmis } from './fichiers-admis.js';
import { cheminDuGabarit, inventaireDe } from './documents.js';
import { entitesCloisonnees } from './validateur-organisation.js';
import { indexDesUtilisations } from './utilisations.js';

const A_UN = new Set(['manyToOne', 'oneToOne']);
const LISTES = new Set(['radio', 'dropdown', 'list']);
const qualifier = (m, ref) => (ref.includes(':') ? ref : `${m.nom}:${ref}`);

/** Entité « module:Entité » : { m, entite, nom } ou null. */
function entiteQualifiee(v, ref) {
  const [nomModule, nom] = ref.split(':');
  const m = v.examinable(nomModule);
  const entite = m?.domain?.entities?.[nom];
  return entite ? { m, entite, nom } : null;
}

/** Codes d'une énumération (« Nom » du module, ou « module:Nom »), ou null si elle n'est pas lisible. */
function codesDeLEnumeration(v, m, ref) {
  const [nomModule, nom] = ref.includes(':') ? ref.split(':') : [m.nom, ref];
  const def = v.examinable(nomModule)?.domain?.enums?.[nom];
  if (!def) return null;
  return Array.isArray(def) ? def.map((x) => (typeof x === 'string' ? x : x.code)) : (def.values ?? []).map((x) => x.code);
}

/**
 * Chemin d'attribut depuis une entité, à travers des relations vers un enregistrement, et qui finit sur un attribut ou
 * une relation vers un enregistrement : { membres: [{ m, entite, nomEntite, nom, def, relation }], probleme } ;
 * probleme dit pourquoi le chemin n'est pas admis.
 */
export function suivreChemin(v, m, nomEntite, chemin) {
  const membres = [];
  let courant = { m, entite: m.domain?.entities?.[nomEntite], nom: nomEntite };
  const segments = chemin.split('.');
  for (let i = 0; i < segments.length; i += 1) {
    const nom = segments[i];
    if (!courant?.entite) return { membres, probleme: null, incomplet: true };
    const attribut = courant.entite.attributes?.[nom];
    const relation = courant.entite.relations?.[nom];
    if (!attribut && !relation) return { membres, probleme: `« ${nom} » n'est ni un attribut ni une relation de « ${courant.nom} »` };
    membres.push({ m: courant.m, entite: courant.entite, nomEntite: courant.nom, nom, def: attribut ?? relation, relation: Boolean(relation) });
    // Une relation vers plusieurs n'est admise ni au milieu ni au bout du chemin : au bout, le document joindrait le
    // libellé de cibles que la fiche ne montre pas à tous (décision 9d).
    if (relation && !A_UN.has(relation.kind)) return { membres, probleme: `« ${nom} » mène à plusieurs enregistrements : un document ne suit que les relations vers un enregistrement` };
    if (i === segments.length - 1) break;
    if (!relation) return { membres, probleme: `« ${nom} » n'est pas une relation : le chemin ne peut pas continuer au-delà` };
    const cible = entiteQualifiee(v, qualifier(courant.m, relation.target));
    courant = cible ? { m: cible.m, entite: cible.entite, nom: cible.nom } : null;
  }
  return { membres, probleme: null };
}

/** Le contexte des éléments note chaque action produce ; elle est vérifiée par verifierDocuments. */
export function noterProduction(v, m, fichier, produce, chemin, { entity } = {}) {
  const etat = v.etat(m);
  (etat.productions ??= []).push({ produce, chemin, fichier, entity });
}

/** Registre des spécimens d'un attribut renderOnly (domain.json) : titulaire unique vers l'entité des utilisateurs. */
function verifierRegistres(v, m) {
  const utilisateurs = v.app.auth?.user?.entity ?? null;
  for (const [nomEntite, e] of Object.entries(m.domain?.entities ?? {})) {
    for (const [nom, a] of Object.entries(e.attributes ?? {})) {
      if (!a.renderOnly) continue;
      const chemin = pointeur('entities', nomEntite, 'attributes', nom, 'renderOnly');
      if (a.type !== 'image') {
        v.erreur('registre-de-specimens-invalide', m.fichiers.domain, chemin, `« ${nom} » : seul un attribut image peut être un spécimen de signature (renderOnly)`);
        continue;
      }
      const titulaire = a.renderOnly.holder;
      const relation = e.relations?.[titulaire];
      const unique = relation?.kind === 'oneToOne'
        || (relation?.kind === 'manyToOne' && (e.constraints ?? []).some((c) => c.rule === 'unique' && Array.isArray(c.fields) && c.fields.length === 1 && c.fields[0] === titulaire));
      if (!relation) {
        v.erreur('registre-de-specimens-invalide', m.fichiers.domain, `${chemin}/holder`, `le titulaire « ${titulaire} » n'est pas une relation de « ${nomEntite} »`);
      } else if (!unique) {
        v.erreur('registre-de-specimens-invalide', m.fichiers.domain, `${chemin}/holder`,
          `le titulaire « ${titulaire} » doit être unique : une relation oneToOne, ou manyToOne couverte par une contrainte unique sur « ${titulaire} » seul`);
      } else if (!utilisateurs) {
        v.erreur('registre-de-specimens-invalide', m.fichiers.domain, `${chemin}/holder`, 'un registre de spécimens demande l\'entité des utilisateurs (auth.user.entity de app.json)');
      } else if (qualifier(m, relation.target) !== utilisateurs) {
        v.erreur('registre-de-specimens-invalide', m.fichiers.domain, `${chemin}/holder`,
          `le titulaire « ${titulaire} » doit désigner l'entité des utilisateurs (${utilisateurs}), pas « ${relation.target} »`);
      }
    }
  }
}

/** Inventaire du gabarit d'un document, ou null (absent, invalide : déjà signalé, ou module du catalogue). */
function inventaireDuDocument(v, m, nom, d, fichier) {
  if (m.origine !== 'local') return null;
  const rel = cheminDuGabarit(m.nom, d.template);
  (v.ressourcesCitees ??= new Set()).add(rel);
  const r = v.projet.ressources?.get(rel);
  if (!r) {
    v.erreur('ressource-introuvable', fichier, pointeur('documents', nom, 'template'), `le gabarit « ${rel} » n'existe pas dans le projet`);
    return null;
  }
  if (controlerRessource(rel, r.octets).length) return null; // ressource-invalide, signalée sur la ressource
  const inventaire = inventaireDe(r.octets, r.empreinte);
  return inventaire.problemes.length ? null : inventaire;
}

/**
 * Décision que le document montre (nom ou signature) alors qu'un remplaçant a pu la prendre, sans champ qui dise pour
 * qui (docs/conception-remplacements.md, section « Documents ») : un avertissement par étape ou transition.
 */
function signalerLesRemplacementsTus(v, fichier, base, d, workflows) {
  const admetUnRemplacant = (source) => workflows.some((w) => {
    const circuit = source.step !== undefined ? source.step.split('.')[0] : (w.transitions ?? []).find((t) => t.id === source.transition)?.approval;
    return Boolean(circuit && w.approvals?.[circuit]?.delegation);
  });
  const acte = (source) => (source.step !== undefined ? `step ${source.step}` : source.transition !== undefined ? `transition ${source.transition}` : null);
  const champs = Object.entries(d.fields ?? {}).filter(([, s]) => acte(s));
  const dits = new Set(champs.filter(([, s]) => s.show === 'onBehalfOf').map(([, s]) => acte(s)));
  for (const [nom, source] of champs) {
    if (!['by', 'signature'].includes(source.show) || dits.has(acte(source)) || !admetUnRemplacant(source)) continue;
    dits.add(acte(source));
    const quoi = source.step !== undefined ? `l'étape « ${source.step} »` : `la transition « ${source.transition} »`;
    v.avertissement('remplacement-non-mentionne', fichier, pointeur(...base, 'fields', nom),
      `le circuit admet un remplaçant, mais le document ne dit pas pour qui ${quoi} a été décidée : liez un champ de texte à la personne remplacée (show : onBehalfOf)`);
  }
}

/** Sortes de champ admises par une source, et ce qu'elle y écrit (pour le message). */
function sortesAdmises(source, feuille) {
  if (source.status || source.verification) return ['text'];
  if (source.step || source.transition) return source.show === 'signature' ? ['button'] : ['text'];
  if (!feuille) return ['text'];
  if (feuille.relation) return ['text'];
  switch (feuille.def.type) {
    case 'boolean': return ['text', 'checkbox'];
    case 'enum': return ['text', 'radio', 'dropdown', 'list'];
    case 'image': return ['button'];
    default: return ['text'];
  }
}

const NOMS_DES_SORTES = { text: 'texte', checkbox: 'case à cocher', radio: 'boutons radio', dropdown: 'liste déroulante', list: 'liste', button: 'bouton (image)', signature: 'signature numérique', inconnu: 'inconnu' };

/**
 * Source value d'un champ, lue depuis l'entité nomEntite (celle du document, ou celle de la ligne) : chemin, spécimen lu
 * hors du rendu, correspondance options. Rend { feuille } (dernier membre du chemin, ou null s'il n'est pas lisible), ou
 * { refusee: true } quand l'anomalie est déjà dite.
 */
function verifierValeur(v, m, nomEntite, source, fichier, cheminChamp) {
  const suivi = suivreChemin(v, m, nomEntite, source.value);
  if (suivi.probleme) {
    v.erreur('reference-inconnue', fichier, pointeur(...cheminChamp, 'value'), suivi.probleme);
    return { refusee: true };
  }
  const feuille = suivi.incomplet ? null : suivi.membres.at(-1);
  if (feuille && !feuille.relation && feuille.def.renderOnly) {
    v.erreur('specimen-lu-hors-rendu', fichier, pointeur(...cheminChamp, 'value'),
      `« ${source.value} » est un spécimen de signature : il ne se place dans un document que par une source signature (step ou transition), à travers specimens`);
    return { refusee: true };
  }
  if (source.options !== undefined) {
    if (feuille?.def?.type !== 'enum') {
      v.erreur('source-incompatible', fichier, pointeur(...cheminChamp, 'options'), 'options ne vaut que pour un attribut de type énumération');
    } else {
      const codes = codesDeLEnumeration(v, feuille.m, feuille.def.enum);
      for (const code of Object.keys(source.options)) {
        if (codes && !codes.includes(code)) v.erreur('reference-inconnue', fichier, pointeur(...cheminChamp, 'options', code), `« ${code} » n'est pas un code de l'énumération « ${feuille.def.enum} »`);
      }
    }
  }
  return { feuille };
}

/** Pourquoi cette source ne peut pas remplir ce champ du gabarit (sorte, option manquante), ou null. */
function incompatibilite(v, champ, source, feuille) {
  const admises = sortesAdmises(source, feuille);
  if (!admises.includes(champ.type)) {
    return `le champ « ${champ.name} » du gabarit est de sorte « ${NOMS_DES_SORTES[champ.type] ?? champ.type} » : cette source ne peut remplir que ${admises.map((s) => `« ${NOMS_DES_SORTES[s]} »`).join(' ou ')}`;
  }
  // Énumération dans une liste ou des boutons radio : chaque code doit avoir son option dans le gabarit.
  if (LISTES.has(champ.type) && feuille?.def?.type === 'enum') {
    const codes = codesDeLEnumeration(v, feuille.m, feuille.def.enum) ?? [];
    const manquantes = codes.map((c) => String(source.options?.[c] ?? c)).filter((o) => !(champ.options ?? []).includes(o));
    if (manquantes.length) {
      return `le champ « ${champ.name} » n'a pas d'option ${manquantes.map((o) => `« ${o} »`).join(', ')} (options du gabarit : ${(champ.options ?? []).join(', ') || 'aucune'}) : donnez la correspondance par options`;
    }
  }
  return null;
}

/** Composition citée par des lignes répétées : { relation, entite: { m, entite, nom } }, ou null. */
function compositionDesRangees(m, d, rangees) {
  const relation = m.domain?.entities?.[d.entity]?.relations?.[rangees.relation];
  const entite = relation?.composition ? m.domain.entities[relation.target] : null;
  return entite ? { relation, entite: { m, entite, nom: relation.target } } : null;
}

/**
 * Lignes répétées d'un document (rows ; docs/conception-rapports.md, décision R7) : la composition existe et sa borne
 * (maxItems) tient dans les rangées du gabarit, chaque rangée a son champ, chaque colonne une source que tous ses champs
 * admettent. Une anomalie par colonne, jamais par rangée. Rend les noms des champs que les rangées remplissent.
 */
function verifierRangees(v, m, d, { fichier, base, champs, vides }) {
  const noms = new Set();
  for (const [prefixe, r] of Object.entries(d.rows ?? {})) {
    const cheminRangees = [...base, 'rows', prefixe];
    const composition = compositionDesRangees(m, d, r);
    if (!composition) {
      const relation = m.domain.entities[d.entity].relations?.[r.relation];
      v.erreur('reference-inconnue', fichier, pointeur(...cheminRangees, 'relation'), relation
        ? `« ${r.relation} » n'est pas une composition de « ${d.entity} » : des lignes répétées montrent les lignes d'une composition`
        : `« ${r.relation} » n'est pas une relation de « ${d.entity} »`);
    } else if (composition.relation.maxItems === undefined || composition.relation.maxItems > r.count) {
      v.erreur('composition-non-bornee', fichier, pointeur(...cheminRangees, 'count'), composition.relation.maxItems === undefined
        ? `« ${d.entity}.${r.relation} » n'a pas de nombre de lignes au plus (maxItems) : le gabarit n'a que ${r.count} rangée(s), une liste plus longue n'y tiendrait pas`
        : `« ${d.entity}.${r.relation} » admet ${composition.relation.maxItems} lignes (maxItems), le gabarit n'a que ${r.count} rangée(s)`);
    }
    for (const [colonne, source] of Object.entries(r.fields)) {
      const cheminColonne = [...cheminRangees, 'fields', colonne];
      const attendus = Array.from({ length: r.count }, (_, i) => `${prefixe}.${i + 1}.${colonne}`);
      attendus.forEach((n) => noms.add(n));
      const doubles = attendus.filter((n) => Object.hasOwn(d.fields ?? {}, n) || vides.has(n));
      if (doubles.length) v.erreur('champ-de-gabarit-double', fichier, pointeur(...cheminColonne), `${doubles.map((n) => `« ${n} »`).join(', ')} : rempli par une rangée (rows) et par fields ou blank à la fois`);
      const absents = champs ? attendus.filter((n) => !champs.has(n)) : [];
      if (absents.length) {
        v.erreur('champ-de-gabarit-inconnu', fichier, pointeur(...cheminColonne),
          `le gabarit n'a pas de champ ${absents.slice(0, 3).map((n) => `« ${n} »`).join(', ')}${absents.length > 3 ? ` (et ${absents.length - 3} autre(s))` : ''} : une rangée numérotée de 1 à ${r.count} a un champ « ${prefixe}.<rang>.${colonne} »`);
      }
      if (!composition) continue;
      const lue = verifierValeur(v, m, composition.entite.nom, source, fichier, cheminColonne);
      if (lue.refusee || !champs) continue;
      const probleme = attendus.filter((n) => champs.has(n)).map((n) => incompatibilite(v, champs.get(n), source, lue.feuille)).find(Boolean);
      if (probleme) v.erreur('source-incompatible', fichier, pointeur(...cheminColonne), probleme);
    }
  }
  return noms;
}

/** Vérifie documents.json, la rubrique documents de roles.json et les actions produce d'un module. */
export function verifierDocuments(v, m) {
  verifierRegistres(v, m);
  const fichier = m.fichiers.documents;
  const documents = m.documents?.documents ?? {};
  const etat = v.etat(m);
  const workflows = (etat.workflows ?? []).map((x) => x.document);

  for (const [nom, d] of Object.entries(documents)) {
    const base = ['documents', nom];
    const entite = m.domain?.entities?.[d.entity];
    if (!entite) {
      v.erreur('reference-inconnue', fichier, pointeur(...base, 'entity'), `l'entité « ${d.entity} » n'existe pas dans le module « ${m.nom} »`);
      inventaireDuDocument(v, m, nom, d, fichier); // le gabarit reste cité : pas de ressource-orpheline en cascade
      continue;
    }
    // Registre des spécimens.
    let registre = null;
    if (d.specimens) {
      const [nomRegistre, nomImage] = d.specimens.split('.');
      const e = m.domain.entities[nomRegistre];
      const a = e?.attributes?.[nomImage];
      if (!e) v.erreur('reference-inconnue', fichier, pointeur(...base, 'specimens'), `l'entité « ${nomRegistre} » n'existe pas dans le module « ${m.nom} »`);
      else if (!a) v.erreur('reference-inconnue', fichier, pointeur(...base, 'specimens'), `« ${nomImage} » n'est pas un attribut de « ${nomRegistre} »`);
      else if (a.type !== 'image' || !a.renderOnly) v.erreur('registre-de-specimens-invalide', fichier, pointeur(...base, 'specimens'), `« ${d.specimens} » n'est pas un spécimen de signature : un attribut image déclaré renderOnly est attendu`);
      else registre = { nomRegistre, nomImage };
    }

    const inventaire = inventaireDuDocument(v, m, nom, d, fichier);
    const champs = inventaire ? new Map(inventaire.champs.map((c) => [c.name, c])) : null;
    const vides = new Set(d.blank ?? []);
    (d.blank ?? []).forEach((n, i) => {
      if (champs && !champs.has(n)) v.erreur('champ-de-gabarit-inconnu', fichier, pointeur(...base, 'blank', i), `le gabarit n'a pas de champ « ${n} » (${[...champs.keys()].join(', ') || 'aucun champ'})`);
      if (Object.hasOwn(d.fields ?? {}, n)) v.erreur('champ-de-gabarit-double', fichier, pointeur(...base, 'blank', i), `le champ « ${n} » est à la fois lié (fields) et laissé vide (blank)`);
    });

    for (const [nomChamp, source] of Object.entries(d.fields ?? {})) {
      const cheminChamp = [...base, 'fields', nomChamp];
      const champ = champs?.get(nomChamp);
      if (champs && !champ) {
        v.erreur('champ-de-gabarit-inconnu', fichier, pointeur(...cheminChamp), `le gabarit n'a pas de champ « ${nomChamp} » (${[...champs.keys()].join(', ') || 'aucun champ'})`);
      }
      let feuille = null;
      if (source.value !== undefined) {
        const lue = verifierValeur(v, m, d.entity, source, fichier, cheminChamp);
        if (lue.refusee) continue;
        feuille = lue.feuille;
      } else if (source.step !== undefined) {
        const [circuit, nomEtape] = source.step.split('.');
        const porteurs = workflows.filter((w) => w.entity === d.entity && w.approvals?.[circuit]);
        if (etat.transitionsCompletes !== false || porteurs.length) {
          if (!porteurs.length) {
            v.erreur('reference-inconnue', fichier, pointeur(...cheminChamp, 'step'), `aucun cycle de vie de « ${d.entity} » n'a de circuit « ${circuit} »`);
            continue;
          }
          // Circuit déclaré par plusieurs cycles de vie : etape-ambigue est déjà signalée sur le cycle de vie (une étape
          // citée est nommée, et verifierEtapesAmbigues refuse alors le circuit homonyme) ; pas de seconde anomalie ici.
          if (porteurs.length > 1) continue;
          const etapes = porteurs[0].approvals[circuit].steps ?? [];
          if (!etapes.some((s) => s.name === nomEtape)) {
            const nommees = etapes.filter((s) => s.name).map((s) => s.name);
            v.erreur('reference-inconnue', fichier, pointeur(...cheminChamp, 'step'),
              `le circuit « ${circuit} » n'a pas d'étape nommée « ${nomEtape} » (${nommees.length ? nommees.join(', ') : 'aucune étape nommée : une étape citée par un document doit porter un nom'})`);
            continue;
          }
        }
      } else if (source.transition !== undefined) {
        const connues = etat.transitions?.get(d.entity);
        if (etat.transitionsCompletes !== false && !connues?.has(source.transition)) {
          v.erreur('reference-inconnue', fichier, pointeur(...cheminChamp, 'transition'), `« ${source.transition} » n'est pas une transition de « ${d.entity} »`);
          continue;
        }
      }
      if ((source.step !== undefined || source.transition !== undefined) && source.show === 'signature' && !registre && !d.specimens) {
        v.erreur('registre-de-specimens-invalide', fichier, pointeur(...cheminChamp, 'show'), 'un emplacement de signature demande un registre de spécimens (specimens) au document');
      }
      if (!champ) continue;
      const probleme = incompatibilite(v, champ, source, feuille);
      if (probleme) v.erreur('source-incompatible', fichier, pointeur(...cheminChamp), probleme);
    }
    const desRangees = verifierRangees(v, m, d, { fichier, base, champs, vides });
    signalerLesRemplacementsTus(v, fichier, base, d, workflows.filter((w) => w.entity === d.entity));
    if (champs) {
      for (const n of champs.keys()) {
        if (!Object.hasOwn(d.fields ?? {}, n) && !vides.has(n) && !desRangees.has(n)) {
          v.avertissement('champ-de-gabarit-libre', fichier, pointeur(...base), `le champ « ${n} » du gabarit n'est ni lié (fields) ni déclaré vide (blank) : il restera tel que le gabarit le porte`);
        }
      }
    }
  }

  // Rubrique documents des rôles.
  for (const [nomRole, role] of Object.entries(m.roles?.roles ?? {})) {
    (role.documents ?? []).forEach((n, i) => {
      if (!documents[n]) v.erreur('reference-inconnue', m.fichiers.roles, pointeur('roles', nomRole, 'documents', i), `le document « ${n} » n'est pas déclaré dans documents.json du module`);
    });
  }

  // Actions produce (business-lifecycle 2.4.0).
  etat.documentsProduits = new Map(); // nom du document → [attributs attachTo]
  for (const p of etat.productions ?? []) {
    const d = documents[p.produce.document];
    if (!d) {
      v.erreur('reference-inconnue', p.fichier, pointeur(...p.chemin, 'document'), `le document « ${p.produce.document} » n'est pas déclaré dans documents.json du module`);
      continue;
    }
    if (!m.domain?.entities?.[d.entity]) continue; // entité du document inconnue : déjà signalée sur documents.json
    if (d.entity !== p.entity) {
      v.erreur('reference-inconnue', p.fichier, pointeur(...p.chemin, 'document'), `le document « ${p.produce.document} » porte sur « ${d.entity} », pas sur « ${p.entity} »`);
      continue;
    }
    const a = m.domain?.entities?.[p.entity]?.attributes?.[p.produce.attachTo];
    if (!a || a.type !== 'file' || a.readOnly !== true) {
      v.erreur('document-attache-invalide', p.fichier, pointeur(...p.chemin, 'attachTo'),
        `« ${p.produce.attachTo} » doit être un attribut de type file en lecture seule (readOnly) de « ${p.entity} » : le document produit y est attaché`);
      continue;
    }
    // Le PDF produit est attaché par le système, sans les contrôles d'accept et de maxSize que subit une personne : un
    // attribut qui n'admet pas le PDF, ou qui borne une taille que le modèle ne borne pas, est refusé.
    if (!typeAdmis(a.accept, { name: 'document.pdf', contentType: 'application/pdf' })) {
      v.erreur('document-attache-invalide', p.fichier, pointeur(...p.chemin, 'attachTo'),
        `« ${p.produce.attachTo} » n'admet pas le PDF (accept : ${a.accept.join(', ')}) : ajoutez application/pdf, ou retirez accept`);
      continue;
    }
    if (a.maxSize !== undefined) {
      v.erreur('document-attache-invalide', p.fichier, pointeur(...p.chemin, 'attachTo'),
        `« ${p.produce.attachTo} » borne la taille de ses fichiers (maxSize ${a.maxSize}) : la taille d'un document produit ne l'est pas ; retirez maxSize`);
      continue;
    }
    if (!etat.documentsProduits.has(p.produce.document)) etat.documentsProduits.set(p.produce.document, []);
    etat.documentsProduits.get(p.produce.document).push(p.produce.attachTo);
  }
}

/** Niveau d'un rôle sur un membre d'une entité (droits de roles.json) : none, read, write, ou null sans droit sur l'entité. */
export function niveauDuRole(role, nomEntite, membre) {
  const droits = role.entities?.[nomEntite];
  if (droits === undefined) return null;
  if (typeof droits === 'string') return droits;
  return droits.attributes?.[membre] ?? droits.access;
}

/**
 * Rôles de module que tient ensemble une personne qui a le rôle nomRole du module m : pour chaque rôle applicatif qui
 * l'inclut, ses rôles inclus ; sans rôle applicatif qui l'inclue, le rôle seul. Rend [[{ module, role }]].
 */
function rolesTenusAvec(v, m, nomRole) {
  const qualifie = `${m.nom}:${nomRole}`;
  const applicatifs = Object.values(v.app.roles ?? {}).filter((r) => (r.includes ?? []).includes(qualifie));
  const listes = applicatifs.length ? applicatifs.map((r) => r.includes ?? []) : [[qualifie]];
  return listes.map((liste) => liste.map((ref) => {
    const [module, nom] = ref.split(':');
    return { module, role: v.examinable(module)?.roles?.roles?.[nom] ?? null };
  }).filter((x) => x.role));
}

/**
 * Membre x atteint au-delà d'une relation (indice > 0 du chemin), caché dans la fiche à une personne qui tient le rôle
 * nomRole : comme suiteIllisible du moteur, il se lit si un des rôles qu'elle tient avec lui (même rôle applicatif)
 * le lit ; sans aucun droit sur son entité, seuls une relation et l'attribut d'affichage se lisent. Une entité d'un
 * autre module est jugée par les rôles de ce module tenus avec lui.
 */
export function suiteCachee(v, m, nomRole, x) {
  return rolesTenusAvec(v, m, nomRole).some((liste) => {
    const niveaux = liste.filter(({ module }) => module === x.m.nom).map(({ role }) => niveauDuRole(role, x.nomEntite, x.nom)).filter((n) => n !== null);
    if (!niveaux.length) return !x.deLaLigne && !(x.relation || x.entite.display === x.nom);
    return niveaux.every((n) => n === 'none');
  });
}

/**
 * Après les modules : document-chemin-cloisonne (document figé), document-revele-membre (avertissement) et
 * specimen-lu-hors-rendu (citations d'un spécimen ailleurs que dans un rendu).
 */
export function verifierDocumentsApresModules(v) {
  const cloisonnees = entitesCloisonnees(v);
  for (const m of v.modules.values()) {
    if (!v.examinable(m.nom) || !m.documents) continue;
    const etat = v.etat(m);
    const fichier = m.fichiers.documents;
    for (const [nom, d] of Object.entries(m.documents.documents ?? {})) {
      if (!m.domain?.entities?.[d.entity]) continue;
      const produit = etat.documentsProduits?.get(nom) ?? [];
      // Rôles qui peuvent obtenir le document : à la demande (rubrique documents), ou par l'attribut attachTo.
      const roles = Object.entries(m.roles?.roles ?? {}).filter(([, r]) => {
        if (niveauDuRole(r, d.entity, '') === null) return false;
        if ((r.documents ?? []).includes(nom)) return true;
        return produit.some((attribut) => (niveauDuRole(r, d.entity, attribut) ?? 'none') !== 'none');
      });
      const juger = (membres, chemin, source) => {
        if (produit.length) {
          // Les lignes d'une composition sont de l'enregistrement : les lire n'est pas traverser une entité cloisonnée.
          const traverse = membres.slice(0, -1).find((x) => x.relation && !x.liste && cloisonnees.has(qualifier(x.m, x.def.target)));
          if (traverse) {
            v.erreur('document-chemin-cloisonne', fichier, chemin,
              `le document « ${nom} » est produit (produce) et lu par d'autres que son producteur : « ${source.value} » traverse « ${traverse.nom} », vers une entité cloisonnée ; recopiez la valeur sur l'enregistrement par un set de la transition`);
          }
        }
        for (const [nomRole, r] of roles) {
          const cache = membres.find((x, i) => (i === 0 ? niveauDuRole(r, x.nomEntite, x.nom) === 'none' : suiteCachee(v, m, nomRole, x)));
          if (cache) {
            v.avertissement('document-revele-membre', fichier, chemin,
              `le rôle « ${nomRole} » peut obtenir le document « ${nom} », qui affiche « ${source.value} », alors qu'il ne lit pas « ${cache.nomEntite}.${cache.nom} » (à « none », ou sans droit sur « ${cache.nomEntite} »)`);
          }
        }
      };
      for (const [nomChamp, source] of Object.entries(d.fields ?? {})) {
        if (source.value === undefined) continue;
        const { membres, probleme } = suivreChemin(v, m, d.entity, source.value);
        if (!probleme) juger(membres, pointeur('documents', nom, 'fields', nomChamp, 'value'), source);
      }
      // Lignes répétées : la liste elle-même se lit par le rôle, puis la suite du chemin depuis la ligne.
      for (const [prefixe, r] of Object.entries(d.rows ?? {})) {
        const composition = compositionDesRangees(m, d, r);
        if (!composition) continue;
        const entite = m.domain.entities[d.entity];
        const liste = { m, entite, nomEntite: d.entity, nom: r.relation, def: composition.relation, relation: true, liste: true };
        for (const [colonne, source] of Object.entries(r.fields)) {
          const { membres, probleme } = suivreChemin(v, m, composition.entite.nom, source.value);
          if (probleme) continue;
          if (membres[0]) membres[0].deLaLigne = true; // sans droit propre sur l'entité des lignes, une ligne se lit avec son parent
          juger([liste, ...membres], pointeur('documents', nom, 'rows', prefixe, 'fields', colonne, 'value'), source);
        }
      }
    }
  }
  verifierLecturesDesSpecimens(v);
  verifierApprobations(v);
}

/**
 * signoffs.json (décision 9) : chaque approbation cite un document déclaré, un scénario ordinaire (jamais tenu à
 * l'écart) qui nomme l'enregistrement par une étape create, et un persona du jeu d'essai. Que l'approbation vaille
 * encore pour la version courante, le bon le dit (section « Documents ») : ce n'est pas une anomalie.
 */
function verifierApprobations(v) {
  const approbations = v.projet.signoffs;
  const doc = approbations?.document;
  if (!doc) return;
  const { fichier } = approbations;
  const scenarios = new Map();
  for (const m of v.modules.values()) {
    for (const f of m.features?.values() ?? []) {
      for (const sc of f.scenarios?.document?.scenarios ?? []) scenarios.set(`${m.nom}:${sc.id}`, sc);
    }
  }
  const personas = v.projet.trial?.document?.personas ?? {};
  for (const [ref, a] of Object.entries(doc.documents ?? {})) {
    const [module, nom] = ref.split(':');
    const m = v.modules.get(module);
    if (!m?.documents?.documents?.[nom]) {
      v.erreur('reference-inconnue', fichier, pointeur('documents', ref), `le module « ${module} » ne déclare aucun document « ${nom} » (documents.json)`);
      continue;
    }
    const sc = scenarios.get(a.scenario);
    if (!sc) {
      v.erreur('scenario-inconnu', fichier, pointeur('documents', ref, 'scenario'), `aucun scénario « ${a.scenario.split(':')[1]} » dans le module « ${a.scenario.split(':')[0]} »`);
    } else if (sc.holdout) {
      v.erreur('scenario-tenu-a-l-ecart', fichier, pointeur('documents', ref, 'scenario'), `le scénario « ${a.scenario} » est tenu à l'écart : il ne sert pas à approuver un rendu, choisissez un scénario ordinaire`);
    } else {
      const creation = (sc.steps ?? []).find((e) => e?.create && e.name === a.record);
      if (!creation) {
        v.erreur('reference-inconnue', fichier, pointeur('documents', ref, 'record'), `le scénario « ${a.scenario} » ne nomme aucun enregistrement « ${a.record} » (name d'une étape create)`);
      } else if (m.domain?.entities?.[m.documents.documents[nom].entity] // une entité inconnue est signalée par documents.json
        && creation.create !== m.documents.documents[nom].entity && creation.create !== `${module}:${m.documents.documents[nom].entity}`) {
        v.erreur('reference-inconnue', fichier, pointeur('documents', ref, 'record'), `« ${a.record} » est un enregistrement de « ${creation.create} », pas de « ${m.documents.documents[nom].entity} » (l'entité du document)`);
      }
    }
    if (!Object.hasOwn(personas, a.persona)) {
      v.erreur('persona-inconnu', fichier, pointeur('documents', ref, 'persona'), `aucun persona « ${a.persona} » dans le jeu d'essai (trial.json)`);
    }
  }
}

/** Lieux où un spécimen peut être cité : sa déclaration de droits, le registre d'un document, les données d'essai. */
function citationAdmise(u) {
  const sorte = u.fichier.split('/').at(-1);
  if (u.cause === 'cle-membre' && sorte === 'roles.json') return true;
  if (u.cause === 'membre-qualifie' && sorte === 'documents.json') return true;
  if (/^modules\/[^/]+\/data\//.test(u.fichier) || u.fichier === 'trial.json' || sorte === 'requirements.json') return true;
  // Scénarios : vérifiés étape par étape (with refusé, constats lus par l'observation admis ; validateur-execution.js).
  if (/\/scenarios\.json$/.test(u.fichier)) return true;
  return false;
}

/**
 * Décision 8 amendée (étape 7, retenue par délégation, à revoir par Ismaël) : le seul « field » lié directement à
 * l'attribut renderOnly, dans un écran « form » de l'entité qui le porte (le registre des spécimens), est admis en
 * dépôt seul : le client n'en montre ni aperçu ni lien de téléchargement, la présentation { name, size, contentType }
 * étant déjà servie. Colonnes, expressions, autres écrans et chemins restent refusés.
 */
function depotDansLeRegistre(espace, s, u) {
  if (u.source?.sorte !== 'ecran' || u.source.module !== s.module || u.via) return false;
  if (!/\/field\/bind$/.test(u.chemin)) return false;
  const ecran = espace.fichiers.get(u.fichier);
  if (ecran?.template !== 'form' || ecran.entity !== s.entite) return false;
  return valeurAuPointeur(ecran, u.chemin) === s.nom;
}

function valeurAuPointeur(doc, chemin) {
  let x = doc;
  for (const brut of chemin.split('/').slice(1)) {
    const cle = brut.replaceAll('~1', '/').replaceAll('~0', '~');
    if (x === null || typeof x !== 'object') return undefined;
    x = x[cle];
  }
  return x;
}

/** Citations d'un spécimen (attribut renderOnly) ailleurs que dans le rendu, par l'index « où est utilisé ». */
function verifierLecturesDesSpecimens(v) {
  const specimens = [];
  for (const m of v.modules.values()) {
    if (!v.examinable(m.nom) || m.origine !== 'local') continue;
    for (const [nomEntite, e] of Object.entries(m.domain?.entities ?? {})) {
      for (const [nom, a] of Object.entries(e.attributes ?? {})) if (a.renderOnly) specimens.push({ module: m.nom, entite: nomEntite, nom });
    }
  }
  if (!specimens.length || !v.projet.lus) return;
  const espace = { fichiers: new Map([...v.projet.lus].filter(([rel]) => rel === 'app.json' || rel.startsWith('modules/'))), catalogue: v.projet.catalogue };
  let index;
  try {
    index = indexDesUtilisations(espace);
  } catch {
    return; // projet incomplet : les références illisibles sont signalées ailleurs
  }
  const vus = new Set();
  for (const s of specimens) {
    for (const u of index.utilisations.get(`membre|${s.module}|${s.entite}|${s.nom}`) ?? []) {
      if (citationAdmise(u) || depotDansLeRegistre(espace, s, u)) continue;
      // La valeur d'un document est signalée par verifierDocuments ; une utilisation par second saut l'est par la règle.
      if (u.via || (u.cause === 'chemin' && u.fichier.endsWith('/documents.json'))) continue;
      const cle = `${u.fichier}#${u.chemin}`;
      if (vus.has(cle)) continue;
      vus.add(cle);
      v.erreur('specimen-lu-hors-rendu', u.fichier, u.chemin,
        `« ${s.entite}.${s.nom} » est un spécimen de signature (renderOnly) : seul le rendu d'un document le lit ; il ne peut pas être cité ici (${u.cause})`);
    }
  }
}
