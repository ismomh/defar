// Reprise de données dans le moteur de référence (docs/conception-reprise.md, sections 0.2, 0.5, 7, 8, 9 et 17) :
// contrôle à blanc, application tout ou rien, existant, états, circuits, compteurs, journal et confidentialité, sur le
// projet d'épreuve fictif examples/epreuve-reprise.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { MARQUES } from '../src/execution/reprise.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const projetDeBase = await chargerProjet(join(racine, 'examples/epreuve-reprise'), { catalogue: join(racine, 'examples/catalogue') });
assert.equal(verifierProjet(projetDeBase).valide, true);

const R = '/api/imports/fournitures/demandes';
const D = 'fournitures:Demande';
const ENTETE = 'N° registre;Référence;Objet;Date de la demande;Date du besoin;Demandeur (matricule);Catégorie;Montant estimé;Urgent;Statut;Motif du refus';
const L1 = 'R-001;DF-2026-0101;Chaises pliantes;12/03/2026;15/03/2026;A001;BUREAU;1 250,50;Oui;Validée;';
const L2 = 'R-002;;Écran large;02/05/2026;20/05/2026;A003;INFO;300;Non;Refusée;Budget épuisé';
const L3 = 'R-003;;Toner noir;03/06/2026;20/06/2026;A001;INFO;;Non;En attente;';

/** Fichier CSV en UTF-8 tel que le reçoit la route (champ file décodé en base64). */
const fichier = (...lignes) => ({ content: Buffer.from(`${[ENTETE, ...lignes].join('\r\n')}\r\n`, 'utf8').toString('base64') });

function demarrer({ modele: muterModele = () => {}, donnees = [], importClosed = false } = {}) {
  const { modele, essai, ressources } = resoudreProjet(structuredClone(projetDeBase));
  muterModele(modele);
  const moteur = creerMoteur(modele, { essai, ressources });
  moteur.reinitialiser({ donnees, importClosed });
  const api = creerApi(moteur);
  const appel = (persona, methode, chemin, corps = null, requete = {}) => api.traiter({ methode, chemin, corps, requete, identifiant: persona });
  const controler = (corps, persona = 'mariama') => appel(persona, 'POST', `${R}/check`, corps);
  const appliquer = (lot, corps, persona = 'mariama', plan = lot.plan.sha256) => appel(persona, 'POST', `${R}/runs/${lot.id}/apply`, { ...corps, plan });
  const demandes = () => moteur.magasin.tous(D).filter((x) => !x._deleted);
  const parAncien = (n) => demandes().find((x) => x.numeroAncien === n);
  return { moteur, appel, controler, appliquer, demandes, parAncien };
}

/** Contrôle puis application d'un fichier sans refus. */
function reprendre(env, corps) {
  const c = env.controler(corps);
  assert.equal(c.status, 201, JSON.stringify(c.corps));
  assert.equal(c.corps.counts.rejected, 0, JSON.stringify(c.corps.items));
  const a = env.appliquer(c.corps, corps);
  assert.equal(a.status, 200, JSON.stringify(a.corps));
  return a.corps;
}

const codes = (lot) => lot.items.flatMap((i) => (i.errors ?? []).map((e) => `${i.line}:${e.code}`));

describe('reprise de données (moteur de référence)', () => {
  test('le contrôle à blanc n\'écrit rien, compteurs compris, et journalise le lot', () => {
    const env = demarrer();
    const avant = env.demandes().length;
    const compteurs = JSON.stringify([...env.moteur.magasin.compteurs]);
    const c = env.controler(fichier(L1, L2, L3));
    assert.equal(c.status, 201);
    assert.deepEqual(c.corps.counts, { created: 3, updated: 0, unchanged: 0, rejected: 0, warnings: 0 });
    assert.equal(c.corps.status, 'checked');
    assert.equal(env.demandes().length, avant);
    assert.equal(JSON.stringify([...env.moteur.magasin.compteurs]), compteurs);
    assert.equal(env.moteur.magasin.tous(MARQUES).length, 0);
    assert.equal(env.moteur.magasin.tous('_history').length, 0);
    assert.equal(env.moteur.magasin.tous('_approvals').length, 0);
    const lu = env.appel('mariama', 'GET', `${R}/runs/${c.corps.id}`, null, { outcome: 'all' });
    assert.equal(lu.status, 200);
    assert.equal(lu.corps.items.length, 3);
  });

  test('l\'application écrit tout, sans effet, avec la marque, l\'audit, l\'historique et les compteurs', () => {
    const env = demarrer();
    const lot = reprendre(env, fichier(L1, L2, L3));
    assert.equal(lot.status, 'applied');
    assert.deepEqual(lot.counts, { created: 3, updated: 0, unchanged: 0, rejected: 0, warnings: 0 });
    const chaises = env.parAncien('R-001');
    assert.equal(chaises.numero, 'DF-2026-0101');
    assert.equal(chaises.statut, 'VALIDEE');
    assert.equal(chaises.origine, 'ANCIEN_REGISTRE');
    assert.equal(chaises.montant, 1250.5);
    assert.equal(chaises.urgent, true);
    // Référence vide : attribuée à la création, après les numéros du jeu d'essai ; compteur 2026 porté à 101.
    assert.equal(env.parAncien('R-002').numero, 'DF-2027-0004');
    assert.equal(env.moteur.magasin.compteurs.get('fournitures:Demande.numero|2026'), 101);
    // Aucun événement, aucune notification.
    assert.equal(env.moteur.magasin.tous('_events').length, 0);
    assert.equal(env.moteur.magasin.tous('_notifications').length, 0);
    const fiche = env.appel('ibrahima', 'GET', `/api/data/fournitures/Demande/${chaises.id}`).corps;
    assert.equal(fiche._import.outcome, 'created');
    assert.equal(fiche._import.run, lot.id);
    assert.equal(fiche._import.by.login, 'A005');
    assert.equal(fiche._audit.createdBy.login, 'A005');
    const histoire = env.appel('ibrahima', 'GET', `/api/data/fournitures/Demande/${chaises.id}/_history`).corps.items;
    assert.deepEqual(histoire.map((h) => [h.kind, h.source, h.to, h.by.login, h.import]), [['created', 'import', 'VALIDEE', 'A005', 'fournitures:demandes']]);
    // La marque n'est pas servie dans les listes.
    const liste = env.appel('ibrahima', 'GET', '/api/data/fournitures/Demande').corps.items;
    assert.ok(liste.every((x) => !('_import' in x)));
    // Journal : contrôle et application, même lot.
    assert.deepEqual(env.appel('mariama', 'GET', `${R}/runs`).corps.items.map((x) => x.status), ['applied']);
  });

  test('un circuit s\'ouvre avec l\'auteur déclaré écarté, l\'opérateur comme ouvreur', () => {
    const env = demarrer();
    reprendre(env, fichier(L3));
    const [a] = env.moteur.magasin.tous('_approvals');
    assert.equal(a.openedBy, 'A005');
    assert.equal(a.declaredAuthor, 'A001');
    assert.equal(a.source, 'import');
    assert.ok(!a.steps[0].approvers.includes('A001'));
    assert.ok(a.steps[0].approvers.length > 0);
  });

  test('circuit sans approbateur : l\'auteur déclaré est le seul chef possible', () => {
    const env = demarrer();
    // Ibrahima (DG) est le seul valideur qui couvre sa propre structure : écarté comme auteur, personne ne reste.
    const c = env.controler(fichier('R-010;;Bureau;03/06/2026;20/06/2026;A004;BUREAU;;Non;En attente;'));
    assert.deepEqual(codes(c.corps), ['2:circuit-sans-approbateur']);
    for (const onNoApprover of ['skip', 'block']) {
      const autre = demarrer({ modele: (m) => { m.workflows[0].approvals.chef.onNoApprover = onNoApprover; } });
      assert.deepEqual(codes(autre.controler(fichier('R-010;;Bureau;03/06/2026;20/06/2026;A004;BUREAU;;Non;En attente;')).corps), ['2:circuit-sans-approbateur']);
    }
  });

  test('second passage : tout inchangé, versions inchangées', () => {
    const env = demarrer();
    reprendre(env, fichier(L1, L2, L3));
    const versions = env.demandes().map((x) => x._version);
    const lot = reprendre(env, fichier(L1, L2, L3));
    assert.deepEqual(lot.counts, { created: 0, updated: 0, unchanged: 3, rejected: 0, warnings: 0 });
    assert.deepEqual(env.demandes().map((x) => x._version), versions);
  });

  test('existant : existe, modifie-depuis, etat-clos, et correction avec correctClosed', () => {
    const env = demarrer();
    reprendre(env, fichier(L1));
    const change = 'R-001;DF-2026-0101;Chaises empilables;12/03/2026;15/03/2026;A001;BUREAU;1 250,50;Oui;Validée;';
    // Validée : état clos, sans correctClosed.
    assert.deepEqual(codes(env.controler(fichier(change)).corps), ['2:etat-clos']);
    // État différent d'un existant.
    assert.deepEqual(codes(env.controler(fichier(L1.replace('Validée', 'Refusée'))).corps), ['2:etat-modifie']);
    // Modifié dans l'application depuis la reprise.
    const enr = env.parAncien('R-001');
    env.moteur.magasin.remplacer(D, { ...enr, _version: enr._version + 1 });
    assert.deepEqual(codes(env.controler(fichier(change)).corps), ['2:modifie-depuis']);
    // Saisi dans l'application, sans marque de la reprise.
    assert.equal(env.appel('awa', 'POST', '/api/data/fournitures/Demande', { numeroAncien: 'R-020', objet: 'Agrafeuse', dateBesoin: '2027-02-01', categorie: env.moteur.parCle('fournitures:CategorieFourniture', 'BUREAU').id }).status, 201);
    assert.deepEqual(codes(env.controler(fichier('R-020;;Agrafeuse;;01/02/2027;A001;INFO;;Non;Validée;')).corps), ['2:existe']);

    const corrige = demarrer({ modele: (m) => { m.imports['fournitures:demandes'].correctClosed = { reason: 'Erreurs de saisie, ticket EXPL-12' }; } });
    reprendre(corrige, fichier(L1));
    const lot = reprendre(corrige, fichier(change));
    assert.equal(lot.counts.updated, 1);
    assert.equal(corrige.parAncien('R-001').objet, 'Chaises empilables');
    assert.equal(corrige.parAncien('R-001').statut, 'VALIDEE');
    const ligne = corrige.appel('mariama', 'GET', `${R}/runs/${lot.id}`, null, { outcome: 'updated' }).corps.items[0];
    assert.equal(ligne.closedCorrection, true);
    assert.equal(corrige.appel('ibrahima', 'GET', `/api/data/fournitures/Demande/${corrige.parAncien('R-001').id}`).corps._import.outcome, 'corrected');
  });

  test('sans onExisting update, un existant différent est refusé (existe)', () => {
    const env = demarrer({ modele: (m) => { m.imports['fournitures:demandes'].onExisting = 'reject'; } });
    reprendre(env, fichier(L2));
    assert.deepEqual(codes(env.controler(fichier(L2.replace('Écran large', 'Écran'))).corps), ['2:existe']);
  });

  test('refus de ligne : doublon sur les deux lignes, état non admis, référence, unicité, conversion', () => {
    const env = demarrer();
    const c = env.controler(fichier(
      L1, L1.replace('Chaises pliantes', 'Autre'),
      'R-030;;Stylos;;20/06/2026;A001;BUREAU;;Non;BROUILLON;',
      'R-031;;Stylos;;20/06/2026;A001;INCONNUE;;Non;Validée;',
      'R-032;DF-2027-0001;Stylos;;20/06/2026;A001;BUREAU;;Non;Validée;',
      'R-033;;Stylos;;32/06/2026;A001;BUREAU;;Non;Validée;',
    )).corps;
    assert.deepEqual(codes(c), ['2:doublon', '3:doublon', '4:etat-non-admis', '5:reference', '6:unique', '7:conversion']);
    assert.equal(c.items.find((i) => i.line === 7).errors[0].column, 'Date du besoin');
  });

  test('exemption : notInPast de la date du besoin n\'est pas contrôlé (date passée reprise)', () => {
    const env = demarrer();
    assert.equal(env.controler(fichier(L1)).corps.counts.created, 1);
    const sans = demarrer({ modele: (m) => { delete m.imports['fournitures:demandes'].exempt; } });
    assert.deepEqual(codes(sans.controler(fichier(L1)).corps), ['2:notInPast']);
  });

  // Règle confirmée le 18 décembre 2026 (section 0.9) : l'exemption ne vaut que pour l'écriture par la reprise. Une
  // modification ordinaire de l'enregistrement repris rejuge les contrôles des membres qu'elle change.
  test('exemption limitée à la reprise : une modification ultérieure de la date rejuge notInPast, pas celle d\'un autre membre', () => {
    const env = demarrer();
    reprendre(env, fichier(L1));
    const avant = env.parAncien('R-001');
    assert.equal(avant.dateBesoin, '2026-03-15');
    const objet = env.moteur.valider(D, avant, { ...avant, objet: 'Chaises pliantes (lot de 10)' });
    assert.deepEqual(objet.map((e) => e.code), []);
    const date = env.moteur.valider(D, avant, { ...avant, dateBesoin: '2026-03-16' });
    assert.deepEqual(date.map((e) => [e.path, e.code]), [['dateBesoin', 'notInPast']]);
  });

  test('cloisonnement : structure vide refusée, sauf unscoped: allow (avertissement)', () => {
    const donnees = [{ entity: 'rh-socle:Agent', rows: [{ matricule: 'X999', nomComplet: 'Agent sans structure', email: 'x999@exemple.org' }] }];
    const ligne = 'R-040;;Stylos;;20/06/2026;X999;BUREAU;;Non;Validée;';
    const env = demarrer({ donnees });
    assert.deepEqual(codes(env.controler(fichier(ligne)).corps), ['2:hors-de-toute-portee']);
    const permis = demarrer({ donnees, modele: (m) => { m.imports['fournitures:demandes'].unscoped = 'allow'; } });
    const c = permis.controler(fichier(ligne)).corps;
    assert.equal(c.counts.created, 1);
    assert.equal(c.counts.warnings, 1);
  });

  test('la structure vient du fichier, jamais de l\'opérateur', () => {
    const env = demarrer();
    reprendre(env, fichier('R-050;;Cartons;;20/06/2026;M001;BUREAU;;Non;Validée;'));
    const agent = env.moteur.magasin.lire('rh-socle:Agent', env.parAncien('R-050').demandeur);
    assert.equal(agent.matricule, 'M001');
  });

  test('droits : sans la rubrique 403, membre en lecture seule 403 attribute-not-writable, fenêtre fermée 409', () => {
    const env = demarrer();
    assert.equal(env.controler(fichier(L1), 'awa').status, 403);
    assert.equal(env.appel('awa', 'GET', '/api/imports').corps.items.length, 0);
    const lecture = demarrer({ modele: (m) => { m.moduleRoles['fournitures:repreneur'].entities[D].attributes.motifRefus = 'read'; } });
    const r = lecture.controler(fichier(L1));
    assert.equal(r.status, 403);
    assert.equal(r.corps.code, 'attribute-not-writable');
    const ferme = demarrer({ importClosed: true });
    assert.equal(ferme.controler(fichier(L1)).corps.code, 'import-closed');
    assert.equal(ferme.appel('mariama', 'GET', `${R}/runs`).status, 200);
    assert.equal(ferme.appel('mariama', 'GET', '/api/imports').corps.window.open, false);
  });

  test('erreurs de lot et de corps : colonne absente 422, champ file absent 400, plus de 10 Mio 413', () => {
    const env = demarrer();
    const sansColonne = { content: Buffer.from('N° registre;Objet\r\nR-1;X\r\n').toString('base64') };
    const r = env.controler(sansColonne);
    assert.equal(r.status, 422);
    assert.equal(r.corps.code, 'colonne-absente');
    assert.equal(env.controler({}).status, 400);
    assert.equal(env.controler({ content: Buffer.alloc(10 * 1024 * 1024 + 1).toString('base64') }).status, 413);
  });

  test('application : refus dans l\'ordre (plan absent, autre opérateur, fichier changé, refus, plan différent, déjà appliqué)', () => {
    const env = demarrer({ modele: (m) => { m.moduleRoles['fournitures:repreneur'].imports.push('fournitures:demandes'); } });
    const corps = fichier(L1, L2);
    const lot = env.controler(corps).corps;
    assert.equal(env.appel('mariama', 'POST', `${R}/runs/${lot.id}/apply`, corps).status, 400);
    assert.equal(env.appel('mariama', 'POST', `${R}/runs/inconnu/apply`, { ...corps, plan: 'x' }).status, 404);
    assert.equal(env.appliquer(lot, fichier(L1), 'mariama').corps.code, 'import-file-changed');
    assert.equal(env.appliquer(lot, corps, 'mariama', 'autre').corps.code, 'import-plan-changed');
    const refuse = env.controler(fichier(L1, L1)).corps;
    assert.equal(env.appliquer(refuse, fichier(L1, L1)).corps.code, 'import-has-rejections');
    assert.equal(env.appliquer(lot, corps).status, 200);
    assert.equal(env.appliquer(lot, corps).corps.code, 'import-applied');
  });

  test('application par un autre opérateur : 403 import-not-yours', () => {
    const env = demarrer();
    // Un second opérateur : Ibrahima reçoit le rôle de reprise.
    env.moteur.annuaire.get('A004').roles.push('fournitures:repreneur');
    const corps = fichier(L1);
    const lot = env.controler(corps).corps;
    assert.equal(env.appliquer(lot, corps, 'ibrahima').corps.code, 'import-not-yours');
  });

  test('changement entre contrôle et application : 422 sur un refus, 409 sur un plan changé ; rien d\'écrit, lot rejected', () => {
    const env = demarrer();
    const corps = fichier(L1, L2);
    const lot = env.controler(corps).corps;
    // Une valeur unique prise entre-temps (même ancien numéro saisi dans l'application) : la ligne devient existe.
    env.appel('awa', 'POST', '/api/data/fournitures/Demande', { numeroAncien: 'R-002', objet: 'Saisie', dateBesoin: '2027-02-01', categorie: env.moteur.parCle('fournitures:CategorieFourniture', 'BUREAU').id });
    const avant = env.demandes().length;
    const r = env.appliquer(lot, corps);
    assert.equal(r.status, 422);
    assert.equal(r.corps.code, 'import-rejected');
    assert.deepEqual(r.corps.errors.map((i) => i.line), [3]);
    assert.equal(env.demandes().length, avant);
    assert.equal(env.appel('mariama', 'GET', `${R}/runs/${lot.id}`).corps.status, 'rejected');

    // Plan changé sans refus : la version d'un enregistrement inchangé a bougé.
    const autre = demarrer();
    reprendre(autre, fichier(L1));
    const second = autre.controler(fichier(L1)).corps;
    const enr = autre.parAncien('R-001');
    autre.moteur.magasin.remplacer(D, { ...enr, _version: enr._version + 1 });
    autre.moteur.magasin.remplacer(MARQUES, { ...autre.moteur.magasin.lire(MARQUES, `${D}|${enr.id}`), version: enr._version + 1 });
    const p = autre.appliquer(second, fichier(L1));
    assert.equal(p.status, 409);
    assert.equal(p.corps.code, 'import-plan-changed');
    assert.deepEqual(p.corps.errors, [{ line: 2, planned: 'unchanged', outcome: 'unchanged' }]);
  });

  test('aucune valeur de cellule dans le compte rendu ni dans le journal', () => {
    const env = demarrer();
    const lignes = [
      'R-090;DF-2027-0001;Fauteuil confidentiel;12/03/2026;99/99/2026;ZZ777;SECRETE;abc;Peut-être;Inconnu;Motif privé',
      'R-090;;Fauteuil confidentiel;12/03/2026;15/03/2026;A001;BUREAU;;Non;Validée;',
    ];
    const lot = env.controler(fichier(...lignes)).corps;
    assert.ok(lot.counts.rejected >= 1);
    const lu = JSON.stringify(env.appel('mariama', 'GET', `${R}/runs/${lot.id}`, null, { outcome: 'all' }).corps);
    const rapport = Buffer.from(env.appel('mariama', 'GET', `${R}/runs/${lot.id}/report`).corps, 'base64').toString('utf8');
    const valeurs = lignes.flatMap((l) => l.split(';')).filter((v) => v.length > 2 && !['Non', 'Oui'].includes(v));
    for (const v of new Set(valeurs)) {
      assert.ok(!lu.includes(v), `valeur « ${v} » dans le lot`);
      assert.ok(!rapport.includes(v), `valeur « ${v} » dans le compte rendu`);
    }
  });

  test('catégories en Windows-1252 : reprise de données de référence', () => {
    const env = demarrer();
    const octets = Buffer.from('Code;Libellé\r\nMOB;Mobilier de bureau\r\nENT;Entretien et hygiène\r\n', 'latin1');
    const corps = { content: octets.toString('base64') };
    const c = env.appel('mariama', 'POST', '/api/imports/fournitures/categories/check', corps).corps;
    assert.equal(c.counts.created, 2, JSON.stringify(c));
    const a = env.appel('mariama', 'POST', `/api/imports/fournitures/categories/runs/${c.id}/apply`, { ...corps, plan: c.plan.sha256 });
    assert.equal(a.status, 200);
    assert.equal(env.moteur.parCle('fournitures:CategorieFourniture', 'ENT').libelle, 'Entretien et hygiène');
    // Ordre indicatif : les demandes viennent après les agents et les catégories.
    const items = env.appel('mariama', 'GET', '/api/imports').corps.items;
    assert.deepEqual(items.find((x) => x.id === 'fournitures:demandes').after, ['fournitures:agents', 'fournitures:categories']);
    assert.equal(items.find((x) => x.id === 'fournitures:categories').lastApplied.run, c.id);
  });

  test('juge d\'unicité par index : même résultat que le parcours de la table', () => {
    const env = demarrer();
    const enr = { ...env.demandes()[0], id: 'nouveau', numero: env.demandes()[1].numero };
    const sans = env.moteur.valider(D, null, enr);
    const prises = { prise: (ref, noms, apres) => env.moteur.magasin.tous(ref).some((x) => !x._deleted && x.id !== apres.id && noms.every((n) => x[n] === apres[n])) };
    const avec = env.moteur.valider(D, null, enr, undefined, { unicite: prises });
    assert.deepEqual(avec.map((e) => [e.path, e.code]), sans.map((e) => [e.path, e.code]));
    assert.ok(sans.some((e) => e.code === 'unique'));
  });
});

describe('reprise sur les entités d\'une dépendance (rh-socle, exporté en write)', () => {
  const IMPORTS = new URL('../examples/epreuve-reprise/modules/fournitures/imports/', import.meta.url);
  const corpsDe = (nom) => ({ content: readFileSync(new URL(nom, IMPORTS)).toString('base64') });
  const passer = (env, reprise, nom, persona = 'ibrahima') => {
    const corps = corpsDe(nom);
    const c = env.appel(persona, 'POST', `/api/imports/fournitures/${reprise}/check`, corps);
    if (c.status !== 201 || c.corps.counts.rejected) return c;
    return env.appel(persona, 'POST', `/api/imports/fournitures/${reprise}/runs/${c.corps.id}/apply`, { ...corps, plan: c.corps.plan.sha256 });
  };

  test('structures, agents puis responsables : valeurs écrites dans l\'annuaire, marque et audit compris', () => {
    const env = demarrer();
    assert.equal(passer(env, 'structures', 'structures-essai.csv').status, 200);
    assert.equal(passer(env, 'agents', 'agents-essai.csv').status, 200);
    assert.equal(passer(env, 'structures', 'structures-essai-responsables.csv').status, 200);
    const [site, antenne] = ['SITE-A', 'ANT-A'].map((c) => env.moteur.parCle('rh-socle:Structure', c));
    const [khady, rokhaya] = ['N101', 'N103'].map((m) => env.moteur.parCle('rh-socle:Agent', m));
    assert.equal(antenne.parent, site.id);
    assert.equal(site.niveau, 'SITE');
    assert.equal(site.responsable, khady.id);
    assert.deepEqual([khady.structure, khady.fonction, khady.poste, khady.dateEmbauche, khady.datePriseService], [site.id, 'Cheffe de site', 'Direction du site', '2010-02-01', '2018-09-03']);
    assert.deepEqual([rokhaya.fonction, rokhaya.poste, rokhaya.datePriseService], ['Archiviste', null, null]);
  });

  test('une ligne qui attend une ligne refusée a une référence introuvable ; seules les lignes d\'une boucle sont en cycle', () => {
    const env = demarrer();
    const juger = (...lignes) => {
      const content = Buffer.from(['Code;Libellé;Niveau;Structure parente;Responsable', ...lignes].join('\r\n'), 'utf8').toString('base64');
      const { corps } = env.appel('ibrahima', 'POST', '/api/imports/fournitures/structures/check', { content });
      return corps.items.map((i) => [i.line, i.errors.map((e) => `${e.path}:${e.code}`)]);
    };
    // La parente est refusée pour son responsable inconnu : l'enfant, écrit avant elle, ne la trouve pas.
    assert.deepEqual(juger('X1;Enfant;;X2;', 'X2;Parente;;DG;INCONNU'), [[2, ['parent:reference']], [3, ['responsable:reference']]]);
    // Toutes les références introuvables d'une ligne sont signalées d'un coup.
    assert.deepEqual(juger('X1;Enfant;;INCONNUE;INCONNU'), [[2, ['parent:reference', 'responsable:reference']]]);
    // X1 et X2 se désignent l'une l'autre ; X0 dépend de la boucle sans en être.
    assert.deepEqual(juger('X0;Dépendante;;X1;', 'X1;Une;;X2;', 'X2;Deux;;X1;'), [[2, ['parent:reference']], [3, ['parent:cycle']], [4, ['parent:cycle']]]);
  });

  test('le droit vient des deux modules : la rubrique du rôle local sans l\'écriture de rh-socle est refusée, et l\'inverse', () => {
    const sansRhSocle = demarrer({ modele: (m) => { m.roles.administrateur.includes = m.roles.administrateur.includes.filter((r) => r !== 'rh-socle:administrateur'); } });
    const sansRubrique = demarrer({ modele: (m) => { m.roles.administrateur.includes = m.roles.administrateur.includes.filter((r) => r !== 'fournitures:repreneur-personnel'); } });
    for (const env of [sansRhSocle, sansRubrique]) {
      const r = passer(env, 'agents', 'agents-essai.csv');
      assert.equal(r.status, 403, JSON.stringify(r.corps));
    }
  });
});

describe('données du personnel de rh-socle', () => {
  test('un lecteur RH lit la fonction et le poste, jamais l\'adresse ni les dates', () => {
    const env = demarrer({ modele: (m) => { m.roles.agent.includes.push('rh-socle:lecteur'); } });
    const r = env.appel('awa', 'GET', '/api/data/rh-socle/Agent', null, { q: 'Fatou' });
    const fatou = r.corps.items[0];
    assert.equal(fatou.fonction, 'Cheffe de service');
    assert.ok(fatou.poste);
    for (const cache of ['email', 'dateEmbauche', 'datePriseService']) assert.equal(cache in fatou, false, cache);
  });
});

describe('reprise de données : ce que lit la page de reprise', () => {
  test('GET /api/imports : fenêtre avec motif, colonnes attendues et exemptions de chaque reprise', () => {
    const env = demarrer();
    const r = env.appel('mariama', 'GET', '/api/imports');
    assert.equal(r.status, 200);
    assert.deepEqual(r.corps.window, { open: true, until: null, reason: null });
    const demandes = r.corps.items.find((x) => x.id === 'fournitures:demandes');
    const date = demandes.columns.find((c) => c.header === 'Date du besoin');
    assert.deepEqual(date, { header: 'Date du besoin', member: 'dateBesoin', label: 'Date du besoin', type: 'date', required: true, dateFormat: 'DD/MM/YYYY' });
    assert.equal(demandes.columns.find((c) => c.header === 'Référence').required, false, 'une référence séquentielle vide reçoit un numéro');
    assert.deepEqual(demandes.exemptions, [{ kind: 'notInPast', member: 'dateBesoin', label: '« Date du besoin » peut être dans le passé' }]);
  });

  test('GET …/runs/{id} : comptes par colonne, filtre ?column=, enregistrement d\'une ligne refusée qui existait', () => {
    const env = demarrer();
    reprendre(env, fichier(L1, L2, L3));
    const autre = 'R-004;;Agrafeuse;04/06/2026;20/06/2026;A003;PAPIER;12;Non;Validée;';
    const c = env.controler(fichier(L1.replace('Chaises pliantes', 'Chaises'), L2, L3, autre)).corps;
    assert.equal(c.entity, D);
    assert.deepEqual(c.columns, { Catégorie: { errors: 1, warnings: 0 }, 'N° registre': { errors: 1, warnings: 0 } });
    const lu = env.appel('mariama', 'GET', `${R}/runs/${c.id}`, null, { column: 'Catégorie' }).corps;
    assert.deepEqual(lu.items.map((i) => i.line), [5]);
    assert.equal(lu.items[0].record, undefined, 'une création refusée n\'a pas d\'enregistrement');
    const existant = env.appel('mariama', 'GET', `${R}/runs/${c.id}`, null, { outcome: 'rejected' }).corps.items.find((i) => i.line === 2);
    assert.equal(existant.errors[0].code, 'etat-clos');
    assert.equal(existant.record, env.parAncien('R-001').id);
  });
});

describe('reprise de données : métadonnées et OpenAPI', () => {
  test('/api/meta/session porte imports ; OpenAPI décrit les reprises à qui en a une, _import à qui lit l\'entité', () => {
    const env = demarrer();
    assert.equal(env.appel('mariama', 'GET', '/api/meta/session').corps.imports, true);
    assert.equal(env.appel('awa', 'GET', '/api/meta/session').corps.imports, false);
    const operateur = env.appel('mariama', 'GET', '/api/openapi.json').corps;
    const agent = env.appel('awa', 'GET', '/api/openapi.json').corps;
    assert.ok(operateur.paths['/api/imports/{module}/{name}/check']);
    assert.ok(operateur.components.schemas.LotDeReprise);
    assert.equal(agent.paths['/api/imports'], undefined);
    assert.equal(agent.components.schemas.LotDeReprise, undefined);
    assert.ok(agent.components.schemas['fournitures.Demande'].properties._import);
  });
});
