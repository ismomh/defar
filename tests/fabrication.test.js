// Chaîne de fabrication : rangs de vérification, contrôles dérivés du modèle, bon de livraison et
// atelier des parties à implémenter (avec de faux agents de code).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { fabriquer, RANGS } from '../src/fabrication/chaine.js';
import { cibleDeReference } from '../src/fabrication/cibles.js';
import { bonEnMarkdown } from '../src/fabrication/bon.js';
import { jouerControles, rapportControles } from '../src/fabrication/controles.js';
import { implementer, ordonnerParDependances } from '../src/fabrication/implementer.js';
import { jouerSur } from '../src/fabrication/jouer.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'examples/gestion-salles');
const CATALOGUE = join(racine, 'examples/catalogue');
const ILOT = 'modules/reservations/implementations/reference/rules.pasDeChevauchement.js';
const SCENARIOS = 'modules/reservations/features/reserver-salle/scenarios.json';
const agentDe = (nom) => `node ${join(racine, 'tests/fabrication/agents', `${nom}.mjs`)}`;
const CIBLE_ESSAI = join(racine, 'tests/fabrication/cible-essai.mjs');

/** Copie de travail de examples/conges (et du catalogue). */
function copieConges(nom) {
  const dossier = join(temporaire, nom);
  const projet = join(dossier, 'projet');
  cpSync(join(racine, 'examples/conges'), projet, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  cpSync(CATALOGUE, join(dossier, 'catalogue'), { recursive: true });
  return { projet, catalogue: join(dossier, 'catalogue'), sortie: join(dossier, 'sortie'), atelier: join(dossier, 'atelier') };
}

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
    assert.match(bon.rangs[3].resume, /^23 scénario\(s\) sur 23$/);
    assert.ok(bon.rangs[4].details.familles.droits.total > 100);

    const parElement = Object.fromEntries(bon.ilots.map((i) => [i.element, i]));
    assert.equal(parElement['reservations:rules.pasDeChevauchement'].verdict, 'vérifiée');
    assert.equal(parElement['reservations:rules.pasDeChevauchement'].scenariosEcartes.length, 2);
    assert.equal(parElement['reservations:subscriptions.liberer-salles-agent-parti'].verdict, 'sans scénario tenu à l\'écart');
    assert.equal(parElement['business-lifecycle:rules.awaitingDecision'].verdict, 'fournie par la plateforme');
    assert.ok(bon.reserves.some((r) => r.includes('liberer-salles-agent-parti') && r.includes('tenu à l\'écart')));
    assert.ok(bon.reserves.some((r) => r.includes('Module du catalogue « rh-socle »') && r.includes('rh-socle:rules.managerOf')));
    assert.ok(bon.reserves.some((r) => r.includes('Cible « reference »')));
    // La référence sert l'historique (contrat historique: true) : ses constats history sont rejoués, sans réserve.
    assert.ok(!bon.reserves.some((r) => r.startsWith('Historique')), bon.reserves.join('\n'));
    // Sans requirements.json, le bon ne parle ni d'exigences ni d'hypothèses.
    assert.ok(!('exigences' in bon) && !('hypotheses' in bon));

    // Le bon est écrit, lisible, et l'application assemblée garde le modèle exécuté.
    const ecrit = JSON.parse(readFileSync(join(c.sortie, 'bon-de-livraison.json'), 'utf8'));
    assert.deepEqual(ecrit, bon);
    const markdown = readFileSync(join(c.sortie, 'bon-de-livraison.md'), 'utf8');
    assert.equal(markdown, bonEnMarkdown(bon));
    for (const attendu of ['# Bon de livraison — Gestion des salles 0.1.0', '**Conforme avec réserves**', '## Ce qui a été vérifié', '## Parties à implémenter', '## Réserves', '## Hors du champ de cette vérification', '## Signatures']) {
      assert.ok(markdown.includes(attendu), attendu);
    }
    assert.ok(!markdown.includes('## Exigences du besoin') && !markdown.includes('## Hypothèses à confirmer'));
    assert.equal(JSON.parse(readFileSync(join(c.sortie, 'application/modele.json'), 'utf8')).format, 'defar-modele/2');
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

  test('une migration de la base qui attend une décision est une réserve du bon (l\'application ne démarrerait pas en production)', async () => {
    // Relecture adverse de dotnet-react, étape 4 : les cibles rendent les décisions en attente de la migration
    // (assembler → { migration: { aDecider } }), que le bon taisait.
    const decision = 'table « reservations_salle » : type de « capacite » changé (bigint → numeric)';
    const cible = {
      ...cibleDeReference,
      async assembler(options) {
        return { ...(await cibleDeReference.assembler(options)), migration: { fichier: 'V2__version_0_2_0.sql', aDecider: [decision] } };
      },
    };
    const c = copie('migration-a-decider');
    const bon = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue, cible, sortie: c.sortie, jusquA: 2 });
    assert.equal(bon.rangs[2].statut, 'réussi');
    assert.ok(bon.reserves.some((r) => r.includes('V2__version_0_2_0.sql') && r.includes(decision) && r.includes('À DÉCIDER')), bon.reserves.join('\n'));
  });

  test('une cible qui ne déclare pas historique : constats history non rejoués au rang 3, comptés et dits en réserve (chaîne et jouerSur)', async () => {
    // gestion-salles porte 3 constats history (refus du chef de service, historique d'une validation).
    const cible = { ...cibleDeReference, nom: 'sans-historique', historique: undefined };
    const c = copie('sans-historique');
    const bon = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue, cible, sortie: c.sortie, jusquA: 3 });
    assert.equal(bon.rangs[3].statut, 'réussi');
    assert.match(bon.rangs[3].resume, /^23 scénario\(s\) sur 23$/);
    assert.deepEqual(bon.reserves.filter((r) => r.startsWith('Historique')), [
      'Historique : 3 constat(s) history des scénarios non rejoué(s) sur la cible « sans-historique », qui ne déclare pas servir l\'historique des actes du cycle de vie (contrat `historique` des cibles) ; ils sont vérifiés par la référence au rang 1.',
    ]);
    const bilan = await jouerSur({ cible, dossierProjet: c.projet, catalogue: c.catalogue });
    assert.ok(bilan.ok);
    assert.equal(bilan.historiqueNonRejoue, 3);
    // La même cible qui déclare historique rejoue tout.
    const complet = await jouerSur({ cible: { ...cible, historique: true }, dossierProjet: c.projet, catalogue: c.catalogue });
    assert.ok(complet.ok);
    assert.ok(!complet.historiqueNonRejoue);
  });

  test('une cible inconnue échoue au rang 2', async () => {
    const bon = await fabriquer({ dossierProjet: PROJET, catalogue: CATALOGUE, cible: 'inconnue' });
    assert.equal(bon.rangs[2].statut, 'échoué');
    assert.match(bon.rangs[2].resume, /cible inconnue : inconnue/);
  });
});

describe('bon de livraison : exigences et hypothèses (requirements.json)', () => {
  test('conges : chaque exigence avec ses scénarios verts, chaque hypothèse avec son statut et son scénario', async () => {
    const c = copieConges('bon-besoin');
    const bon = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue, sortie: c.sortie });
    assert.deepEqual(statuts(bon), RANGS.map(() => 'réussi'));
    assert.equal(bon.verdict, 'conforme avec réserves');
    assert.equal(bon.exigences.length, 19);
    assert.ok(bon.exigences.every((e) => e.verdict === 'couverte' && e.scenarios.every((s) => s.ok === true)), JSON.stringify(bon.exigences));
    const e5 = bon.exigences.find((e) => e.id === 'E5');
    assert.ok(e5.elements.includes('conges:rules.soldeSuffisant'));
    assert.deepEqual(e5.scenarios.map((s) => s.id).sort(), ['conges:solde-cas-limites', 'conges:solde-insuffisant', 'conges:solde-revu-a-la-validation', 'conges:tenir-les-soldes']);
    assert.ok(!bon.reserves.some((r) => r.startsWith('Exigence ')));
    assert.deepEqual(bon.tracabilite, { rang: 3 });
    // Toutes les hypothèses de l'IA sont à confirmer : chacune est une réserve, avec le scénario qui la tient.
    // Les quatre dernières viennent de l'analyste : H20 à H22 (conception des primitives, étape 7), H20 confirmée,
    // et H23 (paramètres applicatifs, étape 4).
    assert.equal(bon.hypotheses.length, 23);
    assert.ok(bon.hypotheses.slice(0, 19).every((h) => h.statut === 'à confirmer' && h.origine === 'assistant'));
    assert.deepEqual(bon.hypotheses.slice(19).map((h) => [h.id, h.statut, h.origine]), [['H20', 'confirmée', 'analyste'], ['H21', 'à confirmer', 'analyste'], ['H22', 'à confirmer', 'analyste'], ['H23', 'à confirmer', 'analyste']]);
    const h6 = bon.hypotheses.find((h) => /refuser une demande à toute étape/.test(h.texte));
    assert.deepEqual(h6.scenarios, [{ id: 'conges:refus-motive', ok: true }]);
    assert.ok(bon.reserves.some((r) => r.startsWith(`Hypothèse ${h6.id} à confirmer par l'analyste (prise par l'assistant ; tenue par conges:refus-motive)`)));
    assert.ok(bon.reserves.some((r) => /^Hypothèse H\d+ à confirmer .*aucun scénario ne la tient/.test(r)));
    assert.equal(bon.reserves.filter((r) => r.startsWith('Hypothèse ')).length, bon.hypotheses.length - 1);
    const markdown = readFileSync(join(c.sortie, 'bon-de-livraison.md'), 'utf8');
    assert.ok(markdown.includes('## Exigences du besoin'));
    assert.ok(markdown.includes('19 exigence(s) couverte(s) sur 19'));
    assert.ok(markdown.includes('couverte par 4 scénario(s) vert(s)'));
    assert.ok(markdown.includes('## Hypothèses à confirmer'));
    assert.ok(markdown.indexOf('## Hypothèses à confirmer') < markdown.indexOf('## Réserves'));
  });

  test('une exigence sans scénario vert et une hypothèse non confirmée sont des réserves ; une hypothèse confirmée ne l\'est pas', async () => {
    const c = copieConges('bon-besoin-reserves');
    const chemin = join(c.projet, 'requirements.json');
    const besoin = JSON.parse(readFileSync(chemin, 'utf8'));
    delete besoin.requirements[11].verifiedBy; // E12 : la DRH voit toutes les demandes
    for (const h of besoin.assumptions) h.status = 'confirmed';
    besoin.assumptions[3].status = 'toConfirm'; // H4, qu'aucun scénario ne tient
    // H5 rejetée mais encore mise en œuvre : réserve ; H7 rejetée sans lien : pour mémoire seulement.
    Object.assign(besoin.assumptions[4], { status: 'rejected', rejectionReason: 'Pas voulu' });
    Object.assign(besoin.assumptions[6], { status: 'rejected' });
    delete besoin.assumptions[6].realizedBy; delete besoin.assumptions[6].verifiedBy;
    writeFileSync(chemin, JSON.stringify(besoin, null, 2));
    const bon = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue });
    assert.equal(bon.verdict, 'conforme avec réserves');
    assert.equal(bon.exigences.find((e) => e.id === 'E12').verdict, 'non couverte');
    assert.deepEqual(bon.reserves.filter((r) => r.startsWith('Exigence ')), ['Exigence E12 non couverte : aucun scénario vert ne la vérifie — « La DRH voit toutes les demandes. »']);
    // L'avertissement du validateur n'est pas compté deux fois.
    assert.ok(!bon.reserves.some((r) => r.includes('exigence-sans-scenario')));
    assert.deepEqual(bon.reserves.filter((r) => r.startsWith('Hypothèse ')).map((r) => r.slice(0, 13)), ['Hypothèse H4 ', 'Hypothèse H5 ']);
    assert.match(bon.reserves.find((r) => r.startsWith('Hypothèse H5 ')), /rejetée par l'analyste mais encore mise en œuvre/);
    assert.equal(bon.hypotheses.find((h) => h.id === 'H5').motif, 'Pas voulu');
    assert.match(bonEnMarkdown(bon), /1 hypothèse\(s\) à confirmer sur 23/);
    assert.match(bonEnMarkdown(bon), /\| rejetée \(Pas voulu\) \|/);
  });

  test('une exigence dont un scénario échoue est en échec, et le bon non conforme', async () => {
    const c = copieConges('bon-besoin-echec');
    const scenarios = join(c.projet, 'modules/conges/features/gerer-soldes/scenarios.json');
    const document = JSON.parse(readFileSync(scenarios, 'utf8'));
    const tenir = document.scenarios.find((s) => s.id === 'tenir-les-soldes');
    tenir.steps.find((e) => e.expect?.values)?.expect.values && Object.assign(tenir.steps.find((e) => e.expect?.values).expect.values, { annee: 1999 });
    writeFileSync(scenarios, JSON.stringify(document, null, 2));
    const bon = await fabriquer({ dossierProjet: c.projet, catalogue: c.catalogue });
    assert.equal(bon.verdict, 'non conforme');
    assert.equal(bon.exigences.find((e) => e.id === 'E13').verdict, 'en échec');
    // Les scénarios n'ont pas été joués sur l'application : le bon prend ceux du rang 1 et le dit.
    assert.deepEqual(bon.tracabilite, { rang: 1 });
    const source = ' sur le moteur de référence (rang 1), l\'application n\'ayant pas joué les scénarios';
    assert.ok(bon.reserves.includes(`Exigence E13 en échec : conges:tenir-les-soldes échoue(nt)${source} — « La DRH tient les soldes. »`), bon.reserves.join('\n'));
    // Un scénario rouge suffit, même à côté de scénarios verts : E5 n'est pas couverte.
    const e5 = bon.exigences.find((e) => e.id === 'E5');
    assert.equal(e5.verdict, 'en échec');
    assert.ok(e5.scenarios.some((s) => s.ok === true));
    assert.ok(bon.reserves.includes(`Exigence E5 en échec : conges:tenir-les-soldes échoue(nt) (3 autre(s) scénario(s) vert(s) ne suffisent pas)${source} — « Le solde de congé annuel de l'agent ne peut pas devenir négatif. »`), bon.reserves.join('\n'));
    assert.match(bonEnMarkdown(bon), /résultats ci-dessous sont ceux du moteur de référence \(rang 1\)/);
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
    assert.deepEqual(Object.keys(bilan.familles).sort(), ['agregats', 'anonyme', 'calendriers', 'cloisonnement', 'courriels', 'droits', 'exports', 'fichiers', 'historique', 'journal', 'personnel', 'transitions', 'validation', 'voies']);
    assert.ok(bilan.total > 300);
  });

  /** Contrôles des familles données sur un exemple, contre une application dont le transport est altéré. */
  async function controlerExemple(exemple, familles, alterer = (t) => t) {
    const projet = await chargerProjet(join(racine, 'examples', exemple), { catalogue: CATALOGUE });
    const { modele, essai } = resoudreProjet(projet);
    const { implementations } = await chargerImplementations(projet, modele);
    const moteur = creerMoteur(modele, { implementations, essai });
    moteur.reinitialiser();
    return jouerControles({ modele, essai, transport: alterer(transportLocal(creerApi(moteur))), familles });
  }

  test('calendriers : servis selon les droits ; une cible qui oublie la fenêtre est prise en défaut', async () => {
    const juste = await controlerExemple('conges', ['calendriers']);
    assert.equal(juste.ok, true, rapportControles(juste));
    assert.ok(juste.controles.some((c) => /^khady : conges:calendrier-absences › absences, la fenêtre retient exactement les éléments qui touchent la période \([1-9]/.test(c.description)));
    // Une cible qui ne garde que la règle filter (fenêtre ignorée) rend des absences hors du mois.
    const sansFenetre = (t) => async (methode, chemin, options = {}) => {
      const filtre = options.requete?.filter;
      if (methode === 'GET' && typeof filtre === 'string' && filtre.includes('dateFin')) {
        return t(methode, chemin, { ...options, requete: { ...options.requete, filter: JSON.stringify(JSON.parse(filtre).and[0]) } });
      }
      return t(methode, chemin, options);
    };
    const faux = await controlerExemple('conges', ['calendriers'], sansFenetre);
    assert.equal(faux.ok, false);
    assert.ok(echecs(faux).some((d) => /la fenêtre retient exactement/.test(d)), echecs(faux).join('\n'));
  });

  test('assistants : validation par étape ; une cible qui ignore le numéro d\'étape est prise en défaut', async () => {
    const juste = await controlerExemple('suivi-achats', ['assistants']);
    assert.equal(juste.ok, true, rapportControles(juste));
    assert.ok(juste.controles.some((c) => c.description === 'awa : achats:demande-assistant, les erreurs de l\'étape 4 sont celles de la validation à blanc'));
    assert.ok(juste.controles.some((c) => c.description === 'fatou : achats:demande-assistant, une valeur mal formée de « lignes » est jugée à l\'étape 2, pas à l\'étape 1'));
    // Une cible qui rend toutes les erreurs quelle que soit l'étape.
    const toujoursLaDerniere = (t) => async (methode, chemin, options = {}) => (
      chemin.startsWith('/api/screens/') && /^[1-9]$/.test(String(options.requete?.step ?? '')) ? t(methode, chemin, { ...options, requete: { ...options.requete, step: 4 } }) : t(methode, chemin, options));
    const faux = await controlerExemple('suivi-achats', ['assistants'], toujoursLaDerniere);
    assert.ok(echecs(faux).includes('awa : achats:demande-assistant, une valeur mal formée de « lignes » est jugée à l\'étape 2, pas à l\'étape 1'), echecs(faux).join('\n'));
    assert.ok(echecs(faux).includes('awa : achats:demande-assistant, l\'étape 5 n\'existe pas (400)'));
  });

  test('agrégats de conges : composants servis selon les droits, comptes égaux aux listes, mêmes réponses que la référence', async () => {
    const projet = await chargerProjet(join(racine, 'examples/conges'), { catalogue: CATALOGUE });
    const { modele, essai } = resoudreProjet(projet);
    const { implementations } = await chargerImplementations(projet, modele);
    const demarrer = (m) => { const moteur = creerMoteur(m, { implementations, essai }); moteur.reinitialiser(); return transportLocal(creerApi(moteur)); };
    const juste = await jouerControles({ modele, essai, transport: demarrer(modele), oracle: demarrer(modele), familles: ['agregats', 'reference'] });
    assert.equal(juste.ok, true, rapportControles(juste));
    assert.ok(juste.controles.some((c) => c.description === 'moussa : conges:tableau-absences › absences-par-service, la somme des comptes est le total de la liste de même filtre'));
    assert.ok(juste.controles.some((c) => c.description === 'khady : l\'agrégat conges:tableau-absences › jours-par-type est celui de l\'exécution de référence'));
    // Une application qui ferme « joursOuvres » aux chefs de service retire leurs composants qui le somment.
    const altere = structuredClone(modele);
    altere.moduleRoles['conges:responsable'].entities['conges:DemandeConge'].attributes.joursOuvres = 'none';
    const faux = await jouerControles({ modele, essai, transport: demarrer(altere), oracle: demarrer(modele), familles: ['agregats', 'reference'] });
    const ko = echecs(faux);
    assert.ok(ko.includes('moussa : conges:tableau-absences › absences-par-service est servi dans /api/meta/app'), rapportControles(faux));
    assert.ok(ko.includes('moussa : l\'agrégat conges:tableau-absences › absences-par-service est celui de l\'exécution de référence'));
    assert.ok(!ko.some((d) => d.startsWith('khady')), 'la DRH n\'est pas touchée');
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
    assert.equal(provenance[ELEMENT].essais, 1);
    assert.deepEqual(provenance[ELEMENT].tentatives, [{ tour: 1, essai: 1, date: '2027-01-04T08:00:00.000Z', issue: 'accepté' }]);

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

  test('ordre des parties : une partie qui en cite une autre passe après elle ; sinon, l\'ordre du modèle', () => {
    const p = (element, description) => ({ element, description });
    const { ordre, dependances } = ordonnerParDependances([
      p('m:entities.Solde.attributes.joursPris', 'Somme des jours ouvrés (joursOuvres) des demandes validées.'),
      p('m:entities.Demande.attributes.joursOuvres', 'Jours du lundi au vendredi hors jours fériés.'),
      p('m:rules.soldeSuffisant', 'Les joursOuvres de la demande ne dépassent pas les droits moins joursPris.'),
      p('m:rules.absences', 'Les demandes validées du mois (joursOuvresMax ne compte pas : ce n\'est pas le même nom).'),
    ]);
    assert.deepEqual(ordre.map((x) => x.element.split('.').at(-1)), ['joursOuvres', 'joursPris', 'soldeSuffisant', 'absences']);
    assert.deepEqual(dependances.get('m:rules.soldeSuffisant'), ['m:entities.Solde.attributes.joursPris', 'm:entities.Demande.attributes.joursOuvres']);
    assert.deepEqual(dependances.get('m:rules.absences'), []);
    // Un cycle à trois, plus une partie qui en dépend et une partie libre : chaque partie est prise une
    // fois, la partie libre d'abord, puis le cycle est rompu à sa première partie dans l'ordre du modèle.
    const trois = ordonnerParDependances([
      p('m:rules.a', 'voir c'), p('m:rules.d', 'après a'), p('m:rules.b', 'voir a'), p('m:rules.c', 'voir b'), p('m:rules.e', 'libre'),
    ]);
    assert.deepEqual(trois.ordre.map((x) => x.element.slice(8)), ['e', 'a', 'd', 'b', 'c']);
    // Un cycle garde l'ordre du modèle.
    const cycle = ordonnerParDependances([p('m:rules.a', 'voir b'), p('m:rules.b', 'voir a')]);
    assert.deepEqual(cycle.ordre.map((x) => x.element), ['m:rules.a', 'm:rules.b']);
  });

  test("conges : joursPris, qui somme les joursOuvres, est écrite après joursOuvres, sans tour perdu", async () => {
    const c = copieConges('agent-dependances');
    const ilots = join(c.projet, 'modules/conges/implementations/reference');
    const JOURS_PRIS = 'conges:entities.SoldeConge.attributes.joursPris';
    const JOURS_OUVRES = 'conges:entities.DemandeConge.attributes.joursOuvres';
    for (const element of [JOURS_PRIS, JOURS_OUVRES]) rmSync(join(ilots, `${element.slice('conges:'.length)}.js`));
    const suivis = [];
    const bilan = await implementer({ dossierProjet: c.projet, catalogue: c.catalogue, agent: agentDe('conges'), essais: 1, atelier: c.atelier, suivre: (r) => r.statut !== 'en cours' && !r.juge && suivis.push([r.element, r.statut]) });
    assert.deepEqual(suivis, [[JOURS_OUVRES, 'écrite'], [JOURS_PRIS, 'écrite']]);
    assert.equal(bilan.ok, true, JSON.stringify(bilan.resultats));
    assert.deepEqual(bilan.resultats.map((r) => [r.element, r.essais]), [[JOURS_OUVRES, 1], [JOURS_PRIS, 1]]);
  });

  test("une dépendance que la description ne dit pas : reprise après le tour, provenance complète, scénarios tenus à l'écart rejoués en fin d'atelier", async () => {
    const c = copieConges('agent-reprise');
    // La description de joursPris ne cite plus joursOuvres : l'atelier ne peut pas deviner l'ordre.
    const domaine = join(c.projet, 'modules/conges/domain.json');
    const document = JSON.parse(readFileSync(domaine, 'utf8'));
    const computed = document.entities.SoldeConge.attributes.joursPris.computed;
    computed.description = computed.description.replace(' (joursOuvres)', '');
    writeFileSync(domaine, JSON.stringify(document, null, 2));
    const ilots = join(c.projet, 'modules/conges/implementations/reference');
    const JOURS_PRIS = 'conges:entities.SoldeConge.attributes.joursPris';
    const JOURS_OUVRES = 'conges:entities.DemandeConge.attributes.joursOuvres';
    const SOLDE = 'conges:rules.soldeSuffisant';
    for (const element of [JOURS_PRIS, JOURS_OUVRES, SOLDE]) rmSync(join(ilots, `${element.slice('conges:'.length)}.js`));
    const suivis = [];
    const bilan = await implementer({ dossierProjet: c.projet, catalogue: c.catalogue, agent: agentDe('conges'), essais: 1, atelier: c.atelier, maintenant: () => new Date('2027-01-04T08:00:00Z'), suivre: (r) => r.statut !== 'en cours' && suivis.push([r.element, r.statut, Boolean(r.juge)]) });
    assert.equal(bilan.ok, true, JSON.stringify(bilan.resultats));
    // Premier tour : joursPris et soldeSuffisant abandonnées (leurs scénarios visibles lisent des jours ouvrés
    // que personne ne calcule encore), joursOuvres écrite ; second tour : les deux reprises. Les scénarios
    // tenus à l'écart ne sont joués qu'à la fin, pour toutes les parties à la fois (solde-cas-limites couvre
    // soldeSuffisant et joursPris : jugé plus tôt, il aurait mis soldeSuffisant « à revoir »).
    assert.deepEqual(suivis, [
      [JOURS_PRIS, 'abandonnée', false], [JOURS_OUVRES, 'écrite', false], [SOLDE, 'abandonnée', false], [JOURS_PRIS, 'écrite', false], [SOLDE, 'écrite', false],
      [JOURS_PRIS, 'écrite', true], [JOURS_OUVRES, 'écrite', true], [SOLDE, 'écrite', true],
    ]);
    const parElement = Object.fromEntries(bilan.resultats.map((r) => [r.element, r]));
    assert.deepEqual(parElement[SOLDE].scenariosEcartes, { total: 1, reussis: 1 });
    assert.deepEqual(parElement[JOURS_PRIS].scenariosEcartes, { total: 1, reussis: 1 });
    // La provenance de joursPris compte les deux tentatives, celle du tour abandonné comprise.
    const provenance = JSON.parse(readFileSync(join(ilots, 'provenance.json'), 'utf8'));
    assert.equal(provenance[JOURS_PRIS].essais, 2);
    assert.deepEqual(provenance[JOURS_PRIS].tentatives.map((t) => [t.tour, t.essai, t.issue]), [[1, 1, 'refusé'], [2, 1, 'accepté']]);
    assert.match(provenance[JOURS_PRIS].tentatives[0].motif, /scénario\(s\) visible\(s\) en échec/);
    assert.equal(parElement[JOURS_PRIS].essais, 2);
    assert.deepEqual(provenance[SOLDE].tentatives.map((t) => [t.tour, t.issue]), [[1, 'refusé'], [2, 'accepté']]);
    assert.equal(provenance[JOURS_OUVRES].essais, 1);
    // Le besoin de la copie de travail ne cite plus les scénarios tenus à l'écart : l'agent n'en voit pas le nom.
    const besoinVu = readFileSync(join(c.atelier, '1', 'atelier', 'projet', 'requirements.json'), 'utf8');
    assert.ok(!besoinVu.includes('solde-cas-limites') && !besoinVu.includes('jours-ouvres-cas-limites'));
    assert.ok(besoinVu.includes('conges:solde-insuffisant'));
  });

  test("sur une cible qui sait construire un îlot seul : la construction est le premier contrôle, et la consigne dit comment jouer la cible", async () => {
    const c = copie('agent-construction');
    rmSync(join(c.projet, ILOT));
    const bilan = await implementer({ dossierProjet: c.projet, catalogue: c.catalogue, cible: CIBLE_ESSAI, agent: agentDe('construit-mal'), atelier: c.atelier, maintenant: () => new Date('2027-01-04T08:00:00Z') });
    assert.equal(bilan.ok, true, JSON.stringify(bilan.resultats));
    assert.deepEqual(bilan.resultats.map((r) => [r.element, r.statut, r.essais]), [[ELEMENT, 'écrite', 2]]);
    assert.deepEqual(bilan.resultats[0].scenariosEcartes, { total: 2, reussis: 2 });
    assert.match(readFileSync(join(c.atelier, '1', 'construction-essai-1.txt'), 'utf8'), /erreur : symbole introuvable/);
    const provenance = JSON.parse(readFileSync(join(c.projet, 'modules/reservations/implementations/reference/provenance.json'), 'utf8'));
    assert.deepEqual(provenance[ELEMENT].tentatives.map((t) => [t.essai, t.issue, t.motif ?? null]), [[1, 'refusé', 'le fichier ne se construit pas sur la cible essai'], [2, 'accepté', null]]);
    const consigne = readFileSync(join(c.atelier, '1', 'atelier', 'CONSIGNE.md'), 'utf8');
    assert.ok(consigne.includes('Ton travail est jugé sur la cible **essai**'));
    assert.ok(consigne.includes(`--cible ${CIBLE_ESSAI} --ilot projet/modules/reservations/implementations/reference/rules.pasDeChevauchement.js`));
    assert.ok(consigne.includes(`--cible ${CIBLE_ESSAI} --seulement reservations:double-reservation-refusee`));
    assert.ok(consigne.includes('elle n\'exécute pas ton fichier'));
  });

  test('la commande des scénarios joue une cible (--cible) et construit un îlot seul (--ilot)', () => {
    const lancer = (...args) => spawnSync('node', [join(racine, 'bin/scenarios.js'), PROJET, '-c', CATALOGUE, '--cible', CIBLE_ESSAI, ...args], { encoding: 'utf8' });
    const scenarios = lancer('--seulement', 'double-reservation-refusee');
    assert.equal(scenarios.status, 0, scenarios.stdout + scenarios.stderr);
    assert.match(scenarios.stdout, /1 scénario\(s\) : 1 réussi\(s\), 0 en échec/);
    const bon = lancer('--ilot', join(PROJET, ILOT));
    assert.equal(bon.status, 0, bon.stdout + bon.stderr);
    assert.match(bon.stdout, /se construit sur la cible essai/);
    const fautif = join(temporaire, 'ilot-fautif.js');
    writeFileSync(fautif, '// NE SE CONSTRUIT PAS\n');
    const mauvais = lancer('--ilot', fautif);
    assert.equal(mauvais.status, 1);
    assert.match(mauvais.stdout, /ilot-fautif\.js:1: erreur : symbole introuvable[^]*ne se construit pas sur la cible essai/);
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
