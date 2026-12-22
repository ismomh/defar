// Documents d'un enregistrement dans le moteur de référence (docs/execution.md, « Documents » ; docs/conception-
// documents.md, décisions 6 à 8, section 6). Un document est un gabarit PDF à champs, rempli par une correspondance
// à sources fermées (value, step, transition, status, verification) :
//  - à la demande (GET …/{id}/_documents/{nom}), par un rôle qui cite le document dans sa rubrique documents ET voit
//    lui-même l'enregistrement par son filtre et sa portée ; marqué « Document non définitif », rien n'est conservé ;
//  - figé, par l'action produce d'une transition, dans la transaction : le PDF est déposé dans _files avec la marque
//    produced { document, record, sha256, code } et devient la valeur de l'attribut attachTo.
// Les valeurs canoniques (defar-document-valeurs/1), seules comparées entre les moteurs, sont calculées ici puis
// jointes au PDF (valeurs.json). Un spécimen de signature (attribut image renderOnly) n'est lu que par le rendu.
import { createHash } from 'node:crypto';
import { estObjet } from './commun.js';
import { introuvable, interdit, invalide } from './probleme.js';
import { formater } from './evenements.js';
import { entreesDe } from './historique.js';
import { remplirGabarit, lireValeursJointes } from '../pdf/pont.js';
import { octetsDeLaPoliceParDefaut } from '../pdf/pdf.js';
import { ISSUES, MENTION_DEFINITIF, MENTION_NON_DEFINITIF, codeDeVerification, codeNormalise, jsonCanonique } from '../documents.js';

export const FORMAT_DES_VALEURS = 'defar-document-valeurs/1';

const A_UN = new Set(['manyToOne', 'oneToOne']);
const sha256 = (octets) => createHash('sha256').update(octets).digest('hex');

/** Le modèle déclare-t-il au moins un document ? */
export const avecDocuments = (moteur) => Object.keys(moteur.modele.documents ?? {}).length > 0;

/** Documents d'une entité : [[référence qualifiée, définition]], dans l'ordre du modèle. */
export const documentsDeLEntite = (moteur, ref) => Object.entries(moteur.modele.documents ?? {}).filter(([, d]) => d.entity === ref);

/** Rôles (de acces.roles) qui citent le document dans leur rubrique documents. */
const rolesQuiCitent = (moteur, roles, refDoc) => roles.filter(({ role }) => moteur.modele.moduleRoles[role]?.documents?.includes(refDoc));

/**
 * Documents que la session peut obtenir à la demande sur cet enregistrement (_allowed.documents) : ceux qu'un de ses
 * rôles cite et qui voit lui-même l'enregistrement (acces.roles : rôles retenus par leur filtre et leur portée, après
 * for). L'accès d'approbateur ne compte pas. Rend les noms courts des documents.
 */
export function documentsPermis(moteur, session, ref, acces) {
  return documentsDeLEntite(moteur, ref)
    .filter(([refDoc]) => session.systeme || rolesQuiCitent(moteur, acces.roles ?? [], refDoc).length > 0)
    .map(([, d]) => d.name);
}

// ---------------------------------------------------------------- spécimens

/** Contenu (octets) d'un fichier de _files, ou null. */
function octetsDuFichier(moteur, id) {
  const f = id ? moteur.magasin.lire('_files', id) : null;
  return f ? Buffer.from(f.content, 'base64') : null;
}

/**
 * Spécimen de la personne login dans le registre du document ({ entity, attribute }) : l'image de l'enregistrement du
 * registre dont le titulaire (renderOnly.holder) est l'enregistrement utilisateur de ce login, lue au moment du rendu.
 * Rend les octets, ou null (pas de registre, pas d'enregistrement, pas d'image).
 */
function specimenDe(moteur, registre, login) {
  if (!registre || !login) return null;
  const membre = moteur.modele.entities[registre.entity]?.members[registre.attribute];
  const titulaire = membre?.renderOnly?.holder;
  const utilisateur = titulaire ? moteur.enregistrementUtilisateur(login) : null;
  if (!utilisateur) return null;
  const ligne = moteur.magasin.tous(registre.entity).find((x) => !x._deleted && x[titulaire] === utilisateur.id);
  return octetsDuFichier(moteur, ligne?.[registre.attribute]?.id ?? null);
}

// ---------------------------------------------------------------- sources

/** Entrée step du dernier tour du circuit (le plus récent ouvert) pour l'étape nommée, ou null si elle n'est pas décidée. */
export function etapeDuDernierTour(moteur, ref, id, circuit, nom) {
  const tours = moteur.magasin.tous('_approvals').filter((a) => a.entity === ref && a.record === id && a.circuit === circuit);
  const dernier = tours.at(-1);
  if (!dernier) return null;
  return entreesDe(moteur, ref, id).filter((e) => e.kind === 'step' && e.run === dernier.id && e.step === nom).at(-1) ?? null;
}

/** Dernière entrée transition de cet identifiant, ou null. */
export const derniereTransition = (moteur, ref, id, transition) => entreesDe(moteur, ref, id).filter((e) => e.kind === 'transition' && e.transition === transition).at(-1) ?? null;

/** Texte d'un champ : NFC, retours à la ligne en \n ; vide → null. */
function texte(v) {
  if (v === null || v === undefined) return null;
  const t = String(v).replace(/\r\n?/g, '\n').normalize('NFC');
  return t === '' ? null : t;
}

/**
 * Valeur au bout d'un chemin d'attribut (à travers des relations vers un enregistrement), lue comme le système.
 * À la demande (session non système), la suite d'un chemin qui traverse une relation vers une entité cloisonnée vaut
 * vide si la cible n'est pas visible à l'utilisateur (règle 9b) ; le lien lui-même reste montré comme dans la fiche.
 * Rend { valeur, membre }.
 */
function valeurAuChemin(moteur, ref, enr, chemin, session, roles) {
  const segments = chemin.split('.');
  let refCourante = ref;
  let v = moteur.vue(ref, enr);
  for (let i = 0; i < segments.length; i += 1) {
    const m = moteur.modele.entities[refCourante]?.members[segments[i]];
    if (!m || !estObjet(v)) return { valeur: null, membre: null };
    const suivant = v[segments[i]] ?? null;
    if (i === segments.length - 1) {
      // Une relation vers plusieurs au bout du chemin est refusée par le validateur ; par prudence, rien n'est lu.
      if (m.kind === 'relation' && !A_UN.has(m.relation)) return { valeur: null, membre: null };
      return { valeur: suivant, membre: m };
    }
    if (m.kind !== 'relation' || !A_UN.has(m.relation) || !estObjet(suivant)) return { valeur: null, membre: null };
    if (!session.systeme && moteur.estCloisonnee(m.target)) {
      const cible = moteur.magasin.lire(m.target, suivant.id);
      if (!cible || !moteur.cibleVisible(session, m.target, cible, roles)) return { valeur: null, membre: null };
    }
    v = suivant;
    refCourante = m.target;
  }
  return { valeur: null, membre: null };
}

/** Empreinte et octets de l'image d'un attribut image (non renderOnly), ou null. */
function imageDeLAttribut(moteur, valeur) {
  const octets = estObjet(valeur) ? octetsDuFichier(moteur, valeur.id) : null;
  return octets ? { octets, empreinte: sha256(octets) } : null;
}

/**
 * Lignes répétées (rows ; docs/conception-rapports.md, décision R7) : par composition citée, l'entité des lignes et les
 * lignes de l'enregistrement, dans l'ordre de l'écran. Un enregistrement qui a plus de lignes que de rangées (écrit
 * avant la borne) est refusé (422) : rien n'est omis en silence.
 */
function lignesDesRangees(moteur, doc, ref, enr) {
  const lignes = new Map();
  for (const { relation, count } of Object.values(doc.rows ?? {})) {
    const m = moteur.modele.entities[ref].members[relation];
    const liste = moteur.lies(ref, enr, relation, m);
    if (liste.length > count) {
      invalide([{ path: relation, code: 'document', message: `« ${doc.label} » ne peut pas être produit : « ${m.label} » compte ${liste.length} lignes, le gabarit en contient ${count} au plus` }]);
    }
    lignes.set(relation, { ref: m.target, liste });
  }
  return lignes;
}

/**
 * Valeur d'un champ : { canon, rendu, image } où canon entre dans les valeurs canoniques, rendu est ce qu'on écrit
 * dans le champ (texte, booléen, option) et image les octets posés dans un bouton.
 */
function valeurDuChamp(moteur, contexte, champ, source) {
  const { ref, enr, session, roles, definitif, code, doc } = contexte;
  const type = champ.type;
  if (source.status) return { canon: definitif ? MENTION_DEFINITIF : MENTION_NON_DEFINITIF };
  if (source.verification) return { canon: code ?? null };
  if (source.value !== undefined) {
    // Champ d'une rangée : lu depuis la ligne de ce rang ; une rangée sans ligne reste vide.
    const rangee = source.row ? contexte.lignes.get(source.row.relation) : null;
    const depart = rangee ? { ref: rangee.ref, enr: rangee.liste[source.row.index - 1] } : { ref, enr };
    const { valeur, membre } = depart.enr ? valeurAuChemin(moteur, depart.ref, depart.enr, source.value, session, roles) : { valeur: null, membre: null };
    if (type === 'checkbox') return { canon: typeof valeur === 'boolean' ? valeur : null };
    if (type === 'radio' || type === 'dropdown' || type === 'list') {
      if (valeur === null || valeur === undefined || valeur === '') return { canon: null };
      return { canon: String(source.options?.[valeur] ?? valeur) };
    }
    if (type === 'button') {
      const image = imageDeLAttribut(moteur, valeur);
      return image ? { canon: { image: image.empreinte }, image: image.octets } : { canon: null };
    }
    return { canon: texte(formater(moteur, valeur, membre, { selonLeType: true })) };
  }
  // step ou transition : une entrée de l'historique, figée au moment de l'acte.
  let entree = null;
  if (source.step) {
    const [circuit, nom] = source.step.split('.');
    entree = etapeDuDernierTour(moteur, ref, enr.id, circuit, nom);
  } else if (source.transition) {
    entree = derniereTransition(moteur, ref, enr.id, source.transition);
  }
  if (!entree) return { canon: null };
  switch (source.show) {
    case 'by': return { canon: texte(entree.by?.label) };
    case 'onBehalfOf': return { canon: texte(entree.onBehalfOf?.label) };
    case 'at': return { canon: texte(formater(moteur, entree.at)) };
    case 'outcome': return { canon: texte(ISSUES[entree.outcome] ?? entree.outcome) };
    case 'signature': {
      const login = entree.by?.login ?? null;
      const octets = specimenDe(moteur, doc.specimens, login);
      return { canon: { image: octets ? sha256(octets) : null, by: login }, image: octets };
    }
    default: return { canon: null };
  }
}

/**
 * Valeurs canoniques d'un document sur un enregistrement, et ce qu'il faut pour le rendre.
 * options : session (le système pour un document figé ou un constat), roles (rôles de la session qui permettent le
 * document : portée des chemins cloisonnés), definitif, code, producedAt.
 * Rend { valeurs, champs: [{ name, type, valeur }], images: { nom → octets } }.
 */
export function valeursCanoniques(moteur, refDoc, ref, enr, { session = moteur.SYSTEME, roles = [], definitif = false, code = null, producedAt = moteur.instant() } = {}) {
  const doc = moteur.modele.documents[refDoc];
  const inventaire = new Map(doc.template.inventory.fields.map((c) => [c.name, c]));
  const contexte = { ref, enr, session, roles, definitif, code, doc, lignes: lignesDesRangees(moteur, doc, ref, enr) };
  const fields = {};
  const champs = [];
  const images = {};
  for (const [nom, source] of Object.entries(doc.fields ?? {})) {
    const champ = inventaire.get(nom);
    if (!champ) continue; // le validateur l'a refusé ; un gabarit remplacé sans relecture n'est pas rempli
    const { canon, image } = valeurDuChamp(moteur, contexte, champ, source);
    fields[nom] = canon;
    if (champ.type === 'button') {
      if (image) images[nom] = image;
    } else if (champ.type === 'checkbox') {
      champs.push({ name: nom, type: champ.type, valeur: canon === true });
    } else {
      champs.push({ name: nom, type: champ.type, valeur: canon });
    }
  }
  for (const nom of doc.blank ?? []) fields[nom] = null;
  const valeurs = { format: FORMAT_DES_VALEURS, document: refDoc, template: doc.template.resource, record: enr.id, definitive: definitif, producedAt, fields };
  return { valeurs, champs, images };
}

/** Octets du gabarit d'un document (ressource reçue avec le modèle). */
function gabaritDe(moteur, doc) {
  const r = moteur.ressources.get(doc.template.resource);
  const octets = r?.octets ?? r;
  if (!octets) throw new Error(`gabarit du document « ${doc.label} » absent des ressources reçues avec le modèle (${doc.template.resource})`);
  return octets;
}

/**
 * Police des documents (docs/conception-documents.md, décision 10) : celle du système de design (designSystem.font,
 * ressource reçue avec le modèle), sinon DejaVu Sans, la police par défaut.
 */
export function policeDesDocuments(moteur) {
  const font = moteur.modele.app?.designSystem?.font;
  if (!font?.resource) return octetsDeLaPoliceParDefaut();
  const r = moteur.ressources.get(font.resource);
  const octets = r?.octets ?? r;
  if (!octets) throw new Error(`police du système de design absente des ressources reçues avec le modèle (${font.resource})`);
  return octets;
}

/**
 * Rend le PDF d'un document : gabarit rempli dans la police du projet (ou la police par défaut), champs en lecture seule, valeurs canoniques
 * jointes, mention « Document non définitif » sur chaque page s'il ne l'est pas. Un échec de rendu (option absente,
 * texte trop long, image illisible) est un refus 422 qui nomme le document.
 */
function rendre(moteur, refDoc, { valeurs, champs, images }, chemin) {
  const doc = moteur.modele.documents[refDoc];
  try {
    return remplirGabarit({
      gabarit: gabaritDe(moteur, doc),
      police: policeDesDocuments(moteur),
      champs,
      images,
      mention: valeurs.definitive ? null : MENTION_NON_DEFINITIF,
      valeurs: JSON.stringify(valeurs, null, 2),
      instant: valeurs.producedAt,
      graine: jsonCanonique(valeurs),
    });
  } catch (e) {
    return invalide([{ path: chemin, code: 'document', message: `« ${doc.label} » ne peut pas être produit : ${e.message}` }]);
  }
}

// ---------------------------------------------------------------- à la demande

/** Document d'une entité par son nom court (celui du module de l'entité), ou 404. */
function documentDe(moteur, ref, nom) {
  const refDoc = `${moteur.modele.entities[ref].module}:${nom}`;
  const doc = moteur.modele.documents?.[refDoc];
  if (!doc || doc.entity !== ref) introuvable(`« ${nom} » n'est pas un document de cette entité`);
  return refDoc;
}

/**
 * GET /api/data/{module}/{Entité}/{id}/_documents/{nom} : 404 si l'enregistrement n'est pas visible (403 sans aucun
 * droit sur l'entité, comme la fiche) ; 403 s'il l'est sans qu'un rôle qui cite le document le voie lui-même ; sinon
 * le PDF à la demande (« Document non définitif »), ou ses valeurs canoniques avec format=values.
 */
export function aLaDemande(moteur, session, ref, id, nom, { format } = {}) {
  const refDoc = documentDe(moteur, ref, nom);
  const { enr, acces } = moteur.visible(session, ref, id);
  const roles = session.systeme ? [] : rolesQuiCitent(moteur, acces.roles ?? [], refDoc);
  if (!session.systeme && !roles.length) interdit(`vous ne pouvez pas obtenir le document « ${moteur.modele.documents[refDoc].label} » de cet enregistrement`);
  const calcul = valeursCanoniques(moteur, refDoc, ref, enr, { session, roles, definitif: false });
  if (format === 'values') return { valeurs: calcul.valeurs };
  const pdf = rendre(moteur, refDoc, calcul, nom);
  return { valeurs: calcul.valeurs, pdf, nom: `${nom}.pdf` };
}

// ---------------------------------------------------------------- figé

/**
 * Action produce d'une transition ({ document, attachTo }), dans sa transaction, après les actions qui la précèdent :
 * le document est calculé comme le système, rendu, déposé dans _files avec sa marque produced, et sa valeur de fichier
 * est rendue (l'appelant l'écrit dans attachTo). Un échec de rendu fait échouer la transition (422).
 */
export function produire(moteur, ref, enr, { document: refDoc, attachTo }) {
  const doc = moteur.modele.documents[refDoc];
  const id = moteur.magasin.nouvelIdentifiant();
  const producedAt = moteur.instant();
  const sansCode = valeursCanoniques(moteur, refDoc, ref, enr, { definitif: true, producedAt });
  const code = codeDeVerification(id, sha256(jsonCanonique(sansCode.valeurs)));
  const calcul = valeursCanoniques(moteur, refDoc, ref, enr, { definitif: true, code, producedAt });
  const pdf = rendre(moteur, refDoc, calcul, attachTo);
  const fichier = {
    id,
    name: `${doc.name}.pdf`,
    contentType: 'application/pdf',
    size: pdf.length,
    content: Buffer.from(pdf).toString('base64'),
    by: null,
    at: producedAt,
    produced: { document: refDoc, record: enr.id, sha256: sha256(pdf), code },
  };
  moteur.magasin.inserer('_files', fichier);
  return { id, name: fichier.name, size: fichier.size, contentType: fichier.contentType };
}

/**
 * GET /api/documents/verification/{code}, ouvert à tout utilisateur connecté : 404 si le code est inconnu ; sinon
 * { document, label, producedAt, sha256 } (label : celui du document), plus record { id, label } si l'utilisateur lit
 * l'enregistrement (label : son _display).
 */
export function verifier(moteur, session, saisi) {
  const code = codeNormalise(saisi);
  const fichier = code ? moteur.magasin.tous('_files').find((f) => f.produced?.code === code) : null;
  if (!fichier) introuvable('code de vérification inconnu');
  const { document: refDoc, record, sha256: empreinte } = fichier.produced;
  const doc = moteur.modele.documents?.[refDoc];
  const sortie = { document: refDoc, label: doc?.label ?? refDoc, producedAt: fichier.at, sha256: empreinte };
  const ref = doc?.entity;
  const enr = ref ? moteur.magasin.lire(ref, record) : null;
  if (enr && !enr._deleted && moteur.acces(session, ref, enr).visible) sortie.record = { id: enr.id, label: moteur.affichage(ref, enr) };
  return sortie;
}

// ---------------------------------------------------------------- observation (essai, scénarios, vecteurs)

/**
 * Valeurs canoniques observées sans contrôle de droits (POST /api/essai/observer, constat document) : produced vrai
 * lit le valeurs.json joint au fichier de l'attribut attachTo de la dernière action produce de ce document ; sinon le
 * document à la demande, calculé comme le système. Rend les valeurs, ou null (pas de document figé).
 */
export function observer(moteur, ref, id, nom, { produced = false } = {}) {
  const refDoc = nom.includes(':') ? nom : `${moteur.modele.entities[ref].module}:${nom}`;
  const doc = moteur.modele.documents?.[refDoc];
  if (!doc || doc.entity !== ref) return { erreur: `« ${nom} » n'est pas un document de cette entité` };
  const enr = moteur.magasin.lire(ref, id);
  if (!enr) return { erreur: 'enregistrement inconnu' };
  if (!produced) return { valeurs: valeursCanoniques(moteur, refDoc, ref, enr).valeurs };
  for (const attribut of attributsDeProduction(moteur, ref, refDoc)) {
    const fichier = enr[attribut]?.id ? moteur.magasin.lire('_files', enr[attribut].id) : null;
    if (fichier?.produced?.document !== refDoc) continue;
    const texteJoint = lireValeursJointes(Buffer.from(fichier.content, 'base64'));
    return { valeurs: texteJoint ? JSON.parse(texteJoint) : null };
  }
  return { valeurs: null };
}

/** Attributs attachTo des actions produce de ce document dans les workflows de l'entité. */
export function attributsDeProduction(moteur, ref, refDoc) {
  const noms = new Set();
  for (const w of moteur.workflowsDe.get(ref) ?? []) {
    for (const t of w.transitions) {
      for (const action of t.onComplete ?? []) if (action.produce?.document === refDoc) noms.add(action.produce.attachTo);
    }
  }
  return [...noms];
}

/** Fichier produit par un document : sa marque, ou null. */
export const marqueDuFichier = (moteur, id) => moteur.magasin.lire('_files', id)?.produced ?? null;

