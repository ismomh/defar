// Chaîne de fabrication : rangs de vérification, contrôles dérivés du modèle, bon de livraison et
// atelier des parties à implémenter (avec de faux agents de code).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { fabriquer, RANGS } from '../src/fabrication/chaine.js';
import { bonEnMarkdown } from '../src/fabrication/bon.js';
import { jouerControles, rapportControles } from '../src/fabrication/controles.js';
import { implementer } from '../src/fabrication/implementer.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'examples/gestion-salles');
const CATALOGUE = join(racine, 'examples/catalogue');
const ILOT = 'modules/reservations/implementations/reference/rules.pasDeChevauchement.js';
const SCENARIOS = 'modules/reservations/features/reserver-salle/scenarios.json';
const agentDe = (nom) => `node ${join(racine, 'tests/fabrication/agents', `${nom}.mjs`)}`;

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-fabrication-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });

/** Copie de travail de l'exemple (projet et catalogue), modifiable sans toucher au dépôt. */
function copie(nom) {
  const dossier = join(temporaire, nom);
  cpSync(PROJET, join(dossier, 'projet'), { recursive: true });
  cpSync(CATALOGUE, join(dossier, 'catalogue'), { recursive: true });
  return { projet: join(dossier, 'projet'), catalogue: join(dossier, 'catalogue'), sortie: join(dossier, 'sortie'), atelier: join(dossier, 'atelier') };
}
const statuts = (bon) => bon.rangs.map((r) => r.statut);

describe('chaîne de fabrication', () => {
  test('l\'exemple passe tous les rangs sur la cible de référence, et le bon dit ce qui reste en réserve', async () => {
    const c = copie('nominal');
    const bon = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue, sortie: c.sortie, maintenant: () => new Date('2027-01-04T08:00:00Z') });
    assert.deepEqual(statuts(bon), RANGS.map(() => 'réussi'));
    assert.equal(bon.verdict, 'conforme avec réserves');
    assert.equal(bon.format, 'defar-bon/1');
    assert.equal(bon.date, '2027-01-04T08:00:00.000Z');
    assert.equal(bon.application.name, 'gestion-salles');
    assert.match(bon.modele.empreinte, /^[0-9a-f]{64}$/);
    assert.match(bon.rangs[3].resume, /^20 scénario\(s\) sur 20$/);
    assert.ok(bon.rangs[4].details.familles.droits.total > 100);

    const parElement = Object.fromEntries(bon.ilots.map((i) => [i.element, i]));
    assert.equal(parElement['reservations:rules.pasDeChevauchement'].verdict, 'vérifiée');
    assert.equal(parElement['reservations:rules.pasDeChevauchement'].scenariosEcartes.length, 2);
    assert.equal(parElement['reservations:subscriptions.liberer-salles-agent-parti'].verdict, 'sans scénario tenu à l\'écart');
    assert.equal(parElement['business-lifecycle:rules.awaitingDecision'].verdict, 'fournie par la plateforme');
    assert.ok(bon.reserves.some((r) => r.includes('liberer-salles-agent-parti') && r.includes('tenu à l\'écart')));
    assert.ok(bon.reserves.some((r) => r.includes('Module du catalogue « rh-socle »') && r.includes('rh-socle:rules.managerOf')));
    assert.ok(bon.reserves.some((r) => r.includes('Cible « reference »')));

    // Le bon est écrit, lisible, et l'application assemblée garde le modèle exécuté.
    const ecrit = JSON.parse(readFileSync(join(c.sortie, 'bon-de-livraison.json'), 'utf8'));
    assert.deepEqual(ecrit, bon);
    const markdown = readFileSync(join(c.sortie, 'bon-de-livraison.md'), 'utf8');
    assert.equal(markdown, bonEnMarkdown(bon));
    for (const attendu of ['# Bon de livraison — Gestion des salles 0.1.0', '**Conforme avec réserves**', '## Ce qui a été vérifié', '## Parties à implémenter', '## Réserves', '## Hors du champ de cette vérification', '## Signatures']) {
      assert.ok(markdown.includes(attendu), attendu);
    }
    assert.equal(JSON.parse(readFileSync(join(c.sortie, 'application/modele.json'), 'utf8')).format, 'defar-modele/1');
  });

  test('un modèle invalide arrête la chaîne au rang 0', async () => {
    const c = copie('invalide');
    const fichier = join(c.projet, SCENARIOS);
    writeFileSync(fichier, readFileSync(fichier, 'utf8').replace('"as": "awa"', '"as": "personne"'));
    const bon = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue });
    assert.deepEqual(statuts(bon), ['échoué', ...RANGS.slice(1).map(() => 'non exécuté')]);
    assert.equal(bon.verdict, 'non conforme');
    assert.ok(bon.rangs[0].echecs.some((e) => e.includes('persona-inconnu')));
    assert.equal(bon.rangs[1].resume, 'le modèle est invalide');
  });

  test('un scénario qui échoue sur l\'exécution de référence arrête la chaîne au rang 1', async () => {
    const c = copie('scenario');
    const fichier = join(c.projet, SCENARIOS);
    writeFileSync(fichier, readFileSync(fichier, 'utf8').replace('"duree": 1.5', '"duree": 2'));
    const bon = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue });
    assert.deepEqual(statuts(bon), ['réussi', 'échoué', 'non exécuté', 'non exécuté', 'non exécuté', 'non exécuté']);
    assert.ok(bon.rangs[1].echecs.some((e) => e.startsWith('reservations:reservation-nominale') && e.includes('duree')));
    assert.equal(bon.verdict, 'non conforme');
  });

  test('une partie à implémenter sans implémentation est un échec, pas un oubli', async () => {
    const c = copie('absente');
    rmSync(join(c.projet, ILOT));
    const bon = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue });
    assert.equal(bon.rangs[1].statut, 'échoué');
    assert.ok(bon.rangs[1].echecs.some((e) => e.includes('reservations:rules.pasDeChevauchement')));
  });

  test('une chaîne arrêtée avant la fin donne un bon incomplet', async () => {
    const bon = await fabriquer({ dossierProjet: PROJET, catalogue: CATALOGUE, jusquA: 1 });
    assert.deepEqual(statuts(bon), ['réussi', 'réussi', 'non exécuté', 'non exécuté', 'non exécuté', 'non exécuté']);
    assert.equal(bon.verdict, 'incomplet');
    assert.ok(bonEnMarkdown(bon).includes('Non vérifiées : le rang 5 n\'a pas été exécuté.'));
  });

  test('une cible inconnue échoue au rang 2', async () => {
    const bon = await fabriquer({ dossierProjet: PROJET, catalogue: CATALOGUE, cible: 'inconnue' });
    assert.equal(bon.rangs[2].statut, 'échoué');
    assert.match(bon.rangs[2].resume, /cible inconnue : inconnue/);
  });
});

describe('contrôles dérivés du modèle', () => {
  /** Joue les contrôles du VRAI modèle contre une application qui exécute un modèle altéré. */
  async function controler(alterer, familles, { avecOracle = false } = {}) {
    const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
    const { modele, essai } = resoudreProjet(projet);
    const altere = structuredClone(modele);
    alterer(altere);
    const { implementations } = await chargerImplementations(projet, modele);
    const demarrer = (m) => { const moteur = creerMoteur(m, { implementations, essai }); moteur.reinitialiser(); return transportLocal(creerApi(moteur)); };
    return jouerControles({ modele, essai, transport: demarrer(altere), oracle: avecOracle ? demarrer(modele) : null, familles });
  }
  const modeleDeLExemple = async () => resoudreProjet(await chargerProjet(PROJET, { catalogue: CATALOGUE })).modele;
  const echecs = (bilan) => bilan.controles.filter((c) => !c.ok).map((c) => c.description);

  test('l\'application conforme au modèle passe tous les contrôles', async () => {
    const bilan = await controler(() => {});
    assert.equal(bilan.ok, true, rapportControles(bilan));
    assert.deepEqual(Object.keys(bilan.familles).sort(), ['anonyme', 'cloisonnement', 'droits', 'transitions', 'validation']);
    assert.ok(bilan.total > 300);
  });

  test('un droit de création accordé à tort est détecté', async () => {
    const bilan = await controler((m) => { m.moduleRoles['reservations:demandeur'].entities['reservations:Salle'].create = true; }, ['droits']);
    assert.ok(echecs(bilan).includes('awa ne peut pas créer reservations:Salle (403)'), rapportControles(bilan));
    assert.ok(echecs(bilan).includes('awa n\'obtient pas les valeurs par défaut de reservations:Salle'));
  });

  test('une entité ouverte à un rôle qui n\'y a pas droit est détectée', async () => {
    const bilan = await controler((m) => { m.moduleRoles['reservations:demandeur'].entities['rh-socle:Agent'] = { access: 'read', create: false, update: false, delete: false, attributes: {}, filter: null }; }, ['droits']);
    assert.ok(echecs(bilan).includes('awa ne peut pas lister rh-socle:Agent (403)'), rapportControles(bilan));
  });

  test('un attribut servi à qui ne doit pas le lire est détecté', async () => {
    const bilan = await controler((m) => { m.moduleRoles['rh-socle:lecteur'].entities['rh-socle:Agent'].attributes = {}; }, ['droits']);
    assert.ok(echecs(bilan).includes('fatou ne reçoit jamais rh-socle:Agent.email'), rapportControles(bilan));
    assert.ok(echecs(bilan).includes('fatou : rh-socle:Agent.email est absent des métadonnées'));
  });

  test('un filtre de rôle appliqué aux listes mais oublié à l\'accès direct est détecté', async () => {
    // La faute la plus courante d'une cible : la liste est filtrée, la lecture par identifiant ne l'est pas.
    // On la simule en servant les lectures directes d'awa comme si fatou (gestionnaire) les demandait.
    const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
    const { modele, essai } = resoudreProjet(projet);
    const { implementations } = await chargerImplementations(projet, modele);
    const moteur = creerMoteur(modele, { implementations, essai });
    moteur.reinitialiser();
    const juste = transportLocal(creerApi(moteur));
    const fuyant = (methode, chemin, options = {}) => juste(methode, chemin,
      methode === 'GET' && options.persona === 'awa' && /^\/api\/data\/reservations\/Reservation\/[^/]+$/.test(chemin) ? { ...options, persona: 'fatou' } : options);
    const bilan = await jouerControles({ modele, essai, transport: fuyant, familles: ['cloisonnement'] });
    assert.ok(echecs(bilan).includes('awa ne peut pas lire un enregistrement de reservations:Reservation qu\'il ne voit pas (404)'), rapportControles(bilan));
    assert.ok(echecs(bilan).every((d) => d.startsWith('awa ne peut pas lire')), 'seule la faute introduite est relevée');
  });

  test('un filtre de rôle oublié partout n\'est vu que par la comparaison avec l\'exécution de référence', async () => {
    const sansFiltre = (m) => { m.moduleRoles['reservations:demandeur'].entities['reservations:Reservation'].filter = null; };
    // Sans oracle, la liste élargie et l'accès direct restent cohérents entre eux : rien à refuser.
    assert.equal((await controler(sansFiltre, ['cloisonnement'])).ok, true);
    const bilan = await controler(sansFiltre, ['reference'], { avecOracle: true });
    assert.ok(echecs(bilan).includes('awa : la liste de reservations:Reservation est celle de l\'exécution de référence'), rapportControles(bilan));
    const detail = bilan.controles.find((c) => !c.ok && c.description.startsWith('awa : la liste de reservations:Reservation')).detail;
    assert.match(detail, /enregistrement\(s\) attendu\(s\), \d+ reçu\(s\) — en trop, par exemple : /);
    // Le gestionnaire et le directeur voyaient déjà tout : chez eux, ce sont les actions permises qui s'élargissent.
    const chezFatou = bilan.controles.find((c) => !c.ok && c.description.startsWith('fatou : la liste de reservations:Reservation')).detail;
    assert.match(chezFatou, /_allowed\.transitions : 0 élément\(s\) attendu\(s\), 1 reçu\(s\)/);
    assert.equal(echecs(bilan).length, 5, 'un écart par persona, sur la seule entité touchée');
  });

  test('l\'application conforme répond comme l\'exécution de référence, et un libellé d\'écran changé se voit', async () => {
    const conforme = await controler(() => {}, ['reference'], { avecOracle: true });
    assert.equal(conforme.ok, true, rapportControles(conforme));
    assert.ok(conforme.familles.reference.total >= 5 * (2 + Object.keys((await modeleDeLExemple()).entities).length + 1));
    const bilan = await controler((m) => { m.entities['reservations:Salle'].members.capacite.label = 'Places'; }, ['reference'], { avecOracle: true });
    const ecart = bilan.controles.find((c) => !c.ok);
    assert.match(ecart.description, /GET \/api\/meta\/app répond comme l'exécution de référence/);
    assert.match(ecart.detail, /entities\.reservations:Salle\.members\.capacite\.label : attendu "Capacité", reçu "Places"/);
  });

  test('une transition ouverte depuis un état de trop est détectée', async () => {
    const bilan = await controler((m) => { m.workflows[0].transitions.find((t) => t.id === 'annuler').from.push('BROUILLON'); }, ['transitions']);
    assert.ok(echecs(bilan).some((d) => d.includes('les transitions annoncées pour') && d.includes('BROUILLON')), rapportControles(bilan));
  });

  test('un état modifiable sans transition est détecté', async () => {
    const bilan = await controler((m) => {
      const statut = m.entities['reservations:Reservation'].members.statut;
      delete statut.state;
      delete statut.readOnly;
    }, ['transitions']);
    assert.ok(echecs(bilan).some((d) => d.includes('ne peut pas changer l\'état de')), rapportControles(bilan));
  });

  test('une contrainte d\'attribut oubliée est détectée', async () => {
    const bilan = await controler((m) => { delete m.entities['reservations:Reservation'].members.objet.maxLength; }, ['validation']);
    assert.ok(echecs(bilan).includes('reservations:Reservation.objet : plus de 200 caractères est refusé (422, maxLength)'), rapportControles(bilan));
  });

  test('un membre obligatoire oublié est détecté', async () => {
    const bilan = await controler((m) => { delete m.entities['reservations:Salle'].members.nom.required; }, ['validation']);
    assert.ok(echecs(bilan).some((d) => d.startsWith('reservations:Salle : une création vide réclame tous les membres obligatoires')), rapportControles(bilan));
  });
});

describe('atelier des parties à implémenter', () => {
  const ELEMENT = 'reservations:rules.pasDeChevauchement';

  test('un agent qui écrit juste : le fichier rejoint le projet, avec sa provenance, et passe les scénarios tenus à l\'écart', async () => {
    const c = copie('agent-bon');
    rmSync(join(c.projet, ILOT));
    const bilan = await implementer({ dossierProjet: c.projet, catalogue: c.catalogue, agent: agentDe('bon'), atelier: c.atelier, maintenant: () => new Date('2027-01-04T08:00:00Z') });
    assert.equal(bilan.ok, true, JSON.stringify(bilan.resultats));
    assert.deepEqual(bilan.resultats.map((r) => [r.element, r.statut, r.essais, r.fichier]), [[ELEMENT, 'écrite', 1, ILOT]]);
    assert.deepEqual(bilan.resultats[0].scenariosEcartes, { total: 2, reussis: 2 });
    assert.ok(existsSync(join(c.projet, ILOT)));
    const provenance = JSON.parse(readFileSync(join(c.projet, 'modules/reservations/implementations/reference/provenance.json'), 'utf8'));
    assert.equal(provenance[ELEMENT].auteur, 'agent de code');
    assert.equal(provenance[ELEMENT].commande, 'node');
    assert.equal(provenance[ELEMENT].date, '2027-01-04T08:00:00.000Z');

    // L'agent n'a vu aucun scénario tenu à l'écart, et a bien reçu sa consigne.
    const journal = readFileSync(join(c.atelier, '1', 'agent-essai-1.txt'), 'utf8');
    assert.match(journal, /tenus a l'ecart vus : 0/);
    assert.match(journal, /consigne lue : true/);
    const consigne = readFileSync(join(c.atelier, '1', 'atelier', 'CONSIGNE.md'), 'utf8');
    assert.ok(consigne.includes('Une salle ne peut pas être réservée deux fois'));
    assert.ok(consigne.includes('reservations:double-reservation-refusee'));
    assert.ok(!consigne.includes('creneaux-qui-se-suivent'), 'la consigne ne cite pas les scénarios tenus à l\'écart');

    // Le projet d'origine a gardé ses scénarios tenus à l'écart, et le bon de livraison dit qui a écrit quoi.
    assert.ok(readFileSync(join(c.projet, SCENARIOS), 'utf8').includes('"holdout": true'));
    const bon = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue });
    const ilot = bon.ilots.find((i) => i.element === ELEMENT);
    assert.equal(ilot.verdict, 'vérifiée');
    assert.equal(ilot.provenance.auteur, 'agent de code');
    assert.ok(bonEnMarkdown(bon).includes('agent de code (2027-01-04)'));
    assert.ok(!bon.reserves.some((r) => r.includes('a changé depuis')));

    // Une relecture humaine se consigne à la main, et se lit sur le bon ; une retouche sans trace aussi.
    const registre = join(c.projet, 'modules/reservations/implementations/reference/provenance.json');
    provenance[ELEMENT].relecture = { par: 'Awa Diop', date: '2027-01-05' };
    writeFileSync(registre, JSON.stringify(provenance, null, 2));
    writeFileSync(join(c.projet, ILOT), `${readFileSync(join(c.projet, ILOT), 'utf8')}\n// retouche\n`);
    const apres = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue });
    assert.ok(bonEnMarkdown(apres).includes('agent de code (2027-01-04), relue par Awa Diop (2027-01-05)'));
    assert.ok(apres.reserves.some((r) => r.startsWith(`L'implémentation de ${ELEMENT} a changé depuis ce que consigne sa provenance (agent de code, 2027-01-04)`)));
  });

  test('plusieurs parties manquent : chacune est jugée sur ses scénarios, pas sur ceux des parties qui restent à écrire', async () => {
    const c = copie('agent-deux-parties');
    const dossier = join(c.projet, 'modules/reservations/implementations/reference');
    for (const f of readdirSync(dossier)) if (f.endsWith('.js')) rmSync(join(dossier, f));
    const bilan = await implementer({ dossierProjet: c.projet, catalogue: c.catalogue, agent: agentDe('bon'), atelier: c.atelier });
    assert.equal(bilan.ok, true, JSON.stringify(bilan.resultats));
    assert.deepEqual(bilan.resultats.map((r) => [r.element, r.statut, r.essais]), [
      [ELEMENT, 'écrite', 1],
      ['reservations:subscriptions.liberer-salles-agent-parti', 'écrite', 1],
    ]);
    // La consigne de la première dit ce qui échoue déjà sans elle ; celle de la seconde n'a plus rien à signaler.
    assert.match(readFileSync(join(c.atelier, '1', 'atelier', 'CONSIGNE.md'), 'utf8'), /échouent déjà pour une autre raison[^]*`reservations:agent-parti`/);
    assert.doesNotMatch(readFileSync(join(c.atelier, '2', 'atelier', 'CONSIGNE.md'), 'utf8'), /échouent déjà pour une autre raison/);
    const bon = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue });
    assert.deepEqual(statuts(bon), RANGS.map(() => 'réussi'));
  });

  test("une partie qui dépend d'une autre est reprise une fois l'autre écrite (conges : joursPris somme les joursOuvres)", async () => {
    const dossier = join(temporaire, 'agent-dependances');
    const projet = join(dossier, 'projet');
    cpSync(join(racine, 'examples/conges'), projet, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
    cpSync(CATALOGUE, join(dossier, 'catalogue'), { recursive: true });
    const ilots = join(projet, 'modules/conges/implementations/reference');
    const JOURS_PRIS = 'conges:entities.SoldeConge.attributes.joursPris';
    const JOURS_OUVRES = 'conges:entities.DemandeConge.attributes.joursOuvres';
    for (const element of [JOURS_PRIS, JOURS_OUVRES]) rmSync(join(ilots, `${element.slice('conges:'.length)}.js`));
    const suivis = [];
    const bilan = await implementer({ dossierProjet: projet, catalogue: join(dossier, 'catalogue'), agent: agentDe('conges'), essais: 1, atelier: join(dossier, 'atelier'), suivre: (r) => r.statut !== 'en cours' && suivis.push([r.element, r.statut]) });
    assert.deepEqual(suivis, [[JOURS_PRIS, 'abandonnée'], [JOURS_OUVRES, 'écrite'], [JOURS_PRIS, 'écrite']]);
    assert.equal(bilan.ok, true, JSON.stringify(bilan.resultats));
    assert.deepEqual(bilan.resultats.map((r) => [r.element, r.statut]), [[JOURS_PRIS, 'écrite'], [JOURS_OUVRES, 'écrite']]);
  });

  test('un agent complaisant est refusé par les scénarios visibles, et rien n\'entre dans le projet', async () => {
    const c = copie('agent-complaisant');
    rmSync(join(c.projet, ILOT));
    const bilan = await implementer({ dossierProjet: c.projet, catalogue: c.catalogue, agent: agentDe('complaisant'), atelier: c.atelier });
    assert.equal(bilan.ok, false);
    assert.deepEqual(bilan.resultats.map((r) => [r.statut, r.essais, r.fichier]), [['abandonnée', 2, null]]);
    assert.match(bilan.resultats[0].motif, /scénario\(s\) visible\(s\) en échec/);
    assert.ok(!existsSync(join(c.projet, ILOT)));
  });

  test('un agent qui ne passe que les cas montrés est démasqué par les scénarios tenus à l\'écart', async () => {
    const c = copie('agent-etroit');
    rmSync(join(c.projet, ILOT));
    const bilan = await implementer({ dossierProjet: c.projet, catalogue: c.catalogue, agent: agentDe('etroit'), atelier: c.atelier });
    assert.equal(bilan.ok, false);
    assert.equal(bilan.resultats[0].statut, 'à revoir');
    assert.deepEqual(bilan.resultats[0].scenariosEcartes, { total: 2, reussis: 1 });
    // La chaîne, ensuite, refuse l'application.
    const bon = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue });
    assert.equal(bon.verdict, 'non conforme');
  });

  test('un agent qui modifie les scénarios au lieu d\'écrire la règle est refusé', async () => {
    const c = copie('agent-tricheur');
    rmSync(join(c.projet, ILOT));
    const bilan = await implementer({ dossierProjet: c.projet, catalogue: c.catalogue, agent: agentDe('tricheur'), atelier: c.atelier, essais: 1 });
    assert.equal(bilan.resultats[0].statut, 'abandonnée');
    assert.match(bilan.resultats[0].motif, /a modifié autre chose que son fichier \(projet\/modules\/reservations\/features\/reserver-salle\/scenarios\.json\)/);
    assert.ok(!existsSync(join(c.projet, ILOT)));
  });

  test('rien à faire quand aucune partie ne manque', async () => {
    const bilan = await implementer({ dossierProjet: PROJET, catalogue: CATALOGUE, agent: agentDe('complaisant') });
    assert.deepEqual(bilan, { ok: true, resultats: [] });
  });
});
