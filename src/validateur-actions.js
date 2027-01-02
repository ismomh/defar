// Actions métier en phrases (actions.json ; docs/conception-actions-metier.md ; docs/validateur.md, « Actions ») : ce
// qu'une action lit, cherche et écrit, et ce qui la lance. Une action écrit au nom de l'application, sans regarder les
// droits de la personne (A7) : tout ce qu'elle ne pourrait pas faire se voit donc ici, pas au premier essai.
//
// Codes propres :
// - action-en-double, action-inconnue, action-jamais-lancee (avertissement) ;
// - etape-d-action-invalide : une étape qui ne pourra jamais se faire (nom en double, étape sans suite, fiche de départ
//   en cours d'enregistrement, transition soumise à l'accord de quelqu'un…) ;
// - ecriture-impossible : champ que personne n'écrit, ou champ obligatoire oublié ;
// - personne-dans-une-action : currentUser ou hasRole, alors que l'action agit au nom de l'application ;
// - lancement-d-action-invalide : lancement sans fiche, sur un autre objet, ou en tout ou rien là où ce n'est pas permis ;
// - boucle-d-actions : des actions qui se relancent l'une l'autre.
import { lireEtape } from './actions.js';
import { pointeur } from './anomalies.js';
import { lireMesure } from './operateurs.js';
import { champsEtat, verifierLigne } from './validateur-execution.js';
import { jugerLeFiltre } from './validateur-filtres.js';

const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const estOperation = (e) => estObjet(e) && Object.keys(e).length === 1;
const enListe = (x) => (Array.isArray(x) ? x : [x]);
const VERS_UN = new Set(['manyToOne', 'oneToOne']);
const QUALIFIER = (m, ref) => (ref.includes(':') ? ref : `${m.nom}:${ref}`);
const LECTURES = new Set(['self', 'found']);

/** Familles de types dont les valeurs s'écrivent l'une dans l'autre. */
const FAMILLES = { integer: 'un nombre', decimal: 'un nombre', amount: 'un nombre', date: 'une date', datetime: 'une date et une heure', time: 'une heure', boolean: 'oui ou non' };
const familleDe = (type) => FAMILLES[type] ?? 'un texte';

/** Toutes les actions d'un module : nom → { def, feature, fichier, base } ; null si un fichier d'actions est invalide. */
export function actionsDuModule(v, m) {
  const etat = v.etat(m);
  if (etat.actions === undefined) {
    etat.actions = new Map();
    for (const [feature, f] of m.features) {
      if (f.actions && !f.actions.document) { etat.actions = null; break; }
      for (const [nom, def] of Object.entries(f.actions?.document?.actions ?? {})) {
        if (!etat.actions.has(nom)) etat.actions.set(nom, { nom, def, feature, fichier: f.actions.fichier, base: ['actions', nom] });
      }
    }
  }
  return etat.actions;
}

/** Note un lancement, vérifié une fois toutes les actions connues : { run, fichier, chemin, entite, transition?, blocking? }. */
export function noterLancement(v, m, lancement) {
  (v.etat(m).lancements ??= []).push(lancement);
  return true;
}

/** Réaction « run » et abonnement « blocking ». def : l'événement écouté, undefined s'il n'est pas disponible. */
export function verifierReactionAction(v, m, abonnement, def, fichier, base) {
  const { reaction, blocking } = abonnement;
  if (blocking && reaction.run === undefined) {
    v.erreur('lancement-d-action-invalide', fichier, pointeur(...base, 'blocking'), 'seule une action (run) peut se faire en même temps que ce qui émet l\'événement : les autres réactions sont livrées après coup');
  }
  if (reaction.run === undefined) return;
  const chemin = pointeur(...base, 'reaction', 'run');
  const [prefixe, nom] = abonnement.event.includes(':') ? abonnement.event.split(':') : [m.nom, abonnement.event];
  const suppression = def?.lifecycle?.on === 'deleted';
  if (def && !def.entity) {
    v.erreur('lancement-d-action-invalide', fichier, chemin, `l'événement « ${abonnement.event} » n'a pas d'objet : une action part de la fiche de l'événement, qui n'existe pas`);
  } else if (suppression && v.examinable(prefixe)?.domain.entities[def.entity]?.behaviors?.softDelete === false) {
    v.erreur('lancement-d-action-invalide', fichier, chemin, `« ${abonnement.event} » annonce une suppression sans trace (softDelete: false) : la fiche dont partirait l'action n'existe plus`);
  }
  noterLancement(v, m, { run: reaction.run, fichier, chemin, entite: def?.entity ? `${prefixe}:${def.entity}` : null, blocking: Boolean(blocking), suppression, evenement: `${prefixe}:${nom}` });
  if (blocking && def) (v.etat(m).bloquants ??= []).push({ prefixe, nom, def, fichier, chemin: pointeur(...base, 'blocking'), ref: abonnement.event });
}

/** Actions d'un module : étapes, lectures, écritures. Appelée avant le relevé des règles jamais employées. */
export function verifierActions(v, m) {
  const vues = new Map();
  for (const [feature, f] of m.features) {
    for (const [nom, def] of Object.entries(f.actions?.document?.actions ?? {})) {
      const { fichier } = f.actions;
      if (vues.has(nom)) v.erreur('action-en-double', fichier, pointeur('actions', nom), `l'action « ${nom} » est déjà déclarée dans la fonctionnalité « ${vues.get(nom)} »`);
      else vues.set(nom, feature);
      new Action(v, m, def, fichier, ['actions', nom]).verifier();
    }
  }
}

/** Fiche connue : { m, entite, ref, q } ; entite null si le module n'est pas disponible. */
function ficheDe(v, m, ref, resolue) {
  const q = QUALIFIER(m, ref);
  const [prefixe] = q.split(':');
  return { m: prefixe === m.nom ? m : v.examinable(prefixe), entite: resolue.entite, ref, q };
}

class Action {
  constructor(v, m, def, fichier, base) {
    Object.assign(this, { v, m, def, fichier, base, depart: null, trouvees: new Map() });
  }

  erreur(code, chemin, message) { this.v.erreur(code, this.fichier, pointeur(...this.base, ...chemin), message); }

  /** Objet nommé par une étape ; ecrire : il doit être exporté en écriture s'il vient d'un autre module. */
  objet(ref, chemin, { ecrire = false } = {}) {
    const { v, m } = this;
    const resolue = v.resoudreEntite(m, ref, this.fichier, pointeur(...this.base, ...chemin));
    if (!resolue) return null;
    const fiche = ficheDe(v, m, ref, resolue);
    if (ecrire) this.exigerEcriture(fiche, chemin);
    return fiche;
  }

  /** Écrire chez un autre module demande son accord : l'objet exporté en « write ». */
  exigerEcriture(fiche, chemin) {
    if (!fiche.m || fiche.m === this.m) return;
    const nom = fiche.q.split(':')[1];
    if (fiche.m.module.exports?.entities?.[nom] === 'write') return;
    this.erreur('ecriture-impossible', chemin, `« ${fiche.q} » appartient au module « ${fiche.m.nom} », qui ne l'exporte qu'en lecture : une action ne l'écrit que s'il est exporté en « write »`);
  }

  verifier() {
    const { def } = this;
    this.depart = this.objet(def.entity, ['entity']);
    const dernier = def.steps.length - 1;
    def.steps.forEach((etape, i) => {
      const { sorte, corps } = lireEtape(etape);
      this[sorte](corps, ['steps', i, sorte], i === dernier);
    });
    if (def.steps.every((e) => ['check', 'find'].includes(lireEtape(e).sorte)) && !JSON.stringify(def.steps).includes('"refuse"')) {
      this.erreur('etape-d-action-invalide', ['steps'], 'cette action ne change rien et ne refuse rien : elle est sans effet');
    }
  }

  // ---------------------------------------------------------------- lectures

  /** Problème d'une lecture de la fiche de départ ou d'une fiche trouvée, ou null. */
  lire(genre, nom) {
    if (genre === 'variable-de-depart') return this.probleme(this.depart, nom, `{ "self": "${nom}" }`);
    const [fiche, ...suite] = nom.split('.');
    if (!this.trouvees.has(fiche)) {
      const connues = [...this.trouvees.keys()];
      return `« ${fiche} » n'est le nom d'aucune fiche trouvée par une étape précédente${connues.length ? ` (fiches : ${connues.join(', ')})` : ''}`;
    }
    return suite.length ? this.probleme(this.trouvees.get(fiche), suite.join('.'), `{ "found": "${nom}" }`) : null;
  }

  probleme(fiche, chemin, ecrit) {
    if (!fiche?.entite || chemin === 'id') return null;
    const p = this.v.problemeDeChemin(fiche.m ?? this.m, fiche.entite, fiche.ref, chemin.replace(/\.id$/, ''));
    return p ? `${p} (${ecrit})` : null;
  }

  /** Expression d'une étape ; lue : la fiche que lit var, null s'il ne lit rien. */
  expression(expr, chemin, lue, sansVariable = null) {
    const { v, m, fichier, base } = this;
    const fiche = lue ?? this.depart;
    v.verifierExpression(fiche?.entite ?? null, fiche?.ref ?? null, expr, fichier, [...base, ...chemin], {
      variablesInconnues: Boolean(lue) && !fiche?.entite,
      action: { module: fiche?.m ?? m, sansVariable, lire: (genre, nom) => this.lire(genre, nom) },
    });
    this.refuserLaPersonne(expr, chemin);
  }

  /** L'action agit au nom de l'application : qui est connecté, et ses rôles, n'y ont pas de sens (A7). */
  refuserLaPersonne(expr, chemin) {
    const visiter = (e, module, ici, vues) => {
      if (Array.isArray(e)) { e.forEach((x, i) => visiter(x, module, ici && [...ici, i], vues)); return; }
      if (!estObjet(e)) return;
      for (const [op, args] of Object.entries(e)) {
        const ref = op === 'rule' ? enListe(args)[0] : null;
        if (op === 'hasRole' || op === 'currentUser') this.personne.push({ op, chemin: ici });
        if (typeof ref === 'string') {
          const [prefixe, nom] = ref.includes(':') ? ref.split(':') : [module.nom, ref];
          const autre = prefixe === module.nom ? module : this.v.examinable(prefixe);
          const regle = autre ? this.v.regles(autre)?.get(nom)?.def : null;
          if (!regle && ref === 'currentUser') this.personne.push({ op: ref, chemin: ici });
          const cle = `${prefixe}:${nom}`;
          if (regle && !vues.has(cle)) {
            const avant = this.personne.length;
            visiter(regle.rule ? { rule: [regle.rule, regle.params ?? {}] } : regle.expr, autre, null, new Set([...vues, cle]));
            for (const p of this.personne.slice(avant)) Object.assign(p, { chemin: ici, regle: p.regle ?? ref });
          }
        }
        visiter(args, module, ici && [...ici, op], vues);
      }
    };
    this.personne = [];
    visiter(expr, this.m, chemin, new Set());
    const dits = new Set();
    for (const p of this.personne) {
      const cle = JSON.stringify(p.chemin);
      if (dits.has(cle)) continue;
      dits.add(cle);
      this.erreur('personne-dans-une-action', p.chemin, `${p.regle ? `la règle « ${p.regle} » regarde qui est connecté (« ${p.op} »)` : `« ${p.op} » regarde qui est connecté`} : une action agit au nom de l'application. Lire plutôt la personne sur une fiche`);
    }
  }

  /** Condition d'une recherche : traduisible en requête, les fiches connues étant des valeurs. */
  condition(expr, chemin, fiche) {
    this.expression(expr, chemin, fiche ?? { m: null, entite: null, ref: null });
    if (!fiche) return;
    jugerLeFiltre(this.v, this.m, { entite: fiche.ref, expr: sansFiches(expr), enBase: true, fichier: this.fichier, base: [...this.base, ...chemin] });
    if (!lit(expr, 'var')) {
      this.erreur('etape-d-action-invalide', chemin, `cette condition ne lit aucun champ de « ${fiche.ref} » : elle retiendrait toutes les fiches, ou aucune`);
    }
  }

  // ---------------------------------------------------------------- étapes

  check(corps, chemin) {
    if (corps.exists !== undefined) this.condition(corps.where, [...chemin, 'where'], this.objet(corps.exists, [...chemin, 'exists']));
    else {
      this.expression(corps.if, [...chemin, 'if'], null, 'écrire { "self": … } pour la fiche de départ, { "found": … } pour une fiche trouvée');
      if (!estObjet(corps.if)) this.v.erreur('condition-constante', this.fichier, pointeur(...this.base, ...chemin, 'if'), `cette condition vaut toujours ${JSON.stringify(corps.if)} : elle ne dépend d'aucune donnée`);
    }
  }

  find(corps, chemin) {
    const fiche = this.objet(corps.entity, [...chemin, 'entity']);
    this.condition(corps.where, [...chemin, 'where'], fiche);
    if (corps.upward && fiche) this.versLeHaut(corps.upward, [...chemin, 'upward'], fiche);
    if (this.trouvees.has(corps.as)) this.erreur('etape-d-action-invalide', [...chemin, 'as'], `une étape précédente a déjà trouvé « ${corps.as} » : donner un autre nom à cette fiche`);
    this.trouvees.set(corps.as, fiche ?? { m: null, entite: null, ref: corps.entity, q: QUALIFIER(this.m, corps.entity) });
  }

  /** « Sinon dans la structure au-dessus » : une relation vers une structure de l'organigramme, des deux côtés (A6). */
  versLeHaut({ field, from }, chemin, fiche) {
    const { v } = this;
    const porteur = [...v.modules.values()].find((m) => m.origine === 'catalogue' && v.examinable(m.nom)?.module.organization);
    if (!porteur) {
      this.erreur('etape-d-action-invalide', chemin, 'aucun module du catalogue ne déclare d\'organigramme (organization) : il n\'y a pas de structure au-dessus');
      return;
    }
    const structure = `${porteur.nom}:${porteur.module.organization.entity}`;
    const verifier = (depuis, nom, cle) => {
      if (!depuis?.entite) return;
      const probleme = v.problemeDeChemin(depuis.m, depuis.entite, depuis.ref, nom);
      if (probleme) { this.erreur('reference-inconnue', [...chemin, cle], probleme); return; }
      const bout = this.auBout(depuis, nom);
      if (bout?.entity !== structure || bout.plusieurs) this.erreur('etape-d-action-invalide', [...chemin, cle], `« ${nom} » ne mène pas à une structure (« ${structure} »)`);
    };
    verifier(fiche, field, 'field');
    verifier(this.depart, from, 'from');
  }

  create(corps, chemin) {
    const fiche = this.objet(corps.entity, [...chemin, 'entity'], { ecrire: true });
    if (!fiche?.entite) { this.valeursSeules(corps.set, chemin); return; }
    this.ecrire(corps.set, [...chemin, 'set'], fiche, null);
    const etat = champsEtat(this.v, fiche.m).get(fiche.q.split(':')[1]);
    const oublies = [...Object.entries(fiche.entite.attributes ?? {}), ...Object.entries(fiche.entite.relations ?? {})]
      .filter(([nom, x]) => x.required && nom !== etat && x.default === undefined && x.computed === undefined && x.sequence === undefined && !Object.hasOwn(corps.set, nom));
    if (oublies.length) {
      const noms = oublies.map(([nom, x]) => `« ${x.label ?? nom} »`).join(', ');
      this.erreur('ecriture-impossible', [...chemin, 'set'], `${oublies.length > 1 ? `${noms} sont obligatoires` : `${noms} est obligatoire`} sur « ${corps.entity} » et l'action ne ${oublies.length > 1 ? 'les' : 'le'} donne pas : la création serait refusée`);
    }
  }

  /** Fiches visées par update, advance ou delete : une fiche connue, ou toutes celles d'un objet. */
  cible(corps, chemin) {
    if (corps.on === undefined) {
      const fiche = this.objet(corps.entity, [...chemin, 'entity'], { ecrire: true });
      this.condition(corps.where, [...chemin, 'where'], fiche);
      return fiche;
    }
    const fiche = corps.on === 'self' ? this.depart : this.trouvees.get(corps.on);
    if (corps.on !== 'self' && !this.trouvees.has(corps.on)) this.erreur('reference-inconnue', [...chemin, 'on'], this.lire('variable-trouvee', corps.on));
    if (fiche) this.exigerEcriture(fiche, [...chemin, 'on']);
    return fiche ?? null;
  }

  update(corps, chemin) {
    const fiche = this.cible(corps, chemin);
    if (fiche?.entite) this.ecrire(corps.set, [...chemin, 'set'], fiche, fiche);
    else this.valeursSeules(corps.set, chemin);
  }

  /** La transition elle-même se vérifie quand tous les modules sont lus (verifierActionsApresModules). */
  advance(corps, chemin) {
    const fiche = this.cible(corps, chemin);
    if (corps.set && fiche?.entite) this.ecrire(corps.set, [...chemin, 'set'], fiche, fiche);
    else if (corps.set) this.valeursSeules(corps.set, chemin);
    if (fiche?.entite) (this.v.etat(this.m).avances ??= []).push({ fiche, transition: corps.transition, set: corps.set, fichier: this.fichier, chemin: [...this.base, ...chemin] });
  }

  delete(corps, chemin) { this.cible(corps, chemin); }

  // ---------------------------------------------------------------- écritures

  /** Valeurs d'un objet qu'on ne connaît pas : leurs seules lectures. */
  valeursSeules(set, chemin) {
    for (const [nom, expr] of Object.entries(set)) this.expression(expr, [...chemin, 'set', nom], { m: null, entite: null, ref: null });
  }

  /** Champs écrits sur une fiche ; lue : la fiche que lit var (celle qu'on modifie), null à la création. */
  ecrire(set, chemin, fiche, lue) {
    for (const [nom, expr] of Object.entries(set)) {
      const ici = [...chemin, nom];
      this.expression(expr, ici, lue, lue ? null : 'la fiche n\'existe pas encore. Écrire { "self": … } pour la fiche de départ, { "found": … } pour une fiche trouvée');
      const probleme = this.problemeDEcriture(fiche, nom);
      if (probleme) { this.erreur(probleme.code, ici, probleme.message); continue; }
      const refus = this.problemeDeValeur(fiche, nom, expr, lue);
      if (refus) { this.erreur('valeur-invalide', ici, refus); continue; }
      // Valeur écrite en clair : mêmes règles que dans un jeu de données (code d'une liste, nombre, date…).
      if (!estObjet(expr) && fiche.entite.attributes?.[nom] && fiche.entite.attributes[nom].type !== 'reference') {
        verifierLigne(this.v, fiche.m, fiche.ref, fiche.entite, { [nom]: expr }, this.fichier, [...this.base, ...chemin]);
      }
    }
  }

  /** Ce qui empêche une action d'écrire un champ : { code, message } ou null. */
  problemeDEcriture(fiche, nom) {
    const { entite, ref } = fiche;
    const non = (raison) => ({ code: 'ecriture-impossible', message: `« ${ref}.${nom} » ${raison}` });
    const attribut = entite.attributes?.[nom];
    const relation = entite.relations?.[nom];
    if (!attribut && !relation) return { code: 'reference-inconnue', message: `« ${nom} » n'est ni un attribut ni une relation de « ${ref} »` };
    if (champsEtat(this.v, fiche.m).get(fiche.q.split(':')[1]) === nom) return non('porte l\'état de la fiche : il ne change que par son cycle de vie (étape « faire avancer »)');
    if (attribut?.computed !== undefined) return non('est calculé : personne ne l\'écrit');
    if (attribut?.sequence !== undefined) return non('est un numéro attribué par l\'application : une action ne l\'écrit pas');
    if (attribut?.type === 'file' || attribut?.type === 'image') return non('est un fichier déposé par une personne : une action ne le recopie pas');
    if (relation?.composition) return non('désigne les lignes de la fiche : elles se créent une à une, par une étape « créer » sur leur objet');
    if (relation && !['manyToOne', 'oneToOne', 'manyToMany'].includes(relation.kind)) return non(`se remplit depuis l'autre fiche (« ${relation.target} »)`);
    return null;
  }

  /** Au bout d'un chemin : { entity, plusieurs } pour une fiche liée, { type, enum, m } pour un champ, null si on ne sait pas. */
  auBout(fiche, chemin) {
    let courant = fiche;
    const segments = chemin.split('.');
    for (const [i, segment] of segments.entries()) {
      if (!courant?.entite || !courant.m) return null;
      const fin = i === segments.length - 1;
      if (segment === 'id' && fin) return { entity: courant.q, identifiant: true };
      const attribut = courant.entite.attributes?.[segment];
      const relation = courant.entite.relations?.[segment];
      const cible = relation?.target ?? (attribut?.type === 'reference' ? attribut.reference : null);
      if (!cible) return fin && attribut ? { type: attribut.type, enum: attribut.enum, m: courant.m } : null;
      const q = QUALIFIER(courant.m, cible);
      if (fin) return { entity: q, plusieurs: Boolean(relation) && !VERS_UN.has(relation.kind) };
      const [prefixe, nom] = q.split(':');
      const module = prefixe === courant.m.nom ? courant.m : this.v.examinable(prefixe);
      courant = { m: module, entite: module?.domain?.entities?.[nom] ?? null, q, ref: q };
    }
    return null;
  }

  /** Ce que rend une valeur quand elle se lit telle quelle sur une fiche, ou null (valeur composée). */
  valeurLue(expr, lue) {
    if (!estOperation(expr)) return null;
    const [op] = Object.keys(expr);
    const nom = enListe(expr[op])[0];
    if (typeof nom !== 'string') return null;
    if (op === 'self') return this.depart ? this.auBout(this.depart, nom) : null;
    if (op === 'var') return lue ? this.auBout(lue, nom) : null;
    if (op !== 'found') return null;
    const [fiche, ...suite] = nom.split('.');
    const trouvee = this.trouvees.get(fiche);
    if (!trouvee) return null;
    return suite.length ? this.auBout(trouvee, suite.join('.')) : { entity: trouvee.q };
  }

  problemeDeValeur(fiche, nom, expr, lue) {
    const ici = this.auBout(fiche, nom);
    const valeur = this.valeurLue(expr, lue);
    if (!ici) return null;
    if (ici.entity) {
      if (!estObjet(expr) && expr !== null) return `« ${nom} » désigne une fiche (« ${ici.entity} ») : donner une fiche de départ, trouvée ou liée, pas une valeur écrite`;
      if (valeur && !valeur.entity) return `« ${nom} » désigne une fiche (« ${ici.entity} ») : ${JSON.stringify(expr)} n'en est pas une`;
      if (valeur && valeur.entity !== ici.entity) return `« ${nom} » désigne une fiche « ${ici.entity} », et ${JSON.stringify(expr)} une fiche « ${valeur.entity} »`;
      if (valeur?.plusieurs && !ici.plusieurs) return `« ${nom} » désigne une seule fiche, et ${JSON.stringify(expr)} en désigne plusieurs`;
      return null;
    }
    if (!valeur || valeur.identifiant) return null;
    if (valeur.entity) return `« ${nom} » attend ${familleDe(ici.type)}, et ${JSON.stringify(expr)} désigne une fiche « ${valeur.entity} »`;
    if (familleDe(ici.type) !== familleDe(valeur.type)) return `« ${nom} » attend ${familleDe(ici.type)}, et ${JSON.stringify(expr)} donne ${familleDe(valeur.type)}`;
    if (ici.type === 'enum' && valeur.type === 'enum') {
      const [attendus, donnes] = [ici, valeur].map((x) => codesDe(x));
      const hors = attendus && donnes ? donnes.filter((c) => !attendus.includes(c)) : [];
      if (hors.length) return `« ${nom} » n'admet pas ${hors.map((c) => `« ${c} »`).join(', ')}, que ${JSON.stringify(expr)} peut donner`;
    }
    return null;
  }
}

/** Codes d'une énumération, ou null. */
function codesDe({ m, enum: nom }) {
  const def = nom ? m.domain?.enums?.[nom] : null;
  return def ? (Array.isArray(def) ? def : def.values.map((x) => x.code)) : null;
}

/** L'expression emploie-t-elle cet opérateur ? */
function lit(expr, op) {
  if (Array.isArray(expr)) return expr.some((e) => lit(e, op));
  return estObjet(expr) && Object.entries(expr).some(([k, v]) => k === op || (k === 'rule' && op === 'var') || lit(v, op));
}

/** Condition où les fiches connues sont remplacées par une valeur de même forme : elles sont lues avant la requête. */
function sansFiches(expr, liste = false) {
  if (Array.isArray(expr)) return expr.map((e) => sansFiches(e));
  if (!estObjet(expr)) return expr;
  if (estOperation(expr)) {
    const [op] = Object.keys(expr);
    if (LECTURES.has(op)) return liste ? [] : 'x';
    if (op === 'in' && Array.isArray(expr.in) && expr.in.length === 2) return { in: [sansFiches(expr.in[0]), sansFiches(expr.in[1], true)] };
    if (op === 'measure' && lireMesure(expr.measure)) return expr;
  }
  return Object.fromEntries(Object.entries(expr).map(([k, x]) => [k, sansFiches(x)]));
}

// ------------------------------------------------------------------ une fois tous les modules lus

/** Transitions franchies, lancements, événements en tout ou rien et boucles : ce qui demande tous les modules. */
export function verifierActionsApresModules(v) {
  const tous = [...v.modules.values()].filter((m) => v.examinable(m.nom));
  for (const m of tous) {
    for (const a of v.etat(m).avances ?? []) verifierAvance(v, a);
    verifierConsentements(v, m);
    for (const b of v.etat(m).bloquants ?? []) verifierBloquant(v, m, b);
    verifierLancements(v, m);
  }
  verifierBoucles(v, tous);
  verifierEmissionsSansFiche(v, tous);
}

const transitionsDe = (v, m, entite, id) => (v.etat(m).workflows ?? []).filter((w) => w.document.entity === entite).flatMap((w) => (w.document.transitions ?? []).filter((t) => t.id === id));

function verifierAvance(v, { fiche, transition, set, fichier, chemin }) {
  const nom = fiche.q.split(':')[1];
  if (!champsEtat(v, fiche.m).has(nom) && v.etat(fiche.m).transitionsCompletes) {
    v.erreur('transition-inconnue', fichier, pointeur(...chemin, 'transition'), `« ${fiche.ref} » n'a pas de cycle de vie : elle ne peut pas avancer`);
    return;
  }
  if (v.etat(fiche.m).transitionsCompletes && !v.etat(fiche.m).transitions.get(nom)?.has(transition)) {
    v.verifierTransition(fiche.m, nom, transition, fichier, pointeur(...chemin, 'transition'));
    return;
  }
  const [t] = transitionsDe(v, fiche.m, nom, transition);
  if (!t) return;
  if (t.approval) {
    v.erreur('etape-d-action-invalide', fichier, pointeur(...chemin, 'transition'), `« ${t.label ?? t.id} » attend l'accord de quelqu'un : une action ne la franchit pas à sa place`);
  }
  for (const champ of Object.keys(set ?? {})) {
    if (!(t.requires ?? []).includes(champ)) v.erreur('etape-d-action-invalide', fichier, pointeur(...chemin, 'set', champ), `« ${t.label ?? t.id} » ne demande pas « ${champ} » : l'écrire par une étape « modifier » avant de faire avancer la fiche`);
  }
  const absents = (t.requires ?? []).filter((champ) => !Object.hasOwn(set ?? {}, champ));
  if (absents.length) {
    v.avertissement('etape-d-action-invalide', fichier, pointeur(...chemin), `« ${t.label ?? t.id} » demande ${absents.map((c) => `« ${c} »`).join(', ')}, que l'action ne donne pas : si ce champ est vide sur la fiche, tout sera refusé`);
  }
}

/** exports.blockingEvents : des événements du module, qu'il exporte aussi. */
function verifierConsentements(v, m) {
  (m.module.exports?.blockingEvents ?? []).forEach((nom, i) => {
    if ((m.module.exports.events ?? []).includes(nom)) return;
    v.erreur('reference-inconnue', m.fichiers.module, pointeur('exports', 'blockingEvents', i), `« ${nom} » n'est pas un événement exporté (exports.events) : un autre module ne peut pas l'écouter`);
  });
}

/** Un abonnement en tout ou rien écoute un acte : une transition ou un enregistrement ; et son module l'admet (A5). */
function verifierBloquant(v, m, { prefixe, nom, def, fichier, chemin, ref }) {
  const source = v.examinable(prefixe);
  if (!source) return;
  if (prefixe !== m.nom && !(source.module.exports?.blockingEvents ?? []).includes(nom)) {
    v.erreur('lancement-d-action-invalide', fichier, chemin, `le module « ${prefixe} » n'admet pas qu'un autre module refuse « ${nom} » : il doit le nommer dans exports.blockingEvents, ou l'action se fait après coup`);
  }
  if (def.lifecycle || !v.etat(source).transitionsCompletes) return;
  const parTransition = (v.etat(source).workflows ?? []).some((w) => (w.document.transitions ?? []).some((t) => (t.onComplete ?? []).some((a) => a.emit === nom)));
  if (!parTransition) v.erreur('lancement-d-action-invalide', fichier, chemin, `« ${ref} » n'est émis ni par une transition, ni par l'enregistrement d'une fiche : il n'y a rien à refuser`);
}

/** Lancements d'un module : action connue, partant du bon objet, et possible à ce moment ; actions jamais lancées. */
function verifierLancements(v, m) {
  const actions = actionsDuModule(v, m);
  if (!actions) return;
  const lancees = new Set();
  for (const l of v.etat(m).lancements ?? []) {
    lancees.add(l.run);
    const action = actions.get(l.run);
    if (!action) {
      v.erreur('action-inconnue', l.fichier, l.chemin, `aucune fonctionnalité du module ne déclare d'action « ${l.run} »${actions.size ? ` (actions : ${[...actions.keys()].join(', ')})` : ''}`);
      continue;
    }
    l.action = action;
    const depart = QUALIFIER(m, action.def.entity);
    if (l.entite && l.entite !== depart) {
      v.erreur('lancement-d-action-invalide', l.fichier, l.chemin, `l'action « ${action.def.label} » part d'une fiche « ${depart} », et non d'une fiche « ${l.entite} »`);
      continue;
    }
    if (l.suppression && action.def.steps.map(lireEtape).some(({ sorte, corps }) => ['update', 'advance', 'delete'].includes(sorte) && corps.on === 'self')) {
      v.erreur('lancement-d-action-invalide', l.fichier, l.chemin, `l'action « ${action.def.label} » change la fiche de départ, qui vient d'être supprimée`);
      continue;
    }
    // Pendant qu'on enregistre la fiche de départ, elle ne peut ni avancer de nouveau, ni disparaître.
    if (!l.transition && !l.blocking) continue;
    const interdite = action.def.steps.map(lireEtape).find(({ sorte, corps }) => ['advance', 'delete'].includes(sorte) && corps.on === 'self');
    if (interdite) {
      v.erreur('lancement-d-action-invalide', l.fichier, l.chemin, `l'action « ${action.def.label} » ${interdite.sorte === 'delete' ? 'supprime' : 'fait avancer'} la fiche de départ, qui est en train d'être enregistrée : ${l.transition ? 'la lancer par un abonnement, après coup' : 'retirer « en même temps » (blocking)'}`);
    }
  }
  if (!v.etat(m).transitionsCompletes) return;
  for (const [nom, { fichier, base }] of actions) {
    if (!lancees.has(nom)) v.avertissement('action-jamais-lancee', fichier, pointeur(...base), `l'action « ${nom} » n'est lancée ni par une transition, ni par un abonnement : elle est sans effet`);
  }
}

/** Étapes « emit » des scénarios : l'événement qui lance une action doit dire à propos de quelle fiche il arrive. */
function verifierEmissionsSansFiche(v, modules) {
  const lances = new Map(modules.flatMap((m) => (v.etat(m).lancements ?? []).filter((l) => l.action && l.evenement).map((l) => [l.evenement, l.action])));
  for (const { evenement, fichier, chemin } of v.emissionsSansFiche ?? []) {
    const action = lances.get(evenement);
    if (action) v.erreur('lancement-d-action-invalide', fichier, chemin, `« ${evenement} » lance l'action « ${action.def.label} », qui part d'une fiche : dire laquelle (on)`);
  }
}

/** Boucles : ce qu'une action écrit relance une action, et ainsi de suite jusqu'à la première (A8). */
function verifierBoucles(v, modules) {
  const lancees = new Map(); // événement ou « entité:transition » → clés des actions lancées
  const infos = new Map(); // clé d'action → { m, action }
  const noter = (cause, m, l) => {
    const cle = `${m.nom}:${l.action.nom}`;
    infos.set(cle, { m, action: l.action });
    if (!lancees.has(cause)) lancees.set(cause, new Set());
    lancees.get(cause).add(cle);
  };
  for (const m of modules) for (const l of v.etat(m).lancements ?? []) if (l.action && l.evenement) noter(l.evenement, m, l);
  const evenementsDe = (q, on, champs = null) => {
    const [prefixe, entite] = q.split(':');
    return Object.entries(v.examinable(prefixe)?.events?.events ?? {})
      .filter(([, def]) => def.entity === entite && def.lifecycle?.on === on && (!champs || !def.lifecycle.fields || def.lifecycle.fields.some((c) => champs.includes(c))))
      .map(([nom]) => `${prefixe}:${nom}`);
  };
  const suites = (cle) => {
    const { m, action } = infos.get(cle);
    const entites = { self: QUALIFIER(m, action.def.entity) };
    const trouvees = new Set();
    for (const etape of action.def.steps) {
      const { sorte, corps } = lireEtape(etape);
      const q = corps.entity ? QUALIFIER(m, corps.entity) : entites[corps.on];
      if (sorte === 'find') entites[corps.as] = q;
      if (!q || sorte === 'check' || sorte === 'find') continue;
      const causes = [];
      if (sorte === 'create') causes.push(...evenementsDe(q, 'created'));
      if (sorte === 'delete') causes.push(...evenementsDe(q, 'deleted'));
      if (sorte === 'update') causes.push(...evenementsDe(q, 'updated', Object.keys(corps.set)));
      if (sorte === 'advance') {
        const [prefixe, entite] = q.split(':');
        const autre = v.examinable(prefixe);
        const champ = autre ? champsEtat(v, autre).get(entite) : null;
        causes.push(...evenementsDe(q, 'updated', [...Object.keys(corps.set ?? {}), ...(champ ? [champ] : [])]));
        for (const t of autre ? transitionsDe(v, autre, entite, corps.transition) : []) {
          for (const a of t.onComplete ?? []) {
            if (a.emit) causes.push(`${prefixe}:${a.emit}`);
            const lancee = a.run ? actionsDuModule(v, autre)?.get(a.run) : null;
            if (lancee) {
              const suivante = `${prefixe}:${a.run}`;
              infos.set(suivante, { m: autre, action: lancee });
              trouvees.add(suivante);
            }
          }
        }
      }
      for (const cause of causes) for (const suivante of lancees.get(cause) ?? []) trouvees.add(suivante);
    }
    return trouvees;
  };
  for (const m of modules) for (const l of v.etat(m).lancements ?? []) if (l.action) infos.set(`${m.nom}:${l.action.nom}`, { m, action: l.action });
  const faites = new Set();
  const visiter = (cle, pile) => {
    const rang = pile.indexOf(cle);
    if (rang >= 0) { signaler(v, pile.slice(rang).map((c) => infos.get(c).action)); return; }
    if (faites.has(cle)) return;
    for (const suivante of suites(cle)) visiter(suivante, [...pile, cle]);
    faites.add(cle);
  };
  for (const cle of [...infos.keys()]) visiter(cle, []);
}

/** Une boucle que rien n'arrête est une erreur ; si une étape peut l'arrêter, un avertissement. */
function signaler(v, actions) {
  const [premiere] = actions;
  const noms = [...actions, premiere].map((a) => `« ${a.def.label} »`).join(' → ');
  const arretable = actions.some((a) => a.def.steps.some((e) => ['check', 'find'].includes(lireEtape(e).sorte)));
  const message = `${actions.length > 1 ? 'ces actions se relancent' : 'cette action se relance'} : ${noms}`;
  if (arretable) v.avertissement('boucle-d-actions', premiere.fichier, pointeur(...premiere.base), `${message}. Seule une de ses étapes « vérifier » ou « trouver » l'arrête`);
  else v.erreur('boucle-d-actions', premiere.fichier, pointeur(...premiere.base), `${message}. Rien ne l'arrête : ajouter une étape « vérifier »`);
}
