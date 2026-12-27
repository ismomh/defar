// Panneau d'historique de l'aperçu « Ce que verra l'utilisateur » (docs/conception-documents.md, section 11,
// « Studio », et étape 9 de la section 12 ; src/studio/apercu-historique.js). Le jeu d'essai n'a pas d'historique : le
// panneau joue un scénario ordinaire dans la référence et lit le journal de l'enregistrement tel que le persona de
// l'aperçu le lit. Côté serveur : choix des scénarios (jamais tenus à l'écart), phrases des entrées, marque des écrans
// d'un enregistrement à cycle de vie, route GET /api/apercu/historique (état du modèle, état après les lignes retenues
// d'une proposition, persona qui ne lit pas l'enregistrement, objet sans cycle de vie, refus).
// Les parcours : clients/studio/e2e/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirEspace } from '../src/espace.js';
import { choixDeLHistorique, phraseDeLEntree } from '../src/studio/apercu-historique.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const EPREUVE = join(racine, 'examples/epreuve-documents');
const ENTITE = 'materiel:DemandeSortie';

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-historique-apercu-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = () => {
  n += 1;
  const d = join(temporaire, `epreuve-documents-${n}`);
  cpSync(EPREUVE, d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};

async function avecStudio(dossier, fn, options = {}) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...options });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const texte = await r.text();
    let json = null;
    try { json = JSON.parse(texte); } catch { /* page */ }
    return { status: r.status, corps: json };
  };
  try {
    return await fn(appeler, studio);
  } finally {
    await studio.fermer();
  }
}

test('choix du panneau : scénarios ordinaires qui créent l\'objet, jamais tenus à l\'écart, et choix d\'office', () => {
  const choix = choixDeLHistorique(ouvrirEspace(EPREUVE, { catalogue: CATALOGUE }), ENTITE);
  assert.ok(choix.scenarios.length >= 10);
  assert.ok(choix.scenarios.some((s) => s.id === 'materiel:refus-par-le-chef'));
  // Le scénario tenu à l'écart crée aussi une demande : il n'est jamais proposé.
  assert.ok(!choix.scenarios.some((s) => s.id === 'materiel:bon-de-mariama-sans-specimen'));
  assert.deepEqual(choix.parDefaut, { scenario: choix.scenarios[0].id, enregistrement: choix.scenarios[0].enregistrements[0] });
  assert.ok(choix.personas.some((p) => p.id === 'moussa'));
});

test('phrases des entrées : création, transition, étape, clôture (libellés figés), comme le client web', () => {
  assert.equal(phraseDeLEntree({ kind: 'created' }), 'Création');
  assert.equal(phraseDeLEntree({ kind: 'created', source: 'import', import: 'fournitures:demandes', importLabel: 'Demandes de l\'ancien registre', to: 'SOUMISE', toLabel: 'Soumise' }), 'Créée par reprise « Demandes de l\'ancien registre » : état Soumise');
  assert.equal(phraseDeLEntree({ kind: 'transition', transition: 't', transitionLabel: 'Soumettre', from: 'A', fromLabel: 'Brouillon', to: 'B', toLabel: 'Soumise' }), '« Soumettre » : Brouillon → Soumise');
  assert.equal(phraseDeLEntree({ kind: 'step', step: 'chef', stepLabel: 'Visa du chef', circuitLabel: 'Visas', outcome: 'skipped' }), 'Étape « Visa du chef » (Visas) passée (non requise)');
  assert.equal(phraseDeLEntree({ kind: 'step', rank: 2, outcome: 'rejected' }), 'Étape « n° 2 » rejetée');
  const etape = { kind: 'step', run: 'r1', circuitLabel: 'Visas', outcome: 'approved' };
  assert.equal(phraseDeLEntree({ kind: 'closed', run: 'r1', outcome: 'approved' }, [etape]), 'Circuit « Visas » clos : approuvé');
  assert.equal(phraseDeLEntree({ kind: 'closed', circuitLabel: 'Visas', outcome: 'cancelled', closedBy: 'deleted' }), 'Circuit « Visas » annulé : l\'enregistrement est supprimé');
  assert.equal(phraseDeLEntree({ kind: 'closed', outcome: 'rejected' }), 'Circuit clos : rejeté');
});

test('aperçu d\'un écran : la page d\'un enregistrement à cycle de vie porte la marque du panneau, pas les autres', async () => {
  await avecStudio(copie(), async (appeler) => {
    const fiche = await appeler('GET', '/api/modele/apercu?module=materiel&fonctionnalite=demander-sortie&ecran=sortie-detail&persona=awa');
    assert.equal(fiche.status, 200);
    // Le jeu d'essai n'a aucune demande : la page montrée à Awa est celle de la création, où le client web ne montre
    // pas le panneau ; la marque le dit (`creation`), le panneau aussi.
    assert.deepEqual(fiche.corps.ecrans[0].historique, { entite: ENTITE, label: 'Demande de sortie', creation: true });
    // Liste des demandes : pas la page d'un enregistrement.
    const liste = await appeler('GET', '/api/modele/apercu?module=materiel&fonctionnalite=demander-sortie&ecran=sortie-list&persona=awa');
    assert.ok(liste.corps.ecrans[0]);
    assert.equal(liste.corps.ecrans[0].historique, undefined);
    // Équipement : formulaire d'une entité sans cycle de vie.
    const equipement = await appeler('GET', '/api/modele/apercu?module=materiel&fonctionnalite=gerer-specimens&ecran=equipement-detail&persona=ibrahima');
    for (const e of equipement.corps.ecrans ?? []) assert.equal(e.historique, undefined);
  });
  // Page d'un enregistrement existant (le jeu d'essai d'epreuve-cloisonnement a des demandes d'accès) : pas `creation`.
  const cloisonnement = join(temporaire, 'epreuve-cloisonnement');
  cpSync(join(racine, 'examples/epreuve-cloisonnement'), cloisonnement, { recursive: true, filter: (x) => !/[\\/]\.defar($|[\\/])/.test(x) });
  await avecStudio(cloisonnement, async (appeler) => {
    const fiche = await appeler('GET', '/api/modele/apercu?module=acces&fonctionnalite=demander-acces&ecran=demande-detail&persona=lea');
    assert.equal(fiche.status, 200);
    assert.deepEqual(fiche.corps.ecrans[0].historique, { entite: 'acces:DemandeAcces', label: 'Demande d\'accès', creation: false });
  });
});

test('route : journal à la fin du scénario, lu par le persona de l\'aperçu, valeurs exigées et clôture comprises', async () => {
  await avecStudio(copie(), async (appeler) => {
    const r = await appeler('GET', `/api/apercu/historique?entite=${ENTITE}&persona=awa`);
    assert.equal(r.status, 200);
    assert.equal(r.corps.choisi.persona, 'awa');
    assert.equal(r.corps.historique.ok, true);
    // Scénario d'office : le premier qui crée une demande (un brouillon, jamais soumis).
    assert.deepEqual(r.corps.historique.entrees.map((e) => e.sorte), ['created']);
    assert.equal(r.corps.historique.entrees[0].par, 'Awa Diop');
    assert.match(r.corps.historique.entrees[0].le, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);

    const valide = await appeler('GET', `/api/apercu/historique?entite=${ENTITE}&persona=moussa&scenario=materiel:bon-produit-a-la-validation`);
    const phrases = valide.corps.historique.entrees.map((e) => e.phrase);
    assert.deepEqual(phrases, [
      'Création',
      '« Soumettre » : Brouillon → Soumise',
      'Étape « Visa du chef de service » (Visas de la sortie) approuvée',
      'Étape « Visa du magasin » (Visas de la sortie) approuvée',
      '« Valider » : Soumise → Validée',
      'Circuit « Visas de la sortie » clos : approuvé',
    ]);
    assert.equal(valide.corps.historique.total, 6);
    assert.deepEqual(valide.corps.historique.entrees.map((e) => e.par), ['Awa Diop', 'Awa Diop', 'Moussa Fall', 'Fatou Ndiaye', 'Fatou Ndiaye', 'Fatou Ndiaye']);

    // Motif exigé par le refus : dit en « Libellé : valeur ».
    const refus = await appeler('GET', `/api/apercu/historique?entite=${ENTITE}&persona=moussa&scenario=materiel:refus-par-le-chef`);
    const entree = refus.corps.historique.entrees.find((e) => e.phrase.startsWith('« Refuser »'));
    assert.deepEqual(entree.valeurs, ['Motif du refus : Matériel réservé ailleurs (fictif)']);
  });
});

test('route : persona qui ne lit pas l\'enregistrement, objet sans cycle de vie, scénario non proposé, adresse illisible', async () => {
  await avecStudio(copie(), async (appeler) => {
    const autre = await appeler('GET', `/api/apercu/historique?entite=${ENTITE}&persona=mariama`);
    assert.equal(autre.status, 200);
    assert.equal(autre.corps.historique.ok, false);
    assert.match(autre.corps.historique.raison, /^Mariama Ba, .* ne lit pas cet enregistrement à la fin du scénario, donc pas son historique \(404\)$/);
    const equipement = await appeler('GET', '/api/apercu/historique?entite=materiel:Equipement&persona=ibrahima');
    assert.equal(equipement.corps.historique.ok, false);
    assert.match(equipement.corps.historique.raison, /« Équipement » n'a pas de cycle de vie/);
    const tenu = await appeler('GET', `/api/apercu/historique?entite=${ENTITE}&persona=moussa&scenario=materiel:bon-de-mariama-sans-specimen`);
    assert.equal(tenu.status, 422);
    assert.equal(tenu.corps.code, 'scenario-non-propose');
    assert.equal((await appeler('GET', '/api/apercu/historique?entite=DemandeSortie&persona=awa')).status, 400);
    assert.equal((await appeler('GET', `/api/apercu/historique?entite=${ENTITE}`)).status, 400);
  });
});

test('route : enregistrement supprimé par son scénario, dit comme tel et non comme une question de droits', async () => {
  const dossier = copie();
  // Scénario fictif de l'analyste : Awa crée une demande puis la supprime (docs/contrat-api.md, « Historique » : un
  // enregistrement supprimé n'a plus d'historique lisible, 404).
  const fichier = join(dossier, 'modules/materiel/features/demander-sortie/scenarios.json');
  const doc = JSON.parse(readFileSync(fichier, 'utf8'));
  doc.scenarios.push({
    id: 'creer-puis-supprimer', label: 'Awa crée une demande puis la supprime (fictif)', covers: ['features.demander-sortie'],
    steps: [
      { as: 'awa', create: 'DemandeSortie', name: 'jetee', with: { reference: 'DS-2027-0099', equipement: 'VID-01', quantite: 1, dateSortie: '2027-01-15', motif: 'Essai fictif' } },
      { as: 'awa', delete: 'jetee' },
    ],
  });
  writeFileSync(fichier, `${JSON.stringify(doc, null, 2)}\n`);
  await avecStudio(dossier, async (appeler) => {
    const r = await appeler('GET', `/api/apercu/historique?entite=${ENTITE}&persona=awa&scenario=materiel:creer-puis-supprimer`);
    assert.equal(r.status, 200);
    assert.equal(r.corps.historique.ok, false);
    assert.equal(r.corps.historique.raison, 'l\'enregistrement « jetee » est supprimé à la fin du scénario : son historique n\'est plus lisible (contrat d\'API)');
    // Un persona qui ne lit pas un enregistrement encore là : toujours dit comme une question de droits.
    const autre = await appeler('GET', `/api/apercu/historique?entite=${ENTITE}&persona=mariama&scenario=materiel:refus-par-le-chef`);
    assert.match(autre.corps.historique.raison, /ne lit pas cet enregistrement à la fin du scénario, donc pas son historique \(404\)$/);
  });
});

test('route : brouillon ouvert, le scénario est joué sur la copie de travail ; la relecture du brouillon porte la marque', async () => {
  await avecStudio(copie(), async (appeler) => {
    const transitionLue = async () => (await appeler('GET', `/api/apercu/historique?entite=${ENTITE}&persona=awa&scenario=materiel:refus-par-le-chef`)).corps.historique.entrees[1].phrase;
    assert.equal(await transitionLue(), '« Soumettre » : Brouillon → Soumise');
    const cycle = { sorte: 'cycle', module: 'materiel', fonctionnalite: 'demander-sortie', nom: 'workflow' };
    const f = await appeler('GET', `/api/modele/element?${new URLSearchParams(cycle)}`);
    assert.equal(f.status, 200, JSON.stringify(f.corps));
    const saisie = await appeler('POST', '/api/saisies', {
      element: cycle, empreinteElement: f.corps.empreinteElement,
      operation: { op: 'modifierTransition', module: 'materiel', fonctionnalite: 'demander-sortie', transition: 'soumettre', changements: { label: 'Envoyer au chef' } },
    });
    assert.equal(saisie.status, 200, JSON.stringify(saisie.corps));
    // La saisie ouvre le brouillon : la route joue la copie de travail, pas le projet.
    assert.equal(await transitionLue(), '« Envoyer au chef » : Brouillon → Soumise');
    const relecture = await appeler('GET', '/api/brouillon/apercu?persona=awa');
    assert.equal(relecture.status, 200, JSON.stringify(relecture.corps));
    const marques = [...(relecture.corps.ecrans ?? []), ...(relecture.corps.indirects ?? []).flatMap((g) => g.ecrans ?? [])]
      .filter((e) => e.ref === 'materiel:sortie-detail').map((e) => e.historique);
    assert.ok(marques.length >= 1, 'l\'écran du détail paraît dans la relecture');
    for (const m of marques) assert.deepEqual(m, { entite: ENTITE, label: 'Demande de sortie', creation: true });
  });
});

test('route : avec une proposition, le scénario est joué sur l\'état après ses lignes retenues', async () => {
  await avecStudio(copie(), async (appeler) => {
    const p = await appeler('POST', '/api/propositions', {
      demande: 'Renommer la transition de soumission',
      perimetre: [{ module: 'materiel', fonctionnalite: 'demander-sortie' }],
      operations: [{ op: 'modifierTransition', module: 'materiel', fonctionnalite: 'demander-sortie', transition: 'soumettre', changements: { label: 'Envoyer au chef' }, pourquoi: 'essai du panneau d\'historique' }],
    });
    assert.equal(p.status, 201, JSON.stringify(p.corps));
    const transitionLue = async (suite) => (await appeler('GET', `/api/apercu/historique?entite=${ENTITE}&persona=awa&scenario=materiel:refus-par-le-chef${suite}`)).corps.historique.entrees[1].phrase;
    assert.equal(await transitionLue(''), '« Soumettre » : Brouillon → Soumise');
    assert.equal(await transitionLue(`&proposition=${p.corps.id}`), '« Envoyer au chef » : Brouillon → Soumise');
    // Ligne non retenue : l'état d'avant.
    assert.equal(await transitionLue(`&proposition=${p.corps.id}&indices=`), '« Soumettre » : Brouillon → Soumise');
    assert.equal((await appeler('GET', `/api/apercu/historique?entite=${ENTITE}&persona=awa&proposition=x1`)).status, 400);
  });
});

