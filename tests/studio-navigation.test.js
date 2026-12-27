// Studio, relecture de l'étape 5 du chantier 14 (docs/conception-studio-echelle.md, note « Relecture de l'étape 5 :
// corrections ») : chaque cas tient une remarque de la relecture, rouge avant la correction et vert après. Fiches et
// recherche calculées par le serveur. Les parcours : clients/studio/e2e/.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { ficheElement } from '../src/studio/fiches.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { chercher, elementsDuModele } from '../src/studio/index-modele.js';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { creerVeille } from '../src/studio/flux.js';
import { empreinteEspace } from '../src/assistant/propositions.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-navigation-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (exemple, nom = exemple) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const espaces = new Map();
const espace = (p) => {
  if (!espaces.has(p)) espaces.set(p, ouvrirEspace(join(racine, 'examples', p), { catalogue: CATALOGUE }));
  return espaces.get(p);
};
const fiche = (p, element) => ficheElement(espace(p), element, { index: indexDesUtilisations(espace(p)) });
const recherche = (p, q, options) => chercher(espace(p), elementsDuModele(espace(p)), q, options);

describe('relecture de l\'étape 5 : fiches et recherche', () => {
  test('R6 : la fiche d\'un cycle dit par quels boutons de transition un écran l\'utilise', () => {
    const f = fiche('guichet-epreuve', { sorte: 'cycle', module: 'acces', fonctionnalite: 'niveau-acces', nom: 'workflow' });
    const ecran = f.utilisePar.find((l) => l.sorte === 'ecran' && l.nom === 'niveau-acces-detail');
    assert.ok(ecran, 'l\'écran niveau-acces-detail utilise le cycle');
    assert.deepEqual(ecran.transitions.map((t) => t.nom), ['soumettre', 'annuler', 'valider', 'refuser', 'prendre-en-charge', 'traiter', 'rejeter']);
  });

  test('R7 : « demande » trouve aussi des écrans, des cycles, des rôles et des règles, six par sorte au plus ; les membres en dernier', () => {
    const r = recherche('guichet-epreuve', 'demande');
    const sortes = r.groupes.map((g) => g.sorte);
    for (const s of ['entite', 'ecran', 'cycle', 'role', 'regle']) assert.ok(sortes.includes(s), `sorte ${s} attendue parmi ${sortes}`);
    assert.equal(sortes.at(-1), 'membre');
    assert.ok(r.groupes.every((g) => g.montres <= 6 && g.montres === r.resultats.filter((x) => x.sorte === g.sorte).length));
    assert.ok(r.groupes.some((g) => g.nombre > g.montres), 'des sortes tronquées : « et N autres »');
    assert.equal(r.total, r.groupes.reduce((n, g) => n + g.nombre, 0));
    const ecrans = recherche('guichet-epreuve', 'demande', { sorte: 'ecran' });
    assert.deepEqual(ecrans.groupes.map((g) => g.sorte), ['ecran']);
    assert.ok(ecrans.resultats.length > 6, 'restreinte à une sorte, la recherche en montre plus de six');
  });

  test('R11 (garde) : « fiche agent » range d\'abord l\'entité dont le libellé est exact', () => {
    const r = recherche('guichet-epreuve', 'fiche agent');
    assert.equal(r.resultats[0].sorte, 'entite');
    assert.equal(r.resultats[0].nom, 'FicheAgent');
    assert.equal(recherche('guichet-epreuve', 'fiche').groupes[0].sorte, 'entite');
  });

  test('un accès et une ouverture (matrices des droits) ont une adresse, aller et retour', () => {
    for (const [e, adresse] of [
      [{ sorte: 'acces', module: 'acces', role: 'demandeur-nord', nom: 'DemandeAcces' }, '#/modele/droits/acces/demandeur-nord?objet=DemandeAcces'],
      [{ sorte: 'ouverture', role: 'agent', module: 'acces', nom: 'demander-acces' }, '#/modele/droits/@application/agent?ouvre=acces%3Ademander-acces'],
    ]) {
      assert.equal(adresseDe(e), adresse);
      assert.deepEqual(elementDeLAdresse(adresse), e);
    }
  });

  test('un événement a une adresse, aller et retour', () => {
    const e = { sorte: 'evenement', module: 'fournitures', nom: 'DemandeCommandee' };
    assert.equal(adresseDe(e), '#/modele/automatismes/fournitures/@evenement/DemandeCommandee');
    assert.deepEqual(elementDeLAdresse(adresseDe(e)), e);
  });

  test('R10 : une règle et une fonctionnalité ont une adresse, aller et retour', () => {
    const r = recherche('epreuve-cloisonnement', 'Vue du chef');
    assert.equal(r.resultats[0].sorte, 'regle');
    assert.equal(r.resultats[0].adresse, '#/modele/regles/acces/demander-acces/vueDuChefSecurite');
    assert.deepEqual(elementDeLAdresse(r.resultats[0].adresse), { sorte: 'regle', module: 'acces', fonctionnalite: 'demander-acces', nom: 'vueDuChefSecurite' });
    assert.equal(adresseDe({ sorte: 'fonctionnalite', module: 'acces', nom: 'demander-acces' }), '#/modele/regles/acces/demander-acces');
    const f = fiche('conges', { sorte: 'role', module: 'conges', nom: 'demandeur' });
    const demande = f.entites.find((x) => x.entite === 'DemandeConge');
    assert.deepEqual(demande.filtreRegle && { module: demande.filtreRegle.module, fonctionnalite: demande.filtreRegle.fonctionnalite, nom: demande.filtreRegle.nom },
      { module: 'conges', fonctionnalite: 'saisir-demandes', nom: 'mesDemandes' });
  });
});

describe('relecture de l\'étape 5 : fichier JSON illisible', () => {
  test('R8 : le studio s\'ouvre sur un fichier illisible ; anomalie en français, fiche en 409, retour quand il est réparé', async () => {
    const d = copie('gestion-salles', 'illisible-api');
    const chemin = join(d, 'modules/reservations/domain.json');
    const texte = readFileSync(chemin, 'utf8');
    writeFileSync(chemin, texte.slice(0, 200));
    const studio = await demarrerStudio(d, { catalogue: CATALOGUE, moteur: 'simule' });
    const appeler = async (c) => { const r = await fetch(studio.base + c, { headers: { 'x-defar-jeton': studio.jeton } }); return { status: r.status, corps: await r.json().catch(() => null) }; };
    try {
      const p = await appeler('/api/projet');
      assert.equal(p.status, 200);
      const anomalies = JSON.stringify((await appeler('/api/anomalies')).corps);
      assert.match(anomalies, /JSON illisible \(ligne \d+, colonne \d+\)/);
      assert.doesNotMatch(anomalies, /Unexpected|SyntaxError/);
      const f = await appeler('/api/modele/element?sorte=entite&module=reservations&nom=Salle');
      assert.equal(f.status, 409);
      assert.match(f.corps.erreur, /domain\.json.*illisible/);
    } finally { await studio.fermer(); }
  });
});

describe('relecture de l\'étape 5 : veille du flux', () => {
  test('R8 : un état passager lu par une page (fichier illisible le temps d\'une écriture) est suivi d\'un événement quand il cesse', async () => {
    const d = copie('gestion-salles', 'veille-passager');
    const chemin = join(d, 'modules/reservations/domain.json');
    const texte = readFileSync(chemin, 'utf8');
    const publies = [];
    const veille = creerVeille(d, { catalogue: CATALOGUE, publier: (type, donnees) => publies.push([type, donnees]), delai: 50 });
    veille.demarrer();
    try {
      await new Promise((ok) => setTimeout(ok, 400));
      publies.length = 0;
      // La page lit le fichier à moitié écrit ; l'écriture s'achève avant que la veille ne compare.
      writeFileSync(chemin, texte.slice(0, 200));
      const lu = ouvrirEspace(d, { catalogue: CATALOGUE, tolerant: true });
      assert.equal(lu.illisibles.size, 1);
      veille.vu(empreinteEspace(lu), lu);
      writeFileSync(chemin, texte);
      await new Promise((ok) => setTimeout(ok, 600));
      const projet = publies.filter(([t]) => t === 'projet');
      assert.equal(projet.length, 1, JSON.stringify(publies));
      assert.deepEqual(projet[0][1].fichiers, ['modules/reservations/domain.json']);
    } finally { veille.arreter(); }
  });
});

