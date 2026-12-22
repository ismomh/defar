#!/usr/bin/env node
// Migrations de bout en bout avec un renommage accepté : copie gestion-salles dans un dossier temporaire, la
// fabrique cinq fois pour la cible spring-react (sans construire) en faisant évoluer le modèle, et applique les
// migrations écrites à une base neuve. Sort en erreur au premier écart.
//
//   node cibles/spring-react/outils/renommages-bout-en-bout.mjs [--sans-base] [--garder]
//
//   V1  modèle de départ
//   V2  attribut Salle.remarque ajouté                          → ADD COLUMN "remarque"
//   V3  remarque renommé note par une proposition acceptée      → RENAME COLUMN "remarque" TO "note", valeurs gardées
//       et état SOUMISE renommé DEPOSEE                        → UPDATE du statut, contrainte des codes refaite
//   V4  note retiré, nouvel attribut remarque (autre sens)      → ADD COLUMN "remarque", aucun renommage rejoué,
//                                                                  une décision « À DÉCIDER » (note), tranchée ici
//                                                                  comme le ferait l'analyste : colonne gardée
//   V5  remarque retiré, note de retour (sans rapport)          → pas de RENAME (la trace de V3 est consommée),
//                                                                  une seule décision, sur remarque, dans V5 ;
//                                                                  --strict sort 3
//
// Puis, sur un projet neuf, une mise à jour décidée par l'analyste (npm run mettre-a-jour, docs/conception-mise-a-jour.md, M6) :
// ses réponses sont traduites dans la migration de la version préparée, refaite tant qu'elle n'est pas en service.
//
// La base (défaut : grappe locale, outils/postgres-local.sh) reçoit V1 à V4 par psql, une transaction par fichier
// (psql -1). Avant d'appliquer un fichier, le script vérifie qu'il ne porte plus de marque « À DÉCIDER » (la règle
// du callback Flyway DecisionsEnAttente, même expression que decisionsEnAttente de cible.js) : V4 n'est appliquée
// qu'une fois tranchée. Une ligne écrite après V2 doit garder sa valeur sous « note » après V3, et après V4 (colonne
// gardée). V5 n'est pas appliquée : le refus d'une migration non tranchée est éprouvé par MigrationTest.
// --sans-base : fabrications seules ; --garder : laisse le dossier temporaire et la base pour les examiner.
// Réglages : DEFAR_PG_BIN (dossier de psql, createdb, dropdb), DEFAR_PG_PORT, DEFAR_PG_UTILISATEUR.
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const OUTILS = dirname(fileURLToPath(import.meta.url));
const RACINE = resolve(OUTILS, '../../..');
const CATALOGUE = join(RACINE, 'examples/catalogue');
const FABRIQUER = join(RACINE, 'cibles/spring-react/fabriquer.js');
const METTRE_A_JOUR = join(RACINE, 'bin/mettre-a-jour.js');
const { decisionsEnAttente } = await import(join(RACINE, 'cibles/spring-react/cible.js'));

const { values } = parseArgs({
  options: {
    'sans-base': { type: 'boolean', default: false },
    garder: { type: 'boolean', default: false },
  },
});

const PG_BIN = process.env.DEFAR_PG_BIN ?? '/usr/lib/postgresql/16/bin';
const PG_PORT = process.env.DEFAR_PG_PORT ?? '55432';
const PG_UTILISATEUR = process.env.DEFAR_PG_UTILISATEUR ?? 'defar';
const PG_CONNEXION = ['-h', '127.0.0.1', '-p', PG_PORT, '-U', PG_UTILISATEUR];
const BASE = 'defar_renommages_bout_en_bout';
const avecBase = !values['sans-base'];

let controles = 0;
class Ecart extends Error {}
function verifier(condition, message, detail) {
  if (!condition) throw new Ecart(`${message}${detail === undefined ? '' : ` — obtenu : ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
  controles += 1;
  console.log(`  ✔ ${message}`);
}
const etape = (texte) => console.log(`▸ ${texte}`);

const dossier = mkdtempSync(join(tmpdir(), 'defar-renommages-'));
const projet = join(dossier, 'projet');
const sortie = join(dossier, 'sortie');
const domaine = join(projet, 'modules/reservations/domain.json');

function modifierSalle(changer) {
  const document = JSON.parse(readFileSync(domaine, 'utf8'));
  changer(document.entities.Salle.attributes);
  writeFileSync(domaine, `${JSON.stringify(document, null, 2)}\n`);
}

/** Fabrication pour spring-react, sans construire : { code, texte } (sortie standard et d'erreur mêlées). */
function fabriquer(...options) {
  try {
    const texte = execFileSync(process.execPath, [FABRIQUER, projet, '-c', CATALOGUE, '--sortie', sortie, ...options],
      { cwd: dossier, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { code: 0, texte };
  } catch (erreur) {
    if (erreur.status == null) throw erreur;
    return { code: erreur.status, texte: `${erreur.stdout ?? ''}${erreur.stderr ?? ''}` };
  }
}

/** Fichier SQL de la migration V<n> (nom et texte) ; null s'il n'existe pas. */
function migration(n) {
  const nom = readdirSync(join(sortie, 'migrations')).find((f) => f.startsWith(`V${n}__`) && f.endsWith('.sql'));
  return nom ? { nom, chemin: join(sortie, 'migrations', nom), sql: readFileSync(join(sortie, 'migrations', nom), 'utf8') } : null;
}

function fabriquerVersion(n, ...options) {
  const resultat = fabriquer(...options);
  for (const ligne of resultat.texte.trim().split('\n')) console.log(`    ${ligne}`);
  const fichier = migration(n);
  verifier(fichier !== null, `V${n} écrite (${fichier?.nom ?? 'absente'})`, readdirSync(join(sortie, 'migrations')));
  return { ...resultat, ...fichier };
}

const pg = (outil, args, options = {}) => execFileSync(join(PG_BIN, outil), [...PG_CONNEXION, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options });
const requete = (sql) => pg('psql', ['-d', BASE, '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql]).trim();
const colonnesSalle = () => requete("SELECT string_agg(column_name, ',' ORDER BY column_name) FROM information_schema.columns WHERE table_name = 'reservations_salle'").split(',');
/** Décisions en attente de tout l'historique des migrations (« V<n>__… : raison »), comme la fabrication les relève. */
const enAttente = () => decisionsEnAttente(join(sortie, 'migrations'));
/** Tranche une migration comme l'analyste : chaque marque devient « -- DÉCIDÉ (<choix>) : … », sans rien décommenter. */
function trancher(fichier, choix) {
  writeFileSync(fichier.chemin, fichier.sql.replace(/^-- À DÉCIDER :/gm, `-- DÉCIDÉ (${choix}) :`));
  return { ...fichier, sql: readFileSync(fichier.chemin, 'utf8') };
}
function appliquer(fichier) {
  if (!avecBase) return;
  // Règle du callback Flyway (DecisionsEnAttente) : une migration non tranchée n'est jamais appliquée.
  const restantes = enAttente().filter((d) => d.startsWith(`${fichier.nom} :`));
  verifier(restantes.length === 0, `${fichier.nom} tranchée (aucune marque « À DÉCIDER »), comme l'exige le callback Flyway`, restantes);
  pg('psql', ['-d', BASE, '-q', '-1', '-v', 'ON_ERROR_STOP=1', '-f', fichier.chemin]);
  verifier(true, `${fichier.nom} appliquée à la base neuve (une transaction)`);
}
function supprimerBase() {
  pg('dropdb', ['--if-exists', BASE]);
}

function projetNeuf() {
  etape(`Projet copié dans ${projet}`);
  for (const d of [projet, sortie]) rmSync(d, { recursive: true, force: true });
  cpSync(join(RACINE, 'examples/gestion-salles'), projet, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  if (avecBase) {
    supprimerBase();
    pg('createdb', ['-E', 'UTF8', '--locale=C.UTF-8', '-T', 'template0', BASE]);
    console.log(`  base neuve « ${BASE} » (127.0.0.1:${PG_PORT})`);
  }
}

async function parcours() {
  projetNeuf();

  etape('V1 : modèle de départ');
  const v1 = fabriquerVersion(1);
  verifier(v1.code === 0 && /^V1__initiale\.sql$/.test(v1.nom), 'V1 est la migration initiale, fabrication sortie 0', v1.code);
  appliquer(v1);

  etape('V2 : attribut Salle.remarque ajouté');
  modifierSalle((a) => { a.remarque = { type: 'text' }; });
  const v2 = fabriquerVersion(2);
  verifier(v2.code === 0 && /ADD COLUMN "remarque"/.test(v2.sql), 'V2 : ADD COLUMN "remarque"', v2.sql);
  appliquer(v2);
  if (avecBase) requete("INSERT INTO reservations_salle (id, nom, remarque) VALUES (gen_random_uuid(), 'Salle témoin', 'valeur gardée')");
  if (avecBase) requete("INSERT INTO reservations_reservation (id, objet, statut) VALUES (gen_random_uuid(), 'Réservation témoin', 'SOUMISE')");

  etape('V3 : remarque renommé note par une proposition acceptée (registre des propositions du projet)');
  const { ouvrirSession } = await import(join(RACINE, 'src/assistant/outils.js'));
  const session = ouvrirSession(projet, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  const proposition = await session.proposer({
    demande: 'Appeler la remarque « note »',
    perimetre: [{ module: 'reservations' }],
    operations: [{ op: 'renommer', module: 'reservations', genre: 'membre', entite: 'Salle', ancien: 'remarque', nouveau: 'note', pourquoi: 'demande du métier' },
      { op: 'renommer', module: 'reservations', genre: 'code', enumeration: 'StatutReservation', ancien: 'SOUMISE', nouveau: 'DEPOSEE', pourquoi: 'demande du métier' }],
  });
  await session.accepter(proposition.id);
  verifier(JSON.parse(readFileSync(domaine, 'utf8')).entities.Salle.attributes.note !== undefined, `proposition ${proposition.id} acceptée : Salle.note dans le domaine`);
  const v3 = fabriquerVersion(3);
  verifier(v3.code === 0 && /ALTER TABLE "reservations_salle" RENAME COLUMN "remarque" TO "note";/.test(v3.sql), 'V3 : RENAME COLUMN "remarque" TO "note"', v3.sql);
  verifier(!/DROP COLUMN|À DÉCIDER :/.test(v3.sql), 'V3 : ni suppression ni décision en attente', v3.sql);
  verifier(/UPDATE "reservations_reservation" SET "statut" = CASE "statut" WHEN 'SOUMISE' THEN 'DEPOSEE'/.test(v3.sql), 'V3 : les réservations SOUMISE passent à DEPOSEE', v3.sql);
  verifier(/renommage tracé/.test(v3.texte), 'la fabrication de V3 affiche le renommage tracé', v3.texte);
  appliquer(v3);
  if (avecBase) {
    const colonnes = colonnesSalle();
    verifier(colonnes.includes('note') && !colonnes.includes('remarque'), 'base : colonne « note », plus de « remarque »', colonnes);
    verifier(requete("SELECT note FROM reservations_salle WHERE nom = 'Salle témoin'") === 'valeur gardée', 'base : la valeur écrite sous « remarque » est gardée sous « note »');
    verifier(requete("SELECT statut FROM reservations_reservation WHERE objet = 'Réservation témoin'") === 'DEPOSEE', 'base : la réservation soumise est à l\'état renommé');
  }

  etape('V4 : note retiré, nouvel attribut remarque (autre sens)');
  modifierSalle((a) => { delete a.note; a.remarque = { type: 'text', label: 'Remarque (autre sens)' }; });
  const v4 = fabriquerVersion(4);
  verifier(v4.code === 0 && /ADD COLUMN "remarque"/.test(v4.sql), 'V4 : ADD COLUMN "remarque"', v4.sql);
  verifier(!/RENAME|renommage tracé|DEPOSEE/.test(v4.sql), 'V4 : aucun renommage rejoué (trace de V3 consommée)', v4.sql);
  const decisionsV4 = enAttente();
  verifier(decisionsV4.length === 1 && decisionsV4[0].startsWith(`${v4.nom} : `) && /« reservations_salle\.note »/.test(decisionsV4[0]),
    'V4 : exactement une décision en attente, sur la colonne « note »', decisionsV4);
  const v4Tranchee = trancher(v4, 'garder la colonne');
  verifier(enAttente().length === 0, 'V4 tranchée (colonne « note » gardée) : plus aucune décision en attente dans l\'historique', enAttente());
  appliquer(v4Tranchee);
  if (avecBase) {
    verifier(requete("SELECT coalesce(remarque, '∅') || '|' || note FROM reservations_salle WHERE nom = 'Salle témoin'") === '∅|valeur gardée',
      'base : « remarque » neuve et vide, « note » garde sa valeur (colonne retirée du modèle, gardée par la décision)');
  }

  etape('V5 : remarque retiré, note de retour (sans rapport), --strict');
  modifierSalle((a) => { delete a.remarque; a.note = { type: 'text', label: 'Note (sans rapport)' }; });
  const v5 = fabriquerVersion(5, '--strict');
  verifier(!/RENAME/.test(v5.sql), 'V5 : pas de RENAME (le renommage de V3 n\'est pas rejoué)', v5.sql);
  verifier(/^-- À DÉCIDER :[^\n]*remarque/m.test(v5.sql), 'V5 : « À DÉCIDER » sur la colonne « remarque »', v5.sql);
  const decisionsV5 = enAttente();
  verifier(decisionsV5.length === 1 && decisionsV5[0].startsWith(`${v5.nom} : `) && /« reservations_salle\.remarque »/.test(decisionsV5[0]),
    'V5 : la seule décision en attente de l\'historique est la sienne, sur « remarque »', decisionsV5);
  verifier(v5.code === 3, '--strict : sortie 3 (décision en attente, rien de construit)', v5.code);
  verifier(/^ *À DÉCIDER : V5__[^\n]*remarque/m.test(v5.texte) && !/À DÉCIDER : V[1-4]__/.test(v5.texte)
    && /\b1 décision\(s\) « À DÉCIDER » en attente[^\n]*rien n'est construit \(--strict\)/.test(v5.texte),
  '--strict : le refus nomme V5 et compte une décision', v5.texte);
}

const mettreAJour = (...options) => execFileSync(process.execPath, [METTRE_A_JOUR, projet, ...options], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const passerEn = (version) => {
  const fichier = join(projet, 'app.json');
  writeFileSync(fichier, JSON.stringify({ ...JSON.parse(readFileSync(fichier, 'utf8')), version }, null, 2));
};

function parcoursDecide() {
  projetNeuf();
  etape('Version en service, avec un champ « étage » en texte et un plan');
  modifierSalle((a) => { a.etage = { type: 'text', label: 'Étage' }; a.plan = { type: 'text', label: 'Plan' }; });
  passerEn('1.0.0');
  mettreAJour('--preparer', '-c', CATALOGUE);
  appliquer(fabriquerVersion(1));
  mettreAJour('--en-service', '1.0.0');
  if (avecBase) {
    requete("INSERT INTO reservations_salle (id, nom, etage, plan) VALUES (gen_random_uuid(), 'Salle témoin', '2', 'croquis')");
    requete("INSERT INTO defar_approbation (id, entite, enregistrement, workflow, transition, circuit, statut, ouverte_le, etapes) VALUES (gen_random_uuid(), 'reservations:Reservation', "
      + "gen_random_uuid(), 'reservations:reserver-salle/workflow', 'valider', 'circuit-validation', 'open', now(), '[]')");
  }

  etape('Version suivante : étage devient un nombre, plan est retiré, un visa s\'ajoute ; aucune réponse');
  const cycle = join(projet, 'modules', 'reservations', 'features', 'reserver-salle', 'workflow.json');
  const w = JSON.parse(readFileSync(cycle, 'utf8'));
  Object.values(w.approvals)[0].steps.unshift({ label: 'Sécurité', approver: { role: 'gestionnaire' } });
  writeFileSync(cycle, `${JSON.stringify(w, null, 2)}\n`);
  modifierSalle((a) => { a.etage = { type: 'integer', label: 'Étage' }; delete a.plan; });
  passerEn('1.1.0');
  const plan = mettreAJour('--preparer', '-c', CATALOGUE);
  verifier(/À décider \(3 sans réponse sur 3\)/.test(plan), 'trois questions posées', plan);
  verifier(fabriquerVersion(2, '--strict').code === 3 && enAttente().length === 3, 'sans réponse, la migration attend trois décisions', enAttente());

  etape('L\'analyste répond : la même migration est refaite');
  const numero = (motif) => Number(new RegExp(`^ +(\\d+)\\. .*${motif}`, 'm').exec(plan)[1]);
  mettreAJour('--decider', `${numero('Étage')}=convert`, '--par', 'Awa Exemple');
  mettreAJour('--decider', `${numero('Plan')}=delete`, '--par', 'Awa Exemple', '--perte-confirmee');
  mettreAJour('--decider', `${numero('Le circuit')}=finish`, '--par', 'Awa Exemple');
  const v2 = fabriquerVersion(2, '--strict');
  verifier(v2.code === 0 && enAttente().length === 0, 'V2 refaite, plus rien à décider', enAttente());
  verifier(migration(3) === null, 'aucune V3 : la version préparée n\'a qu\'une migration');
  appliquer(v2);
  if (avecBase) {
    verifier(requete("SELECT etage + 1 FROM reservations_salle WHERE nom = 'Salle témoin'") === '3', 'base : « 2 » est devenu un nombre');
    verifier(!colonnesSalle().includes('plan'), 'base : la colonne « plan » est supprimée', colonnesSalle());
    verifier(requete('SELECT definition FROM defar_approbation') === '1.0.0', 'base : la demande en cours suit le circuit de la 1.0.0');
  }

  etape('Une migration complétée à la main n\'est jamais effacée');
  writeFileSync(v2.chemin, `${v2.sql}-- ajout d'un développeur\n`);
  mettreAJour('--decider', `${numero('Plan')}=keep`, '--par', 'Awa Exemple');
  const refus = fabriquer();
  verifier(refus.code === 1 && /complétée à la main/.test(refus.texte), 'la fabrication s\'arrête et le dit', refus.texte);
  verifier(readFileSync(v2.chemin, 'utf8').endsWith("-- ajout d'un développeur\n"), 'le fichier est intact');
}

let code = 0;
const debut = performance.now();
try {
  await parcours();
  parcoursDecide();
  console.log(`\n✔ Migrations de bout en bout réussies : ${controles} contrôles en ${((performance.now() - debut) / 1000).toFixed(1)} s.`);
} catch (erreur) {
  code = 1;
  console.error(`\n✘ ${erreur instanceof Ecart ? 'Écart' : 'Erreur'} : ${erreur.message}`);
  if (!(erreur instanceof Ecart)) console.error(erreur.stack);
  console.error(`  (${controles} contrôle(s) passé(s) avant)`);
}
if (values.garder) {
  console.log(`Dossier gardé : ${dossier}${avecBase ? ` ; base gardée : ${BASE}` : ''}`);
} else {
  rmSync(dossier, { recursive: true, force: true });
  if (avecBase) {
    try { supprimerBase(); } catch (erreur) { console.error(`base « ${BASE} » non supprimée : ${erreur.message}`); code = code || 1; }
  }
}
process.exit(code);
