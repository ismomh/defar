// Agrégats (docs/contrat-api.md, « Agrégat » ; docs/execution.md, « Agrégats ») : regroupements et
// mesures sur les enregistrements qu'un utilisateur voit, avec la sémantique de référence que toute
// cible reproduit (groupes vides à la fin, sommes et moyennes en décimal exact, granularités dans le
// fuseau de l'application, énumérations dans l'ordre de leur déclaration).
import { estVrai, ErreurEvaluation, operateursNonTraduisibles } from '../evaluation.js';
import { lireInstant, dateDansFuseau } from '../operateurs.js';
import { interdit, mauvaiseRequete } from './probleme.js';
import { estObjet, cheminsDe } from './commun.js';
import {
  analyserColonne, analyserTri, colonneDeReponse, echelleDe, parcourirChemin, problemeMesure, problemeRegroupement,
  decimalesDeMoyenne, LIMITE_MAX, MAX_MESURES, MAX_REGROUPEMENTS,
} from '../agregats.js';
import { aUnCircuit, entiteDeLaSource, ISSUES_DES_ETAPES, MEMBRES_DES_ETAPES, membreAmbigu, SOURCE_DES_ETAPES } from '../delais.js';
import { TABLE as TABLE_HISTORIQUE } from './historique.js';
import { toursDe } from './workflow.js';

const NIVEAUX = { none: 0, read: 1, write: 2 };
const NOMBRES = new Set(['integer', 'decimal', 'amount']);
const TOUT = '*';

/** Variables (premier segment) lues par une expression ; TOUT si elle appelle une règle. */
function variablesDe(expr, vues = new Set()) {
  if (Array.isArray(expr)) expr.forEach((e) => variablesDe(e, vues));
  else if (estObjet(expr)) {
    for (const [op, args] of Object.entries(expr)) {
      if (op === 'var') {
        const nom = Array.isArray(args) ? args[0] : args;
        if (typeof nom === 'string' && nom !== '') vues.add(nom.split('.')[0]);
      } else if (op === 'measure') {
        // Une mesure lit d'autres enregistrements : ce qui la change n'est pas connu ici.
        vues.add(TOUT);
      } else {
        if (op === 'rule') vues.add(TOUT);
        variablesDe(args, vues);
      }
    }
  }
  return vues;
}

// ---------------------------------------------------------------- décimal exact

/** Nombre JavaScript → entier BigInt à l'échelle d (arrondi à égale distance loin de zéro au-delà). */
export function versEchelle(n, d) {
  let texte = Math.abs(n).toString();
  if (/e/i.test(texte)) texte = Math.abs(n).toFixed(Math.min(100, d + 1));
  const [entiere, fraction = ''] = texte.split('.');
  const garde = (fraction + '0'.repeat(d + 1)).slice(0, d + 1);
  let v = BigInt(entiere + garde.slice(0, d));
  if (Number(garde[d]) >= 5) v += 1n;
  return n < 0 ? -v : v;
}

/** Entier BigInt à l'échelle d → nombre JavaScript (par son écriture décimale exacte). */
export function depuisEchelle(v, d) {
  const negatif = v < 0n;
  const texte = (negatif ? -v : v).toString().padStart(d + 1, '0');
  const ecrit = d ? `${texte.slice(0, -d)}.${texte.slice(-d)}` : texte;
  return Number(negatif ? `-${ecrit}` : ecrit);
}

/** Quotient de deux BigInt arrondi à l'entier le plus proche, à égale distance loin de zéro. */
function diviserArrondi(num, den) {
  const negatif = (num < 0n) !== (den < 0n);
  const [a, b] = [num < 0n ? -num : num, den < 0n ? -den : den];
  let q = a / b;
  if ((a % b) * 2n >= b) q += 1n;
  return negatif ? -q : q;
}

// ---------------------------------------------------------------- comparaisons

/** Comparaison de textes des listes : à la française, insensible à la casse et aux accents, puis par code. */
export const comparerTextes = (x, y) => x.localeCompare(y, 'fr', { sensitivity: 'base' }) || (x < y ? -1 : x > y ? 1 : 0);

// ---------------------------------------------------------------- analyse

/** Source d'une requête (« steps » : étapes décidées ; docs/contrat-api.md, « Délais par étape »), ou undefined ; refus 400 sinon. */
function sourceLue(modele, ref, source) {
  if (source === undefined || source === null || source === '') return undefined;
  const e = modele.entities[ref];
  if (source !== SOURCE_DES_ETAPES) mauvaiseRequete(`source : « ${source} » inconnue, attendu ${SOURCE_DES_ETAPES}`);
  if (!aUnCircuit(modele.workflows, ref)) mauvaiseRequete(`source : « ${e.name} » n'a pas de circuit d'approbation`);
  const ambigu = membreAmbigu(Object.keys(e.members));
  if (ambigu) mauvaiseRequete(`source : « ${ambigu} » désigne à la fois un membre de « ${e.name} » et un membre d'une étape`);
  return source;
}

/**
 * Analyse et contrôle une requête d'agrégat contre une entité du modèle résolu. params : { group, measure,
 * sort, limit, source } (listes de chaînes, limit nombre ou chaîne). Rend { groupes, mesures, tri, limite }
 * (colonnes analysées, avec leur membre final) ou lève un refus 400.
 */
export function analyserRequete(modele, ref, params, { limiteMax = LIMITE_MAX } = {}) {
  const e = entiteDeLaSource(modele.entities[ref], sourceLue(modele, ref, params.source));
  const groupes = params.group ?? [];
  const mesures = params.measure ?? [];
  if (groupes.length > MAX_REGROUPEMENTS) mauvaiseRequete(`au plus ${MAX_REGROUPEMENTS} regroupements (group), pas ${groupes.length}`);
  if (!mesures.length) mauvaiseRequete('au moins une mesure (measure) est attendue');
  if (mesures.length > MAX_MESURES) mauvaiseRequete(`au plus ${MAX_MESURES} mesures (measure), pas ${mesures.length}`);
  const colonnes = [];
  for (const [sorte, valeurs] of [['group', groupes], ['measure', mesures]]) {
    for (const texte of valeurs) {
      const col = analyserColonne(texte, sorte);
      if (!col) mauvaiseRequete(sorte === 'group' ? `regroupement « ${texte} » : attendu un chemin, ou day:, month:, year: devant un chemin` : `mesure « ${texte} » : attendu count, ou countDistinct:, sum:, avg:, min:, max: devant un chemin`);
      if (colonnes.some((c) => c.cle === texte)) mauvaiseRequete(`colonne « ${texte} » en double`);
      colonnes.push(col);
    }
  }
  let limite = limiteMax;
  if (params.limit !== undefined && params.limit !== null && params.limit !== '') {
    const n = typeof params.limit === 'number' ? params.limit : /^\d+$/.test(String(params.limit)) ? Number(params.limit) : NaN;
    if (!Number.isInteger(n) || n < 1 || n > limiteMax) mauvaiseRequete(`limit : un entier de 1 à ${limiteMax} est attendu`);
    limite = n;
  }
  const tri = (params.sort ?? []).map((t) => {
    if (typeof t !== 'string' || !/^-?\S+$/.test(t)) mauvaiseRequete(`tri « ${t} » mal formé`);
    return analyserTri(t);
  });

  const acces = {
    membre: (entite, nom) => {
      const m = entite.members[nom];
      return m && !m.hidden ? m : null;
    },
    suivant: (_entite, m) => modele.entities[m.target] ?? null,
  };
  for (const col of colonnes) {
    if (!col.chemin) continue;
    const { dernier, probleme } = parcourirChemin(col.chemin, e, e.name, acces);
    if (probleme) mauvaiseRequete(`${col.sorte === 'group' ? 'regroupement' : 'mesure'} « ${col.cle} » : ${probleme.message}`);
    const p = col.sorte === 'group' ? problemeRegroupement(col, dernier) : problemeMesure(col, dernier);
    if (p) mauvaiseRequete(p);
    col.membre = dernier;
  }
  for (const t of tri) {
    if (!colonnes.some((c) => c.cle === t.cle)) mauvaiseRequete(`tri « ${t.cle} » : on trie sur une colonne de group ou de measure (${colonnes.map((c) => c.cle).join(', ')})`);
  }
  return {
    groupes: colonnes.filter((c) => c.sorte === 'group'),
    mesures: colonnes.filter((c) => c.sorte === 'measure'),
    tri,
    limite,
  };
}

/**
 * « Lisible partout » : le premier membre d'un chemin cité doit avoir un niveau autre que none pour
 * chacun des rôles de l'utilisateur qui donnent accès à l'entité. Rend le premier membre fautif, ou null.
 */
export function premierIllisible(moteur, session, ref, membres) {
  if (session.systeme) return null;
  const roles = moteur.rolesSur(session, ref);
  for (const nom of membres) {
    for (const { droits } of roles) {
      if (NIVEAUX[droits.attributes?.[nom] ?? droits.access] === 0) return nom;
    }
  }
  return null;
}

/**
 * Suite des chemins des colonnes au-delà du premier membre (moteur.suiteIllisible, « lisible partout » sur
 * chaque entité traversée) : rend le premier chemin refusé (« fournisseur.evaluation »), ou null.
 */
export function suiteIllisibleDesColonnes(moteur, session, ref, colonnes) {
  for (const col of colonnes) {
    if (!col.chemin) continue;
    const refus = moteur.suiteIllisible(session, ref, col.chemin, { partout: true });
    if (refus) return refus.chemin;
  }
  return null;
}

/** Premiers membres cités par les colonnes (regroupements puis mesures), sans doublon. */
const premiersMembres = (colonnes) => [...new Set(colonnes.filter((c) => c.chemin).map((c) => c.chemin.split('.')[0]))];

/** Membres dont le droit de lecture se vérifie : ceux d'une étape se lisent avec l'enregistrement, comme son historique. */
const membresLus = (noms, source) => (source ? noms.filter((n) => !Object.hasOwn(MEMBRES_DES_ETAPES, n)) : noms);

/** Un composant agrégé est-il calculable pour cette session (entité accessible, colonnes valides et lisibles partout) ? */
export function calculable(moteur, session, ref, corps) {
  if (!moteur.modele.entities[ref]) return false;
  if (!session.systeme && !moteur.rolesSur(session, ref).length) return false;
  const liste = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
  try {
    const requete = analyserRequete(moteur.modele, ref, { source: corps.source, group: liste(corps.group), measure: liste(corps.measure), sort: corps.sort, limit: corps.limit });
    const colonnes = [...requete.groupes, ...requete.mesures];
    return premierIllisible(moteur, session, ref, membresLus(premiersMembres(colonnes), corps.source)) === null && suiteIllisibleDesColonnes(moteur, session, ref, colonnes) === null;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- calcul

/** Valeur d'un chemin dans une vue : vue liée (relation) ou valeur, null si une étape est vide. */
function auChemin(vue, chemin) {
  let x = vue;
  for (const s of chemin.split('.')) {
    if (x === null || x === undefined) return null;
    x = x[s];
  }
  return x ?? null;
}

/** Heures écoulées entre deux instants, à deux décimales, ou null si l'un manque. */
const heuresEntre = (debut, fin, fuseau) => {
  const [a, b] = [debut, fin].map((x) => (x ? lireInstant(x, fuseau) : null));
  return a === null || b === null ? null : depuisEchelle(diviserArrondi(BigInt(b - a) * 100n, 3600000n), 2);
};

/**
 * Une vue par étape décidée (accord ou refus) des enregistrements vus : celle de l'enregistrement, à laquelle
 * s'ajoutent les membres de l'étape. Une étape passée n'a attendu personne et n'est pas comptée. Une étape nommée
 * porte son libellé d'aujourd'hui, les autres celui de l'historique.
 */
function etapesDecidees(moteur, ref, vues) {
  const parEnregistrement = new Map();
  for (const n of moteur.magasin.tous(TABLE_HISTORIQUE)) {
    if (n.entity !== ref || n.kind !== 'step' || !Object.hasOwn(ISSUES_DES_ETAPES, n.outcome)) continue;
    if (!parEnregistrement.has(n.record)) parEnregistrement.set(n.record, []);
    parEnregistrement.get(n.record).push(n);
  }
  const circuits = (moteur.workflowsDe.get(ref) ?? []).flatMap((w) => Object.entries(w.approvals ?? {}));
  const definition = (id) => circuits.find(([nom]) => nom === id)?.[1];
  return vues.flatMap((vue) => {
    const entrees = parEnregistrement.get(vue.id) ?? [];
    if (!entrees.length) return [];
    const tours = toursDe(moteur, ref, vue.id);
    const membres = Object.getOwnPropertyDescriptors(vue);
    return entrees.map((n) => {
      const circuit = definition(n.circuit);
      const propres = {
        step: (n.step && circuit?.steps.find((s) => s.name === n.step)?.label) || n.stepLabel,
        circuit: circuit?.label || n.circuitLabel || n.circuit,
        outcome: ISSUES_DES_ETAPES[n.outcome],
        round: tours.get(n.run) ?? null,
        openedAt: n.openedAt ?? null,
        decidedAt: n.at,
        duration: heuresEntre(n.openedAt, n.at, moteur.fuseau),
      };
      // Propriétés propres, accesseurs compris : l'évaluateur ne lit pas les membres hérités.
      return Object.defineProperties({}, { ...membres, ...Object.fromEntries(Object.entries(propres).map(([nom, value]) => [nom, { enumerable: true, value }])) });
    });
  });
}

/**
 * Agrégat vu par une session (docs/contrat-api.md, « Agrégat »). params : { source, group, measure, filter, sort, limit }.
 * limiteMax : nombre de groupes au plus (un export en admet davantage). Rend { entity, columns, rows, total, truncated }.
 */
export function agreger(moteur, session, ref, params = {}, { limiteMax = LIMITE_MAX } = {}) {
  const enregistree = moteur.entite(ref);
  if (!session.systeme && !moteur.rolesSur(session, ref).length) interdit(`vous n'avez pas accès aux ${enregistree.label.plural.toLowerCase()}`);
  const requete = analyserRequete(moteur.modele, ref, params, { limiteMax });
  const { groupes, mesures, tri, limite } = requete;
  const source = params.source || undefined;
  const e = entiteDeLaSource(enregistree, source);

  const filtre = params.filter ?? null;
  const citesFiltre = filtre === null ? [] : [...variablesDe(filtre)].filter((nom) => nom !== TOUT && nom !== 'id');
  const connus = citesFiltre.filter((nom) => e.members[nom] && !e.members[nom].hidden);
  const illisible = premierIllisible(moteur, session, ref, membresLus([...premiersMembres([...groupes, ...mesures]), ...connus], source));
  if (illisible) interdit(`agrégat sur un attribut que vous ne pouvez pas lire partout : ${illisible}`);
  const suite = suiteIllisibleDesColonnes(moteur, session, ref, [...groupes, ...mesures]);
  if (suite) interdit(`agrégat sur un attribut que vous ne pouvez pas lire partout : ${suite}`);
  if (filtre !== null) {
    for (const nom of citesFiltre) if (!e.members[nom] || e.members[nom].hidden) mauvaiseRequete(`filtre : « ${nom} » n'est pas un attribut de « ${e.name} »`);
    for (const chemin of cheminsDe(filtre)) {
      if (source && Object.hasOwn(MEMBRES_DES_ETAPES, chemin.split('.')[0])) {
        if (chemin.includes('.')) mauvaiseRequete(`filtre : « ${chemin.split('.')[0]} » n'est pas une relation`);
        continue;
      }
      const refus = moteur.suiteIllisible(session, ref, chemin, { partout: true });
      if (refus?.inconnu) mauvaiseRequete(`filtre : « ${refus.membre} » n'est pas un attribut de « ${refus.entite} »`);
      if (refus) interdit(`agrégat sur un attribut que vous ne pouvez pas lire partout : ${refus.chemin}`);
    }
    const hors = operateursNonTraduisibles(filtre);
    if (hors.length) mauvaiseRequete(`filtre : « ${hors[0].op} » ne peut pas servir dans le filtre d'un agrégat (docs/expressions.md)`);
    moteur.controlerReglesDuFiltre(filtre, ref);
    moteur.refuserCheminsVersPlusieurs(ref, cheminsDe(filtre), 'filtre');
  }

  // Enregistrements : ceux d'une liste de l'entité, puis le filtre de l'appelant.
  const cache = new Map();
  let vues = [];
  for (const enr of moteur.magasin.tous(ref)) {
    if (enr._deleted) continue;
    if (moteur.acces(session, ref, enr, cache).visible) vues.push(moteur.vue(ref, enr, session));
  }
  if (source) vues = etapesDecidees(moteur, ref, vues);
  if (filtre !== null) {
    try {
      vues = vues.filter((v) => estVrai(moteur.evaluer(filtre, v, session)));
    } catch (erreur) {
      if (erreur instanceof ErreurEvaluation) mauvaiseRequete(`filtre : ${erreur.message}`);
      throw erreur;
    }
  }

  const fuseau = moteur.fuseau;
  // Valeur de regroupement d'une vue : { cle (comparaison d'égalité), valeur (réponse), tri (comparaison d'ordre) }.
  const valeurDeGroupe = (col, vue) => {
    const x = auChemin(vue, col.chemin);
    if (x === null) return { cle: null, valeur: null };
    if (col.membre.kind === 'relation') return { cle: x.id, valeur: { id: x.id, _display: x._display } };
    if (col.granularite) {
      const date = col.membre.type === 'datetime' ? dateDansFuseau(lireInstant(x, fuseau), fuseau) : String(x).slice(0, 10);
      const v = col.granularite === 'year' ? date.slice(0, 4) : col.granularite === 'month' ? date.slice(0, 7) : date;
      return { cle: v, valeur: v };
    }
    return { cle: x, valeur: x };
  };

  // Regroupement en un passage.
  const parCle = new Map();
  for (const vue of vues) {
    const valeurs = groupes.map((g) => valeurDeGroupe(g, vue));
    const cle = JSON.stringify(valeurs.map((v) => v.cle));
    if (!parCle.has(cle)) parCle.set(cle, { valeurs, vues: [] });
    parCle.get(cle).vues.push(vue);
  }
  if (!groupes.length && !parCle.size) parCle.set('[]', { valeurs: [], vues: [] });

  const mesurer = (col, lignes) => {
    if (col.fonction === 'count') return lignes.length;
    const m = col.membre;
    const valeurs = lignes.map((v) => auChemin(v, col.chemin)).filter((x) => x !== null && x !== undefined);
    if (col.fonction === 'countDistinct') {
      const vus = new Set(valeurs.map((x) => {
        if (m.kind === 'relation') return `#${x.id}`;
        if (m.type === 'datetime') return `@${lireInstant(x, fuseau)}`;
        return JSON.stringify(x);
      }));
      return vus.size;
    }
    if (col.fonction === 'sum' || col.fonction === 'avg') {
      const d = echelleDe(m) + 3;
      const somme = valeurs.reduce((s, x) => s + versEchelle(Number(x), d), 0n);
      if (col.fonction === 'sum') return m.type === 'integer' ? Number(somme / 1000n) : depuisEchelle(diviserArrondi(somme, 1000n), d - 3);
      if (!valeurs.length) return null;
      // Moyenne : quotient exact de la somme (échelle s + 3), arrondi une fois à ses décimales (s + 2, ou s pour une durée).
      const decimales = decimalesDeMoyenne(m);
      return depuisEchelle(diviserArrondi(somme, BigInt(valeurs.length) * 10n ** BigInt(d - decimales)), decimales);
    }
    if (!valeurs.length) return null;
    const rang = (x) => (NOMBRES.has(m.type) ? Number(x) : m.type === 'datetime' ? lireInstant(x, fuseau) : x);
    let choisi = valeurs[0];
    for (const x of valeurs.slice(1)) {
      const [a, b] = [rang(x), rang(choisi)];
      if (col.fonction === 'min' ? a < b : a > b) choisi = x;
    }
    return choisi;
  };

  const rangees = [...parCle.values()].map(({ valeurs, vues: lignes }) => ({
    groupes: valeurs,
    mesures: mesures.map((m) => mesurer(m, lignes)),
  }));

  // Tri : colonnes de sort (par défaut les regroupements croissants), vides à la fin, puis regroupements croissants.
  const ordreEnum = (col) => {
    const codes = moteur.modele.enums[col.membre.enum]?.values?.map((v) => v.code) ?? [];
    return new Map(codes.map((c, i) => [c, i]));
  };
  const comparateurs = new Map();
  const comparateur = (col) => {
    if (comparateurs.has(col.cle)) return comparateurs.get(col.cle);
    const m = col.membre;
    let f;
    if (col.sorte === 'group' && m.kind === 'relation') f = (a, b) => comparerTextes(a._display ?? '', b._display ?? '') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    else if (col.sorte === 'group' && m.type === 'enum') { const o = ordreEnum(col); f = (a, b) => (o.get(a) ?? 1e9) - (o.get(b) ?? 1e9) || (a < b ? -1 : a > b ? 1 : 0); }
    else if (col.sorte === 'group' && !col.granularite && (m.type === 'text' || m.type === 'email')) f = comparerTextes;
    else if (m && m.type === 'datetime' && col.sorte === 'measure' && (col.fonction === 'min' || col.fonction === 'max')) f = (a, b) => lireInstant(a, fuseau) - lireInstant(b, fuseau);
    else f = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    comparateurs.set(col.cle, f);
    return f;
  };
  const valeurDe = (r, col) => {
    const i = groupes.indexOf(col);
    return i >= 0 ? r.groupes[i].valeur : r.mesures[mesures.indexOf(col)];
  };
  const colonneDe = (cle) => [...groupes, ...mesures].find((c) => c.cle === cle);
  const criteres = [...(tri.length ? tri : groupes.map((g) => ({ cle: g.cle, sens: 1 }))), ...groupes.map((g) => ({ cle: g.cle, sens: 1 }))]
    .map((t) => ({ col: colonneDe(t.cle), sens: t.sens }));
  const indices = new Map(rangees.map((r, i) => [r, i]));
  rangees.sort((a, b) => {
    for (const { col, sens } of criteres) {
      const [x, y] = [valeurDe(a, col), valeurDe(b, col)];
      if (x === null && y === null) continue;
      if (x === null) return 1;
      if (y === null) return -1;
      const c = comparateur(col)(x, y);
      if (c) return c * sens;
    }
    return indices.get(a) - indices.get(b);
  });

  const total = rangees.length;
  const rendues = rangees.slice(0, limite);
  return {
    entity: ref,
    columns: [...groupes, ...mesures].map((c) => colonneDeReponse(c, c.membre)),
    rows: rendues.map((r) => Object.fromEntries([
      ...groupes.map((g, i) => [g.cle, r.groupes[i].valeur]),
      ...mesures.map((m, i) => [m.cle, r.mesures[i]]),
    ])),
    total,
    truncated: total > rendues.length,
  };
}
