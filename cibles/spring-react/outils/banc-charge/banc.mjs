#!/usr/bin/env node
// Banc de charge d'une application fabriquée pour spring-react (docs/tenue-en-charge.md) : dix personnes en même
// temps sur une base qui porte plusieurs années de demandes fictives, en production (jetons signés, migrations,
// annuaire persistant), contre les seuils fixés dans seuils.mjs. Sort en erreur si un seuil est dépassé.
//
//   node cibles/spring-react/outils/banc-charge/banc.mjs [--annees 3] [--agents 3000] [--duree 45] [--pause 0] [--sans-construire]
//        [--projet pilote-formulaires|epreuve-cloisonnement] [--garder-la-base] [--rapport <fichier.json>] [--sortie <dossier>] [--port 18230]
//
// Le second projet refait la mesure sur des demandes cloisonnées par structure (portées des rôles calculées en base).
// --pause <s> : temps moyen que chacun prend avant chaque appel ; sans lui, personne ne réfléchit jamais, bien plus dur que l'usage.
// Demande une base PostgreSQL 16 locale (outils/postgres-local.sh demarrer ; DEFAR_PG_BIN, DEFAR_PG_PORT).
// --delais : les lecteurs du second projet demandent aussi les délais par étape sur toute la base, sans période (section 5 bis du document).
// --sans-journal : le second projet sans son journal des modifications, pour mesurer ce que ce journal coûte (section 5 ter).
// --garder-la-base : réutilise la base déjà remplie par un passage précédent, pour comparer deux versions du socle.
// Si l'extension pg_stat_statements est chargée par le serveur, le rapport donne aussi les requêtes les plus coûteuses.
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir, totalmem } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import cible from '../../cible.js';
import { CIBLE, SEUILS, SEUILS_GENERAUX } from './seuils.mjs';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const { values } = parseArgs({
  options: {
    projet: { type: 'string', default: 'pilote-formulaires' },
    annees: { type: 'string', default: '3' },
    agents: { type: 'string', default: '3000' },
    pause: { type: 'string', default: '0' },
    duree: { type: 'string', default: '45' },
    sortie: { type: 'string' },
    rapport: { type: 'string' },
    port: { type: 'string', default: '18230' },
    'sans-construire': { type: 'boolean', default: false },
    'garder-la-base': { type: 'boolean', default: false },
    delais: { type: 'boolean', default: false },
    'sans-journal': { type: 'boolean', default: false },
  },
});
/** Projets du banc : les personnes et leurs parcours (`PERSONNES`), et le remplissage de la base (`preparer`). */
const PROJETS = { 'pilote-formulaires': './parcours.mjs', 'epreuve-cloisonnement': './cloisonnement.mjs' };
const NOM = values.projet;
if (!PROJETS[NOM]) throw new Error(`Projet inconnu du banc : « ${NOM} » (${Object.keys(PROJETS).join(', ')}).`);
const { PERSONNES, preparer } = await import(PROJETS[NOM]);
const PROJET = join(RACINE, 'examples', NOM);
const VARIANTE = values['sans-journal'] ? `${NOM}-sans-journal` : NOM;
const BASE = `defar_banc_${VARIANTE.replaceAll('-', '_')}`;
const PORT = Number(values.port);
const essai = JSON.parse(readFileSync(join(PROJET, 'trial.json'), 'utf8'));
const etape = (texte) => console.log(`▸ ${texte}`);
const secondes = (debut) => (performance.now() - debut) / 1000;

// --- PostgreSQL -------------------------------------------------------------------------------------

const PG_BIN = process.env.DEFAR_PG_BIN ?? '/usr/lib/postgresql/16/bin';
const PG_PORT = process.env.DEFAR_PG_PORT ?? '55432';
const PG_UTILISATEUR = process.env.DEFAR_PG_UTILISATEUR ?? 'defar';
const connexion = ['-h', '127.0.0.1', '-p', PG_PORT, '-U', PG_UTILISATEUR];
const outilPg = (outil, args, options = {}) => execFileSync(join(PG_BIN, outil), [...connexion, ...args], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'], maxBuffer: 1 << 28, ...options });
const psql = (sql, base = BASE) => outilPg('psql', ['-d', base, '-qAt', '-v', 'ON_ERROR_STOP=1'], { input: sql });
const json = (sql) => JSON.parse(psql(`SELECT coalesce(json_agg(r), '[]') FROM (${sql}) r`));

function colonnes() {
  const toutes = json(`SELECT c.relname AS table, a.attname AS nom, format_type(a.atttypid, NULL) AS type,
      (SELECT f.relname FROM pg_constraint k JOIN pg_class f ON f.oid = k.confrelid WHERE k.contype = 'f' AND k.conrelid = c.oid AND k.conkey = ARRAY[a.attnum] LIMIT 1) AS reference
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace ORDER BY c.relname, a.attnum`);
  return (table) => toutes.filter((c) => c.table === table);
}

// --- Jetons : le banc est son propre fournisseur d'identité (clé publique dans un fichier JWKS local) ---

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const EMETTEUR = 'http://127.0.0.1/banc-de-charge';
const base64 = (objet) => Buffer.from(JSON.stringify(objet)).toString('base64url');
const jetons = new Map(Object.values(essai.personas).map(({ login, label, roles }) => {
  const maintenant = Math.floor(Date.now() / 1000);
  const contenu = `${base64({ alg: 'RS256', typ: 'JWT', kid: 'banc' })}.${base64({
    iss: EMETTEUR, aud: NOM, sub: login, preferred_username: login, name: label, realm_access: { roles }, iat: maintenant, exp: maintenant + 6 * 3600,
  })}`;
  return [login, `${contenu}.${sign('sha256', Buffer.from(contenu), privateKey).toString('base64url')}`];
}));

// --- Application ------------------------------------------------------------------------------------

/** Copie temporaire du projet dont aucune entité n'est suivie et dont aucun rôle ni scénario ne lit le journal. */
function copieSansJournal() {
  const copie = join(mkdtempSync(join(tmpdir(), 'defar-banc-')), NOM);
  cpSync(PROJET, copie, { recursive: true, filter: (chemin) => !chemin.endsWith('/.defar') });
  for (const fichier of readdirSync(copie, { recursive: true }).filter((f) => /(domain|roles|scenarios)\.json$/.test(f))) {
    const chemin = join(copie, fichier);
    // « history » d'une étape de scénario est un objet : c'est l'historique des actes, gardé.
    const sans = JSON.parse(readFileSync(chemin, 'utf8'), (cle, valeur) => (cle === 'changes' || (['history', 'historyValues'].includes(cle) && typeof valeur === 'boolean')
      || (cle === 'expect' && Object.keys(valeur).length === 0) ? undefined : valeur));
    writeFileSync(chemin, JSON.stringify(sans, null, 2));
  }
  return copie;
}

const sortie = resolve(values.sortie ?? join(RACINE, 'build/charge', VARIANTE));
if (!values['sans-construire']) {
  etape('Fabrication de l\'application, en production');
  const copie = values['sans-journal'] ? copieSansJournal() : null;
  await cible.assembler({ dossierProjet: copie ?? PROJET, catalogue: join(RACINE, 'examples/catalogue'), sortie, essai: false });
  if (copie) rmSync(dirname(copie), { recursive: true });
  await cible.construire({ dossier: sortie });
}
mkdirSync(sortie, { recursive: true });
const jwks = join(sortie, 'banc-jwks.json');
writeFileSync(jwks, JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'banc', alg: 'RS256', use: 'sig' }] }));

const demarrer = async () => {
  const debut = performance.now();
  const application = await cible.demarrer({
    dossier: sortie, port: PORT, essai: false,
    environnement: {
      DEFAR_BASE_URL: `jdbc:postgresql://127.0.0.1:${PG_PORT}/${BASE}?user=${PG_UTILISATEUR}`,
      DEFAR_OIDC_ISSUER: EMETTEUR, DEFAR_OIDC_JWK_SET_URI: `file:${jwks}`, DEFAR_OIDC_CLIENT_ID: `${NOM}-web`,
      DEFAR_GESTION_PORT: String(PORT + 1), DEFAR_REPRISE: 'PT20S',
      JAVA_TOOL_OPTIONS: `${process.env.JAVA_TOOL_OPTIONS ?? ''} -Xmx${process.env.DEFAR_BANC_MEMOIRE ?? '1g'}`,
    },
  });
  return { ...application, dureeMs: performance.now() - debut };
};

let application;
// Une erreur du banc ne laisse pas l'application tourner.
process.on('exit', () => { application?.arreter(); });
async function appeler(qui, methode, chemin, corps) {
  const reponse = await fetch(`${application.url}/api${chemin}`, {
    method: methode,
    headers: { Authorization: `Bearer ${jetons.get(qui)}`, ...(corps === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
  const texte = await reponse.text();
  return { statut: reponse.status, texte, corps: texte ? JSON.parse(texte) : null };
}
async function api(qui, methode, chemin, corps) {
  const r = await appeler(qui, methode, chemin, corps);
  if (r.statut >= 300) throw new Error(`${qui} ${methode} ${chemin} : ${r.statut} ${r.texte.slice(0, 400)}`);
  return r.corps;
}

// --- Remplissage ------------------------------------------------------------------------------------

const annees = Number(values.annees);
if (!values['garder-la-base']) {
  etape(`Base neuve : ${annees} an(s) de demandes, ${CIBLE.demandesParAn} par an, ${values.agents} agents fictifs`);
  outilPg('dropdb', ['--if-exists', BASE]);
  outilPg('createdb', ['-E', 'UTF8', '--locale=C.UTF-8', '-T', 'template0', BASE]);
  application = await demarrer();
  // Chacun se présente une fois : l'annuaire connaît les porteurs des rôles avant le premier circuit.
  for (const login of jetons.keys()) await api(login, 'GET', '/meta/session');
  const remplissage = await preparer({ api, essai, demandesParAn: CIBLE.demandesParAn, annees, agents: Number(values.agents) });
  await application.arreter();
  const debut = performance.now();
  psql(remplissage(colonnes()));
  psql('VACUUM ANALYZE;');
  console.log(`  remplie en ${secondes(debut).toFixed(0)} s`);
}
const volumes = Object.fromEntries(json(`SELECT relname AS t, n_live_tup AS n FROM pg_stat_user_tables WHERE n_live_tup > 0 ORDER BY n_live_tup DESC LIMIT 12`).map((l) => [l.t, Number(l.n)]));
const tailleBase = psql(`SELECT pg_size_pretty(pg_database_size('${BASE}'))`).trim();
console.log(`  ${tailleBase} ; ${Object.entries(volumes).map(([t, n]) => `${t} ${n}`).join(', ')}`);

// --- Mesure ----------------------------------------------------------------------------------------

etape('Redémarrage sur la base pleine');
application = await demarrer();
const demarrageMs = Math.round(application.dureeMs);
console.log(`  ${demarrageMs} ms`);

const suivi = json("SELECT 1 AS x FROM pg_available_extensions WHERE name = 'pg_stat_statements'").length > 0
  && psql('SHOW shared_preload_libraries').includes('pg_stat_statements');
if (suivi) psql('CREATE EXTENSION IF NOT EXISTS pg_stat_statements; SELECT pg_stat_statements_reset();');

const PAUSE_MS = Number(values.pause) * 1000;
const mesures = new Map();
const erreurs = [];
let mesurees = false;
/** Fait un appel et range sa durée ; `admis` : refus attendus (deux personnes sur le même dossier). */
async function mesurer(nom, sorte, qui, methode, chemin, corps, admis = []) {
  if (PAUSE_MS) await new Promise((suite) => { setTimeout(suite, PAUSE_MS * (0.5 + Math.random())); });
  const debut = performance.now();
  const r = await appeler(qui, methode, chemin, corps);
  const duree = performance.now() - debut;
  if (r.statut >= 300 && !admis.includes(r.statut)) {
    erreurs.push(`${qui} ${methode} ${chemin} : ${r.statut} ${r.texte.slice(0, 300)}`);
    throw new Error(erreurs.at(-1));
  }
  if (mesurees) {
    if (!mesures.has(nom)) mesures.set(nom, { sorte, durees: [] });
    mesures.get(nom).durees.push(duree);
  }
  return r.corps;
}
async function ensemble(dureeS) {
  const fin = performance.now() + dureeS * 1000;
  await Promise.all(PERSONNES.map(async ([login, parcours]) => {
    while (performance.now() < fin) {
      try { await parcours(mesurer, login); } catch (e) { if (!erreurs.includes(e.message)) erreurs.push(e.message); if (erreurs.length > 20) return; }
    }
  }));
}

etape(`${PERSONNES.length} personnes en même temps, ${PAUSE_MS ? `${values.pause} s de pause en moyenne avant chaque appel` : 'sans temps de réflexion'} : 10 s de chauffe, puis ${values.duree} s mesurées`);
await ensemble(10);
if (suivi) psql('SELECT pg_stat_statements_reset();');
mesurees = true;
const debutMesure = performance.now();
await ensemble(Number(values.duree));
const dureeMesure = secondes(debutMesure);
const requetes = suivi ? json(`SELECT calls, round(total_exec_time) AS total_ms, round(mean_exec_time::numeric, 1) AS moyenne_ms, left(regexp_replace(query, '\\s+', ' ', 'g'), 600) AS sql
  FROM pg_stat_statements s JOIN pg_database d ON d.oid = s.dbid WHERE d.datname = '${BASE}' ORDER BY total_exec_time DESC LIMIT 15`) : null;
const nbRequetes = suivi ? Number(psql(`SELECT sum(calls) FROM pg_stat_statements s JOIN pg_database d ON d.oid = s.dbid WHERE d.datname = '${BASE}' AND query ~ '^(SELECT|INSERT|UPDATE|DELETE|WITH)'`)) : null;
await application.arreter();

// --- Rapport ---------------------------------------------------------------------------------------

const rang = (tries, p) => tries[Math.min(tries.length - 1, Math.ceil(tries.length * p) - 1)];
const lignes = [...mesures].map(([nom, { sorte, durees }]) => {
  const tries = durees.toSorted((a, b) => a - b);
  const l = { nom, sorte, appels: tries.length, p50: Math.round(rang(tries, 0.5)), p95: Math.round(rang(tries, 0.95)), max: Math.round(tries.at(-1)) };
  return { ...l, tient: l.p95 <= SEUILS[sorte].p95 && l.max <= SEUILS[sorte].max };
}).sort((a, b) => b.p95 - a.p95);
const appels = lignes.reduce((n, l) => n + l.appels, 0);
const demandesCreees = mesures.get('créer une demande')?.durees.length ?? 0;
const journal = readFileSync(application.journal, 'utf8');
const erreursJournal = journal.split('\n').filter((l) => /"level":\s*"ERROR"|\bERROR\b/.test(l)).length;

const verdicts = [
  ...lignes.filter((l) => !l.tient).map((l) => `« ${l.nom} » : p95 ${l.p95} ms (seuil ${SEUILS[l.sorte].p95}), max ${l.max} ms (seuil ${SEUILS[l.sorte].max})`),
  ...(erreurs.length > SEUILS_GENERAUX.erreurs ? [`${erreurs.length} erreur(s), dont : ${erreurs[0]}`] : []),
  ...(erreursJournal ? [`${erreursJournal} erreur(s) au journal du serveur (${application.journal})`] : []),
  ...(demarrageMs > SEUILS_GENERAUX.demarrageMs ? [`démarrage en ${demarrageMs} ms (seuil ${SEUILS_GENERAUX.demarrageMs})`] : []),
];
const rapport = {
  format: 'defar-charge/1', projet: NOM, journal: !values['sans-journal'], le: new Date().toISOString(), cible: CIBLE, annees, agents: Number(values.agents), machine: { processeurs: cpus().length, modele: cpus()[0]?.model, memoireGo: Math.round(totalmem() / 2 ** 30) },
  base: { taille: tailleBase, volumes }, demarrageMs, dureeS: Math.round(dureeMesure), pauseS: Number(values.pause), appels, appelsParSeconde: Math.round(appels / dureeMesure),
  demandesParHeure: Math.round(demandesCreees / dureeMesure * 3600), requetesParAppel: nbRequetes && Math.round(nbRequetes / appels * 10) / 10,
  seuils: { ...SEUILS, ...SEUILS_GENERAUX }, mesures: lignes, requetes, ecarts: verdicts,
};
if (values.rapport) writeFileSync(values.rapport, `${JSON.stringify(rapport, null, 2)}\n`);
console.log(`\n${'opération'.padEnd(34)} appels    p50    p95    max  (ms)`);
for (const l of lignes) console.log(`${l.tient ? '✔' : '✘'} ${l.nom.padEnd(32)} ${[l.appels, l.p50, l.p95, l.max].map((n) => String(n).padStart(6)).join(' ')}`);
console.log(`\n${appels} appels en ${rapport.dureeS} s (${rapport.appelsParSeconde}/s), ${rapport.demandesParHeure} demandes créées à l'heure${nbRequetes ? `, ${rapport.requetesParAppel} requêtes SQL par appel` : ''}`);
if (verdicts.length) {
  console.error(`\n✘ La cible n'est pas tenue :\n  - ${verdicts.join('\n  - ')}`);
  process.exit(1);
}
console.log(`\n✔ La cible est tenue : ${CIBLE.personnes} personnes en même temps, ${CIBLE.demandesParAn} demandes par an, ${annees} an(s) de données.`);
