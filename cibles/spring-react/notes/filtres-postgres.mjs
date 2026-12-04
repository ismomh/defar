// Contrôle croisé de tests/vecteurs/filtres.json sur une vraie base PostgreSQL : chaque filtre est traduit
// en SQL par un traducteur d'essai (indépendant de l'évaluateur en mémoire, sauf pour les constantes
// « évaluées avant la requête »), exécuté, et les identifiants obtenus sont comparés aux attendus.
// Usage : node filtres-postgres.mjs <dossier du socket> <port>
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { evaluer, estVrai } from '../../../src/evaluation.js';
import { lireDate, lireInstant, lireHeure } from '../../../src/operateurs.js';

const [, , socket, port] = process.argv;
const CAS = JSON.parse(readFileSync(new URL('../../../tests/vecteurs/filtres.json', import.meta.url), 'utf8'));

// Modèle des cas (README des vecteurs) : nom de variable → colonne et type.
const COLONNES = {
  objet: ['r.objet', 'texte'], commentaire: ['r.commentaire', 'texte'], statut: ['r.statut', 'texte'],
  participants: ['r.participants', 'nombre'], tarif: ['r.tarif', 'nombre'], urgente: ['r.urgente', 'booleen'],
  jour: ['r.jour', 'date'], heure: ['r.heure', 'heure'], debut: ['r.debut', 'instant'], fin: ['r.fin', 'instant'],
  salle: ['r.salle_id', 'ref'], demandeur: ['r.demandeur_id', 'ref'],
  'salle.nom': ['s.nom', 'texte'], 'salle.capacite': ['s.capacite', 'nombre'], 'salle.active': ['s.active', 'booleen'],
  'salle.type': ['s.type_id', 'ref'], 'salle.type.code': ['ts.code', 'texte'],
  'demandeur.nomComplet': ['a.nom_complet', 'texte'], 'demandeur.structure': ['a.structure_id', 'ref'], 'demandeur.structure.code': ['st.code', 'texte'],
};
const DE = `FROM reservation r
  LEFT JOIN salle s ON s.id = r.salle_id
  LEFT JOIN type_salle ts ON ts.id = s.type_id
  LEFT JOIN agent a ON a.id = r.demandeur_id
  LEFT JOIN structure st ON st.id = a.structure_id`;

const texteSql = (t) => `'${String(t).replaceAll("'", "''")}'`;
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const estOperation = (e) => estObjet(e) && Object.keys(e).length === 1;
const dependDeLEnregistrement = (e) => (Array.isArray(e) ? e.some(dependDeLEnregistrement)
  : estOperation(e) && (Object.hasOwn(e, 'var') || dependDeLEnregistrement(Object.values(e)[0])));

/** Littéral SQL d'une constante comparée à une colonne de ce type ; undefined si les natures diffèrent. */
function litteral(v, type) {
  if (typeof v === 'number') return type === 'nombre' ? String(v) : undefined;
  if (typeof v === 'boolean') return type === 'booleen' ? String(v).toUpperCase() : undefined;
  if (estObjet(v)) return type === 'ref' && typeof v.id === 'string' ? texteSql(v.id) : undefined;
  if (typeof v !== 'string') return undefined;
  if (type === 'ref') return texteSql(v);
  if (lireDate(v) !== null) return type === 'date' ? `DATE ${texteSql(v)}` : undefined;
  if (lireInstant(v) !== null) return type === 'instant' ? `TIMESTAMPTZ ${texteSql(v)}` : undefined;
  if (lireHeure(v) !== null) return type === 'heure' ? `TIME ${texteSql(v)}` : undefined;
  return type === 'texte' ? texteSql(v) : undefined;
}

function traducteur(contexte) {
  /** Opérande : une colonne { sql, type } ou une constante { constante } évaluée avant la requête. */
  const operande = (e) => {
    if (estOperation(e) && Object.hasOwn(e, 'var')) {
      const nom = Array.isArray(e.var) ? e.var[0] : e.var;
      if (!Object.hasOwn(COLONNES, nom)) throw new Error(`variable hors du modèle : ${nom}`);
      const [sql, type] = COLONNES[nom];
      return { sql, type };
    }
    if (dependDeLEnregistrement(e)) throw new Error(`opérande non traduisible : ${JSON.stringify(e)}`);
    return { constante: evaluer(e, contexte) };
  };

  /** Deux opérandes ramenés à du SQL de même type : { a, b } ; { vides } si seules deux valeurs vides peuvent être égales ; null si incomparables. */
  const paire = (x, y) => {
    if ('sql' in x && 'sql' in y) return x.type === y.type ? { a: x.sql, b: y.sql, type: x.type } : { vides: `(${x.sql} IS NULL AND ${y.sql} IS NULL)` };
    const [colonne, constante, inverse] = 'sql' in x ? [x, y.constante, false] : [y, x.constante, true];
    if (constante === null) return { estVide: `${colonne.sql} IS NULL` };
    const lit = litteral(constante, colonne.type);
    if (lit === undefined) return null;
    return inverse ? { a: lit, b: colonne.sql, type: colonne.type } : { a: colonne.sql, b: lit, type: colonne.type };
  };

  const egalite = (ex, ey) => {
    const [x, y] = [operande(ex), operande(ey)];
    if ('constante' in x && 'constante' in y) return evaluer({ '==': [x.constante, y.constante] }, contexte) ? 'TRUE' : 'FALSE';
    const p = paire(x, y);
    if (p === null) return 'FALSE';
    if (p.estVide) return `(${p.estVide})`;
    if (p.vides) return p.vides;
    return `(${p.a} IS NOT DISTINCT FROM ${p.b})`;
  };

  const comparaison = (op, ex, ey) => {
    const [x, y] = [operande(ex), operande(ey)];
    if ('constante' in x && 'constante' in y) return evaluer({ [op]: [x.constante, y.constante] }, contexte) ? 'TRUE' : 'FALSE';
    const p = paire(x, y);
    if (p === null || p.estVide || p.vides) return 'FALSE';
    const collation = p.type === 'texte' ? ' COLLATE "C"' : '';
    return `COALESCE(${p.a} ${op} ${p.b}${collation}, FALSE)`;
  };

  const appartenance = (ex, liste) => {
    const x = operande(ex);
    const valeurs = evaluer(liste, contexte);
    if ('constante' in x) return evaluer({ in: [x.constante, valeurs] }, contexte) ? 'TRUE' : 'FALSE';
    const litteraux = valeurs.filter((v) => v !== null).map((v) => litteral(v, x.type)).filter((l) => l !== undefined);
    const termes = [];
    if (litteraux.length > 0) termes.push(`COALESCE(${x.sql} IN (${litteraux.join(', ')}), FALSE)`);
    if (valeurs.includes(null)) termes.push(`${x.sql} IS NULL`);
    return termes.length > 0 ? `(${termes.join(' OR ')})` : 'FALSE';
  };

  const sousChaine = (ex, ey) => {
    const [x, y] = [operande(ex), operande(ey)];
    if (!('constante' in x) || typeof x.constante !== 'string' || !('sql' in y) || y.type !== 'texte') return 'FALSE';
    return `COALESCE(strpos(lower(${y.sql}), lower(${texteSql(x.constante)})) > 0, FALSE)`;
  };

  /** Prédicat SQL, jamais NULL, vrai quand l'expression est vraie au sens de la spécification. */
  const predicat = (e) => {
    if (!estOperation(e)) return estVrai(e) ? 'TRUE' : 'FALSE';
    const [op] = Object.keys(e);
    const args = Array.isArray(e[op]) ? e[op] : [e[op]];
    switch (op) {
      case 'and': return args.length === 0 ? 'TRUE' : `(${args.map(predicat).join(' AND ')})`;
      case 'or': return args.length === 0 ? 'FALSE' : `(${args.map(predicat).join(' OR ')})`;
      case '!': return `(NOT ${predicat(args[0])})`;
      case '!!': return predicat(args[0]);
      case '==': case '===': return egalite(args[0], args[1]);
      case '!=': case '!==': return `(NOT ${egalite(args[0], args[1])})`;
      case '<': case '<=': case '>': case '>=':
        return `(${args.slice(1).map((droite, i) => comparaison(op, args[i], droite)).join(' AND ')})`;
      case 'in': return Array.isArray(args[1]) ? appartenance(args[0], args[1]) : sousChaine(args[0], args[1]);
      case 'var': {
        // Vérité d'un attribut, selon son type.
        const { sql, type } = operande(e);
        if (type === 'booleen') return `(${sql} IS TRUE)`;
        if (type === 'nombre') return `(${sql} IS NOT NULL AND ${sql} <> 0)`;
        if (type === 'texte') return `(${sql} IS NOT NULL AND ${sql} <> '')`;
        return `(${sql} IS NOT NULL)`;
      }
      default: // today, now, currentUser, hasRole : constantes
        return estVrai(operande(e).constante) ? 'TRUE' : 'FALSE';
    }
  };
  return predicat;
}

// ---------------------------------------------------------------- chargement des enregistrements

const valeurSql = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'string' ? texteSql(v) : String(v));
const cle = (lie) => (lie === null || lie === undefined ? 'NULL' : texteSql(lie.id));

function chargement(enregistrements) {
  const sql = [];
  const inserer = (table, colonnes, valeurs) => sql.push(`INSERT INTO ${table} (${colonnes.join(', ')}) VALUES (${valeurs.join(', ')}) ON CONFLICT (id) DO NOTHING;`);
  for (const r of enregistrements) {
    const [salle, demandeur] = [r.salle ?? null, r.demandeur ?? null];
    if (salle?.type) inserer('type_salle', ['id', 'code'], [texteSql(salle.type.id), valeurSql(salle.type.code)]);
    if (salle) inserer('salle', ['id', 'nom', 'capacite', 'active', 'type_id'], [texteSql(salle.id), valeurSql(salle.nom), valeurSql(salle.capacite), valeurSql(salle.active), cle(salle.type)]);
    if (demandeur?.structure) inserer('structure', ['id', 'code'], [texteSql(demandeur.structure.id), valeurSql(demandeur.structure.code)]);
    if (demandeur) inserer('agent', ['id', 'nom_complet', 'structure_id'], [texteSql(demandeur.id), valeurSql(demandeur.nomComplet), cle(demandeur.structure)]);
    const attributs = ['objet', 'commentaire', 'statut', 'participants', 'tarif', 'urgente', 'jour', 'heure', 'debut', 'fin'];
    inserer('reservation', ['id', ...attributs, 'salle_id', 'demandeur_id'], [texteSql(r.id), ...attributs.map((a) => valeurSql(r[a])), cle(salle), cle(demandeur)]);
  }
  return sql;
}

const SCHEMA = `
SET client_min_messages = warning;
SET TIME ZONE 'Pacific/Kiritimati'; -- le fuseau de la session ne doit rien changer
CREATE TEMP TABLE structure (id text PRIMARY KEY, code text);
CREATE TEMP TABLE type_salle (id text PRIMARY KEY, code text);
CREATE TEMP TABLE agent (id text PRIMARY KEY, nom_complet text, structure_id text);
CREATE TEMP TABLE salle (id text PRIMARY KEY, nom text, capacite integer, active boolean, type_id text);
CREATE TEMP TABLE reservation (id text PRIMARY KEY, ordre serial, objet text, commentaire text, statut text, participants integer,
  tarif numeric(12, 2), urgente boolean, jour date, heure time, debut timestamptz, fin timestamptz, salle_id text, demandeur_id text);
`;

const script = [SCHEMA];
const requetes = [];
CAS.forEach((cas, i) => {
  const where = traducteur(cas.contexte ?? {})(cas.filtre);
  requetes.push(where);
  script.push('TRUNCATE structure, type_salle, agent, salle, reservation;', ...chargement(cas.enregistrements));
  script.push(`SELECT 'CAS ${i} ' || COALESCE(string_agg(r.id, ',' ORDER BY r.ordre), '') ${DE} WHERE ${where};`);
});

const sortie = execFileSync('psql', ['-h', socket, '-p', port, '-U', 'postgres', '-d', 'postgres', '-At', '-q', '-v', 'ON_ERROR_STOP=1'], { input: script.join('\n'), encoding: 'utf8' });
const obtenus = new Map();
for (const ligne of sortie.split('\n')) {
  const m = /^CAS (\d+) (.*)$/.exec(ligne);
  if (m) obtenus.set(Number(m[1]), m[2] === '' ? [] : m[2].split(','));
}
let ecarts = 0;
CAS.forEach((cas, i) => {
  const obtenu = obtenus.get(i);
  if (JSON.stringify(obtenu) !== JSON.stringify(cas.attendus)) {
    ecarts += 1;
    console.log(`ECART ${cas.nom}\n   attendu ${JSON.stringify(cas.attendus)} obtenu ${JSON.stringify(obtenu)}\n   WHERE ${requetes[i]}`);
  }
});
if (process.argv.includes('--sql')) CAS.forEach((cas, i) => console.log(`${cas.nom}\n   WHERE ${requetes[i]}`));
console.log(`${CAS.length} cas rejoués sur PostgreSQL, ${ecarts} écart(s)`);
