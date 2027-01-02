// Studio à l'échelle, étape 2 (docs/conception-studio-echelle.md, section 6 et décisions 5, 6, 9 et 14) : index
// « où est utilisé », index du modèle, fiche d'un élément, recherche, adresses, empreintes, aperçu partagé et
// routes du serveur (tailles servies sur guichet-epreuve, validation gardée par empreinte, anomalies filtrées).
// Sans navigateur.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clonerEspace, ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { REFERENCES_NOYAU } from '../src/references.js';
import { cleElement, elementVise, indexDesUtilisations } from '../src/utilisations.js';
import { contenuElement, empreinteDocument, empreinteElement, empreintesFichiers, fichiersChanges } from '../src/empreintes.js';
import { APPLICATION, adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { chercher, compteursParModule, elementsDeLIndex, elementsDuModele, entitesDuCatalogue, indexDuModele } from '../src/studio/index-modele.js';
import { ElementIntrouvable, elementDemande, ficheElement } from '../src/studio/fiches.js';
import { ElementInconnu } from '../src/studio/modele.js';
import { apercuEcran, contexteDExecution, viderContextes } from '../src/studio/apercu.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { CIBLES } from './studio-echelle/cibles.js';
import { achatsAvecAction } from './projets/actions.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const PROJETS = ['gestion-salles', 'suivi-achats', 'conges', 'epreuve-primitives', 'guichet-epreuve', 'epreuve-cloisonnement'];
const ouvrir = (p) => ouvrirEspace(join(racine, 'examples', p), { catalogue: CATALOGUE });
const cible = (cle) => CIBLES.find((c) => c.cle === cle).cible;

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-fiches-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (exemple, nom = exemple) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
async function studioSur(dossier) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
  const appeler = async (chemin) => {
    const r = await fetch(`${studio.base}${chemin}`, { headers: { 'x-defar-jeton': studio.jeton } });
    const texte = await r.text();
    return { status: r.status, octets: Buffer.byteLength(texte), corps: texte ? JSON.parse(texte) : null };
  };
  return { studio, appeler };
}
const requete = (e) => new URLSearchParams(Object.entries(e).filter(([k, v]) => ['sorte', 'module', 'nom', 'fonctionnalite', 'cycle'].includes(k) && v !== undefined)).toString();

describe('index « où est utilisé » (décision 9, section 8)', () => {
  const index = new Map();
  before(() => { for (const p of PROJETS) index.set(p, indexDesUtilisations(ouvrir(p))); });
  const causes = (p) => new Set([...index.get(p).utilisations.values()].flat().map((u) => u.cause));

  test('chaque genre de REFERENCES_NOYAU est lu par l\'index (définitions exceptées)', () => {
    const genres = new Set(Object.values(REFERENCES_NOYAU).flat().map((d) => d.genre));
    const vus = new Set(PROJETS.flatMap((p) => [...causes(p)]));
    // Les documents (document, etape, membre-qualifie) ne paraissent que dans le projet d'épreuve des documents.
    for (const l of indexDesUtilisations(ouvrir('epreuve-documents')).utilisations.values()) for (const u of l) vus.add(u.cause);
    // Les reprises (reprise : rubrique imports d'un rôle) ne paraissent que dans le projet d'épreuve de la reprise.
    for (const l of indexDesUtilisations(ouvrir('epreuve-reprise')).utilisations.values()) for (const u of l) vus.add(u.cause);
    // Une action en phrases (action) n'est lancée que dans les copies de tests/projets/actions.js.
    const avecAction = achatsAvecAction();
    try {
      for (const l of indexDesUtilisations(ouvrirEspace(avecAction.dossier, { catalogue: CATALOGUE })).utilisations.values()) for (const u of l) vus.add(u.cause);
    } finally { avecAction.effacer(); }
    // cle-action, cle-role, cle-regle et cle-reprise désignent la définition même d'une action, d'un rôle, d'une règle ou d'une reprise : pas une utilisation. cle-document
    // aussi dans documents.json, mais la clé « module:nom » de signoffs.json est l'approbation du document (étape 7).
    // expression-regles n'apparaît dans aucun projet d'exemple : éprouvé ci-dessous sur une variante.
    assert.deepEqual([...genres].filter((g) => !vus.has(g)).sort(), ['cle-action', 'cle-regle', 'cle-reprise', 'cle-role', 'expression-regles']);
    const e = ouvrir('gestion-salles');
    clonerEspace(e);
    e.fichiers.get('modules/reservations/domain.json').entities.Reservation.attributes.objet.default = { expr: { rule: 'aTraiter' } };
    const u = indexDesUtilisations(e).pour({ sorte: 'regle', module: 'reservations', nom: 'aTraiter' });
    const ligne = u.find((l) => l.source.sorte === 'entite' && l.source.nom === 'Reservation');
    assert.deepEqual(ligne?.causes, ['expression-regles']);
  });

  test('les définitions et les règles de la plateforme ne sont pas des utilisations', () => {
    const i = index.get('gestion-salles');
    assert.equal(i.pour({ sorte: 'entite', module: 'reservations', nom: 'Salle' }).some((l) => l.source.sorte === 'entite' && l.source.nom === 'Salle'), false);
    assert.equal([...i.utilisations.keys()].some((k) => /^regle\|[^|]*\|\|(currentUser|roleMembers)$/.test(k)), false);
  });

  test('extension « transition » : un bouton de transition rapporté à la transition du cycle de vie de sa fonctionnalité', () => {
    const i = index.get('gestion-salles');
    const u = i.pour({ sorte: 'transition', module: 'reservations', fonctionnalite: 'reserver-salle', cycle: 'workflow', nom: 'valider' });
    // reservation-validation vit dans valider-reservation, et fait avancer le cycle de reserver-salle.
    assert.deepEqual(u.map((l) => [l.source.sorte, l.source.nom, l.causes]).sort(), [['ecran', 'reservation-detail', ['transition']], ['ecran', 'reservation-validation', ['transition']]]);
    const m = index.get('epreuve-cloisonnement').pour({ sorte: 'transition', module: 'acces', fonctionnalite: 'demander-materiel', cycle: 'workflow', nom: 'soumettre' });
    assert.deepEqual(m.map((l) => l.source.nom).sort(), ['materiel-assistant', 'materiel-detail']);
  });

  test('extension « écran » : un lien ou une ligne de tableau rapportés à l\'écran qu\'ils ouvrent', () => {
    const u = index.get('gestion-salles').pour({ sorte: 'ecran', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'reservation-detail' });
    assert.deepEqual(u.map((l) => l.source.nom).sort(), ['planning-salles', 'reservation-list']);
    assert.ok(u.every((l) => l.causes.includes('ecran')));
  });

  test('extension « fonctionnalités d\'un rôle »', () => {
    const u = index.get('gestion-salles').pour({ sorte: 'fonctionnalite', module: 'reservations', nom: 'valider-reservation' });
    assert.deepEqual(u.map((l) => [l.source.sorte, l.source.nom]).sort(), [['role', 'directeur'], ['role', 'gestionnaire']]);
  });

  test('second saut : écran → règle (when ou filter) → membre, rôle ou entité, avec la règle passée', () => {
    const when = index.get('suivi-achats').pour({ sorte: 'membre', module: 'achats', entite: 'DemandeAchat', nom: 'total' });
    const detail = when.find((l) => l.source.sorte === 'ecran' && l.source.nom === 'demande-detail');
    assert.deepEqual(detail?.via?.map((v) => v.nom), ['devisManquant']);
    const role = index.get('epreuve-cloisonnement').pour({ sorte: 'role', module: 'acces', nom: 'chef-securite-nord' });
    assert.deepEqual(role.find((l) => l.source.nom === 'demande-detail')?.via?.map((v) => v.nom), ['vueDuChefSecurite']);
    const filtre = index.get('epreuve-primitives').pour({ sorte: 'membre', module: 'fournitures', entite: 'DemandeFourniture', nom: 'statut' });
    assert.deepEqual(filtre.find((l) => l.source.nom === 'demande-commande-list')?.via?.map((v) => v.nom), ['demandesSoumises']);
  });

  test('guichet-epreuve : rh-socle:Agent utilisé par 33 écrans ; 210 boutons de transition, 157 liens et 36 entrées de menu vers un écran', () => {
    const i = index.get('guichet-epreuve');
    const agent = i.pour({ sorte: 'entite', module: 'rh-socle', nom: 'Agent' }, { membres: true });
    assert.equal(agent.filter((l) => l.source.sorte === 'ecran').length, 33);
    const nombre = (prefixe) => [...i.utilisations].filter(([k]) => k.startsWith(prefixe)).reduce((n, [, l]) => n + l.length, 0);
    assert.equal(nombre('transition|'), 210);
    // 157 liens d'écran à écran, plus les 36 entrées de menu des fonctionnalités (relecture de l'étape 9, remarque 8).
    assert.equal(nombre('ecran|'), 157 + 36);
    assert.equal([...i.utilisations].filter(([k]) => k.startsWith('ecran|')).flatMap(([, l]) => l).filter((l) => l.source.sorte === 'fonctionnalite').length, 36);
  });

  test('les scénarios tenus à l\'écart ne sont jamais lus', () => {
    for (const p of PROJETS) {
      for (const [, liste] of index.get(p).utilisations) {
        for (const u of liste) {
          if (u.source.sorte !== 'scenario') continue;
          const doc = ouvrir(p).fichiers.get(u.fichier);
          assert.ok(!doc.scenarios.find((s) => s.id === u.source.nom)?.holdout, `${p} ${u.source.nom}`);
        }
      }
    }
  });

  test('renommages identiques avec et sans les trois descripteurs ajoutés, sur les six projets', () => {
    const ajoutes = [['roles', '/roles/*/features/*'], ['screen', '/content/**/transition'], ['screen', '/content/**/screen']];
    const sans = () => {
      const retires = [];
      for (const [sorte, motif] of ajoutes) {
        const i = REFERENCES_NOYAU[sorte].findIndex((d) => d.motif === motif);
        assert.ok(i >= 0, motif);
        retires.push([sorte, i, ...REFERENCES_NOYAU[sorte].splice(i, 1)]);
      }
      return () => { for (const [sorte, i, d] of retires.reverse()) REFERENCES_NOYAU[sorte].splice(i, 0, d); };
    };
    let n = 0;
    for (const p of PROJETS) {
      const e0 = ouvrir(p);
      const cibles = [];
      for (const [f, d] of e0.fichiers) {
        const m = /^modules\/([^/]+)\/(domain|roles|settings)\.json$/.exec(f);
        if (m?.[2] === 'domain') {
          for (const [en, def] of Object.entries(d.entities ?? {})) {
            cibles.push({ genre: 'entite', module: m[1], ancien: en, nouveau: `${en}Bis` });
            const membres = Object.keys({ ...def.attributes, ...def.relations });
            for (const a of membres.slice(0, 2)) cibles.push({ genre: 'membre', module: m[1], entite: en, ancien: a, nouveau: `${a}Bis` });
          }
        }
        if (m?.[2] === 'roles') for (const r of Object.keys(d.roles ?? {})) cibles.push({ genre: 'role', module: m[1], ancien: r, nouveau: `${r}-bis` });
        if (m?.[2] === 'settings') for (const r of Object.keys(d.settings ?? {})) cibles.push({ genre: 'parametre', module: m[1], ancien: r, nouveau: `${r}Bis` });
        const r = /^modules\/([^/]+)\/features\/[^/]+\/rules\.json$/.exec(f)?.[1];
        if (r) for (const nom of Object.keys(d.rules ?? {})) cibles.push({ genre: 'regle', module: r, ancien: nom, nouveau: `${nom}Bis` });
      }
      const renommer = (c) => {
        try { return JSON.stringify([...appliquerOperations(e0, [{ op: 'renommer', ...c }]).espace.fichiers].sort()); } catch (err) { return `refus : ${err.message}`; }
      };
      for (const c of cibles) {
        const avec = renommer(c);
        const remettre = sans();
        let sansEux;
        try { sansEux = renommer(c); } finally { remettre(); }
        assert.equal(avec, sansEux, `${p} ${JSON.stringify(c)}`);
        n += 1;
      }
    }
    assert.ok(n > 400, `${n} renommages comparés`);
  });

  test('élément d\'un lieu : membre et transition visés, pour ouvrir une anomalie', () => {
    const e = ouvrir('gestion-salles');
    assert.deepEqual(elementVise(e, 'modules/reservations/domain.json', '/entities/Salle/attributes/capacite/min'), { sorte: 'membre', module: 'reservations', entite: 'Salle', nom: 'capacite' });
    assert.equal(elementVise(e, 'modules/reservations/features/reserver-salle/workflow.json', '/transitions/2/to').sorte, 'transition');
    assert.equal(elementVise(e, 'inconnu.json', '/x'), null);
  });
});

describe('index du modèle, recherche, adresses et empreintes (décisions 3, 4, 5 et 14)', () => {
  test('index : aller-retour sur les six projets ; nombres de guichet-epreuve', () => {
    for (const p of PROJETS) {
      const e = ouvrir(p);
      const elements = elementsDuModele(e);
      const index = indexDuModele(e, { elements });
      assert.deepEqual(elementsDeLIndex(JSON.parse(JSON.stringify(index))), elements, p);
      assert.match(index.empreinte, /^[0-9a-f]{64}$/);
      for (const x of elements) if (x.empreinte !== undefined) assert.match(x.empreinte, /^[0-9a-f]{12}$/);
    }
    const compte = (s) => elementsDuModele(ouvrir('guichet-epreuve')).filter((x) => x.sorte === s).length;
    assert.deepEqual(['module', 'entite', 'ecran', 'cycle', 'roleApplicatif'].map(compte), [7, 45, 69, 30, 12]);
    const k = compteursParModule(elementsDuModele(ouvrir('gestion-salles')));
    assert.deepEqual(k, [{ module: 'reservations', entites: 3, fonctionnalites: 3, cycles: 1, ecrans: 7, roles: 3, automatismes: 0, parametres: 0 }]);
  });

  test('recherche : une entité, un attribut, une transition, rien', () => {
    const e = ouvrir('guichet-epreuve');
    const elements = elementsDuModele(e);
    const fiche = chercher(e, elements, 'FicheAgent');
    assert.deepEqual([fiche.resultats[0].sorte, fiche.resultats[0].nom, fiche.resultats[0].adresse], ['entite', 'FicheAgent', '#/modele/objets/guichet/FicheAgent']);
    const s = ouvrir('gestion-salles');
    const capacite = chercher(s, elementsDuModele(s), 'capacité');
    const membre = capacite.resultats.find((r) => r.sorte === 'membre');
    assert.deepEqual([membre.entite, membre.nom, membre.adresse], ['Salle', 'capacite', '#/modele/objets/reservations/Salle?membre=capacite']);
    const valider = chercher(s, elementsDuModele(s), 'valider');
    assert.ok(valider.resultats.some((r) => r.sorte === 'transition' && r.nom === 'valider' && r.adresse === '#/modele/cycles/reservations/reserver-salle/workflow/valider'));
    assert.deepEqual(chercher(e, elements, 'zzzqqq'), { q: 'zzzqqq', total: 0, resultats: [], groupes: [] });
    assert.ok(chercher(e, elements, 'a').resultats.length <= 50, 'au plus 50 résultats');
  });

  test('adresses de chaque sorte, aller et retour ; rôles applicatifs sous @application', () => {
    const exemples = [
      { sorte: 'module', module: 'reservations', nom: 'reservations' },
      { sorte: 'entite', module: 'reservations', nom: 'Salle' },
      { sorte: 'membre', module: 'reservations', entite: 'Salle', nom: 'capacite' },
      { sorte: 'cycle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'workflow' },
      { sorte: 'transition', module: 'reservations', fonctionnalite: 'reserver-salle', cycle: 'workflow', nom: 'valider' },
      { sorte: 'ecran', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'reservation-detail' },
      { sorte: 'droits', module: 'reservations' },
      { sorte: 'role', module: 'reservations', nom: 'gestionnaire' },
      { sorte: 'roleApplicatif', nom: 'responsable-site' },
      { sorte: 'parametre', module: 'conges', nom: 'delaiPrevenance' },
      { sorte: 'structure', nom: 'SITE-NORD' },
      { sorte: 'automatisme', module: 'conges', fonctionnalite: 'saisir-demandes', nom: 'classement' },
    ];
    for (const e of exemples) {
      const a = adresseDe(e);
      assert.ok(a?.startsWith('#/modele/'), JSON.stringify(e));
      assert.deepEqual(elementDeLAdresse(a), e, a);
    }
    assert.equal(adresseDe({ sorte: 'roleApplicatif', nom: 'x' }), `#/modele/droits/${APPLICATION}/x`);
    assert.equal(adresseDe({ sorte: 'regle', module: 'm', nom: 'r' }), null);
    assert.equal(adresseDe({ sorte: 'ecran', module: 'rh-socle', nom: 'x' }), null);
    for (const faux of ['', '#/', '#/modele/objets', '#/modele/objets/a/b/c', '#/modele/inconnue/x', '#/modele/droits/@application', '#/modele/objets/%E0%A4%A']) assert.equal(elementDeLAdresse(faux), null, faux);
    // Une adresse vise un nom : après un renommage, elle ne désigne plus rien (la fiche répond « introuvable »).
    const s = ouvrir('gestion-salles');
    const { espace: apres } = appliquerOperations(s, [{ op: 'renommer', genre: 'entite', module: 'reservations', ancien: 'Salle', nouveau: 'Piece' }]);
    const vise = elementDeLAdresse('#/modele/objets/reservations/Salle');
    assert.throws(() => ficheElement(apres, vise, { index: indexDesUtilisations(apres) }), ElementIntrouvable);
    assert.equal(ficheElement(apres, elementDeLAdresse('#/modele/objets/reservations/Piece'), { index: indexDesUtilisations(apres) }).nom, 'Piece');
  });

  test('empreintes : par fichier et par élément ; celle d\'un élément ne bouge pas quand un autre fichier change', () => {
    const e = ouvrir('gestion-salles');
    const salle = { sorte: 'entite', module: 'reservations', nom: 'Salle' };
    const ecran = { sorte: 'ecran', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'reservation-detail' };
    const avant = { fichiers: empreintesFichiers(e), salle: empreinteElement(e, salle), ecran: empreinteElement(e, ecran) };
    const { espace: apres } = appliquerOperations(e, [{ op: 'modifierAttribut', module: 'reservations', entite: 'Reservation', attribut: 'objet', changements: { label: 'Objet de la réunion' } }]);
    assert.deepEqual(fichiersChanges(avant.fichiers, empreintesFichiers(apres)), ['modules/reservations/domain.json']);
    assert.equal(empreinteElement(apres, salle), avant.salle, 'Salle, dans le même fichier, n\'a pas changé');
    assert.equal(empreinteElement(apres, ecran), avant.ecran);
    assert.notEqual(empreinteElement(apres, { sorte: 'entite', module: 'reservations', nom: 'Reservation' }), empreinteElement(e, { sorte: 'entite', module: 'reservations', nom: 'Reservation' }));
    assert.equal(contenuElement(e, { sorte: 'entite', module: 'reservations', nom: 'Absente' }), undefined);
    assert.deepEqual(fichiersChanges(new Map([['a', '1'], ['b', '2']]), new Map([['b', '3'], ['c', '4']])), ['a', 'b', 'c']);
  });
});

describe('fiche d\'un élément (décision 5, section 6)', () => {
  test('requête contrôlée : sorte inconnue, nom illisible, fonctionnalité exigée', () => {
    assert.throws(() => elementDemande({ sorte: 'inconnue' }), ElementInconnu);
    assert.throws(() => elementDemande({ sorte: 'entite', module: 'reservations', nom: '../x' }), ElementInconnu);
    assert.throws(() => elementDemande({ sorte: 'ecran', module: 'reservations', nom: 'x' }), ElementInconnu);
    assert.deepEqual(elementDemande({ sorte: 'roleApplicatif', nom: 'admin' }), { sorte: 'roleApplicatif', nom: 'admin' });
    assert.deepEqual(elementDemande(new URLSearchParams('sorte=module&module=reservations')), { sorte: 'module', module: 'reservations', nom: 'reservations' });
  });

  test('fiche d\'une entité : relations entrantes groupées, cycles, accès, Utilisé par ; écran sans rendu', () => {
    const e = ouvrir('gestion-salles');
    const index = indexDesUtilisations(e);
    const salle = ficheElement(e, { sorte: 'entite', module: 'reservations', nom: 'Salle' }, { index });
    assert.equal(salle.adresse, '#/modele/objets/reservations/Salle');
    assert.match(salle.empreinte, /^[0-9a-f]{64}$/);
    assert.deepEqual(salle.relationsEntrantes.map((r) => [r.entite, r.relations.map((x) => x.nom)]), [['Reservation', ['salle']]]);
    assert.ok(salle.utilisePar.some((l) => l.sorte === 'ecran' && l.nom === 'salle-list'));
    assert.ok(salle.utilisePar.every((l) => !('adresse' in l) && l.label));
    assert.ok(!salle.utilisePar.some((l) => l.sorte === 'entite' && l.nom === 'Reservation' && l.causes.every((c) => c === 'entite')), 'une relation entrante n\'est pas redite');
    const reservation = ficheElement(e, { sorte: 'entite', module: 'reservations', nom: 'Reservation' }, { index });
    assert.deepEqual(reservation.cycles.map((c) => c.nom), ['workflow']);
    assert.ok(reservation.acces.length > 0);
    const ecran = ficheElement(e, { sorte: 'ecran', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'reservation-detail' }, { index });
    assert.equal(ecran.html, undefined, 'le rendu d\'un écran se lit à part (GET /api/modele/apercu)');
    const transition = ficheElement(e, { sorte: 'transition', module: 'reservations', fonctionnalite: 'reserver-salle', cycle: 'workflow', nom: 'valider' }, { index });
    assert.deepEqual(transition.utilisePar.map((l) => l.nom).sort(), ['reservation-detail', 'reservation-validation']);
    const agent = ficheElement(ouvrir('guichet-epreuve'), { sorte: 'entite', module: 'rh-socle', nom: 'Agent' }, { index: indexDesUtilisations(ouvrir('guichet-epreuve')) });
    assert.equal(agent.catalogue, true);
    assert.equal(agent.utilisePar.filter((l) => l.sorte === 'ecran').length, 33);
    assert.throws(() => ficheElement(e, { sorte: 'entite', module: 'reservations', nom: 'Absente' }, { index }), ElementIntrouvable);
    assert.throws(() => ficheElement(e, { sorte: 'module', module: 'absent', nom: 'absent' }, { index }), ElementIntrouvable);
  });

  test('chaque élément de l\'index des six projets a sa fiche, avec son adresse', () => {
    for (const p of PROJETS) {
      const e = ouvrir(p);
      const index = indexDesUtilisations(e);
      for (const x of elementsDuModele(e)) {
        const f = ficheElement(e, x, { index });
        assert.equal(f.sorte, x.sorte, `${p} ${cleElement(x)}`);
        assert.equal(f.adresse, adresseDe(x), `${p} ${cleElement(x)}`);
        assert.ok(Array.isArray(f.utilisePar));
      }
    }
  });
});

describe('aperçu partagé (décision 6)', () => {
  test('les maquettes ne font que lire le moteur : un seul moteur par état du modèle', async () => {
    viderContextes();
    const e = ouvrir('suivi-achats');
    const contexte = await contexteDExecution(e, CATALOGUE);
    const instantane = () => JSON.stringify([...contexte.moteur.magasin.tables].filter(([, t]) => t.size).sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, t]) => [n, [...t.values()]]));
    const avant = instantane();
    const ecran = { module: 'achats', fonctionnalite: 'demander-achat', ecran: 'demande-detail' };
    for (const persona of Object.keys(contexte.essai.personas)) {
      const r = await apercuEcran(e, ecran, { catalogue: CATALOGUE, persona });
      assert.ok(r.persona === persona || r.indisponible, persona);
    }
    assert.ok(contexte.pages.size > 0, 'les pages ont été tirées du moteur partagé');
    assert.equal(instantane(), avant, 'le moteur est intact après les aperçus');
    assert.equal(await contexteDExecution(e, CATALOGUE), contexte, 'même contexte à empreinte égale');
    const { espace: apres } = appliquerOperations(e, [{ op: 'modifierAttribut', module: 'achats', entite: 'DemandeAchat', attribut: 'objet', changements: { label: 'Objet de l\'achat' } }]);
    assert.notEqual(await contexteDExecution(apres, CATALOGUE), contexte, 'un autre état, un autre contexte');
    viderContextes();
  });
});

describe('routes du serveur (section 6)', () => {
  test('guichet-epreuve : tailles servies sous les cibles ; validation gardée par empreinte', async () => {
    const dossier = copie('guichet-epreuve', 'guichet');
    const { studio, appeler } = await studioSur(dossier);
    try {
      const projet = await appeler('/api/projet');
      assert.equal(projet.status, 200);
      assert.ok(projet.octets <= cible('api.projet.octets'), `/api/projet : ${projet.octets} octets`);
      assert.deepEqual(Object.keys(projet.corps).sort(), ['app', 'besoin', 'brouillon', 'capacites', 'cible', 'compteurs', 'differees', 'empreinte', 'operationsTypes', 'porteesSansEffet', 'validation', 'vues']);
      assert.deepEqual(Object.keys(projet.corps.validation).sort(), ['avertissements', 'erreurs', 'valide']);
      const index = await appeler('/api/modele/index');
      assert.ok(index.octets <= cible('api.index.octets'), `index : ${index.octets} octets`);
      assert.equal(index.corps.empreinte, projet.corps.empreinte);
      // Chaque fiche de l'index, plus celles des droits de chaque module et de l'entité du catalogue la plus citée.
      const demandes = [...elementsDeLIndex(index.corps), { sorte: 'entite', module: 'rh-socle', nom: 'Agent' }];
      let plusLourde = 0;
      for (const x of demandes) {
        const f = await appeler(`/api/modele/element?${requete(x)}`);
        assert.equal(f.status, 200, `${cleElement(x)} : ${JSON.stringify(f.corps)}`);
        plusLourde = Math.max(plusLourde, f.octets);
      }
      assert.ok(plusLourde <= cible('api.fiche.octets'), `fiche la plus lourde : ${plusLourde} octets`);
      let droits = 0;
      for (const m of index.corps.modules) droits = Math.max(droits, (await appeler(`/api/modele/element?sorte=droits&module=${m.nom}`)).octets);
      assert.ok(droits <= cible('api.droitsModule.octets'), `droits d'un module : ${droits} octets`);
      // Validation : une seule analyse tant que l'empreinte ne change pas, une de plus après une écriture.
      const analyses = studio.analyses();
      await appeler('/api/projet');
      await appeler('/api/anomalies');
      await appeler('/api/modele/recherche?q=fiche');
      assert.equal(studio.analyses(), analyses);
      const fichier = join(dossier, 'modules/guichet/domain.json');
      const domaine = JSON.parse(readFileSync(fichier, 'utf8'));
      domaine.entities.FicheAgent.label.singular = 'Fiche d\'un agent';
      writeFileSync(fichier, `${JSON.stringify(domaine, null, 2)}\n`);
      const relu = await appeler('/api/projet');
      assert.equal(studio.analyses(), analyses + 1);
      assert.notEqual(relu.corps.empreinte, projet.corps.empreinte);
      // Une fiche demandée par son adresse : introuvable après un renommage, sorte inconnue refusée.
      assert.equal((await appeler('/api/modele/element?sorte=entite&module=guichet&nom=Absente')).status, 404);
      assert.equal((await appeler('/api/modele/element?sorte=inconnue')).status, 400);
      assert.equal((await appeler(`/api/modele/recherche?q=${'x'.repeat(121)}`)).status, 400);
      const r = await appeler('/api/modele/recherche?q=FicheAgent');
      assert.equal(r.corps.resultats[0].nom, 'FicheAgent');
    } finally { await studio.fermer(); }
  });

  test('anomalies filtrables par gravité, module et fonctionnalité, avec l\'élément qu\'elles visent', async () => {
    const dossier = copie('suivi-achats', 'achats-mute');
    const domaine = join(dossier, 'modules/achats/domain.json');
    const d = JSON.parse(readFileSync(domaine, 'utf8'));
    const [entite, def] = Object.entries(d.entities).find(([, x]) => Object.keys(x.relations ?? {}).length);
    const [relation] = Object.keys(def.relations);
    def.relations[relation].target = 'Inexistante';
    writeFileSync(domaine, JSON.stringify(d, null, 2));
    const roles = join(dossier, 'modules/budget/roles.json');
    const r = JSON.parse(readFileSync(roles, 'utf8'));
    const [role] = Object.keys(r.roles);
    r.roles[role].features = [...(r.roles[role].features ?? []), 'fonctionnalite-absente'];
    writeFileSync(roles, JSON.stringify(r, null, 2));
    const { studio, appeler } = await studioSur(dossier);
    try {
      const toutes = (await appeler('/api/anomalies')).corps;
      assert.ok(toutes.erreurs >= 2, JSON.stringify(toutes.anomalies.map((a) => a.code)));
      assert.equal(toutes.total, toutes.anomalies.length);
      const achats = (await appeler('/api/anomalies?module=achats')).corps;
      assert.ok(achats.anomalies.length >= 1 && achats.anomalies.every((a) => a.fichier.startsWith('modules/achats/')));
      const budget = (await appeler('/api/anomalies?module=budget&gravite=erreur')).corps;
      assert.ok(budget.anomalies.length >= 1 && budget.anomalies.every((a) => a.fichier.startsWith('modules/budget/') && a.gravite === 'erreur'));
      assert.deepEqual(budget.filtres, { gravite: 'erreur', module: 'budget', fonctionnalite: null });
      const relationCassee = achats.anomalies.find((a) => a.element?.sorte === 'membre');
      assert.deepEqual(relationCassee?.element, { sorte: 'membre', module: 'achats', entite, nom: relation });
      assert.ok(relationCassee.lieu);
      assert.equal((await appeler('/api/anomalies?module=achats&fonctionnalite=demander-achat')).corps.anomalies.length, 0);
      assert.equal((await appeler('/api/anomalies?fonctionnalite=demander-achat')).status, 400);
      const projet = (await appeler('/api/projet')).corps;
      assert.deepEqual([projet.validation.valide, projet.validation.erreurs], [false, toutes.erreurs]);
      assert.equal(projet.validation.anomalies, undefined, 'les anomalies passent sur leur route');
    } finally { await studio.fermer(); }
  });
});

describe('index et fiches : cas relevés à la relecture des étapes 2 et 3', () => {
  const muter = (p, changer) => { const e = clonerEspace(ouvrir(p)); changer((f) => e.fichiers.get(f), e); return e; };

  test('un bouton de transition est rattaché au cycle qui la porte, même dans une autre fonctionnalité (six projets)', () => {
    for (const p of PROJETS) {
      const e = ouvrir(p);
      let presents = 0;
      for (const [f, d] of e.fichiers) if (/\/screens\/[^/]+\.json$/.test(f)) presents += (JSON.stringify(d).match(/"transition":"/g) ?? []).length;
      const rattaches = [...indexDesUtilisations(e).utilisations].filter(([k]) => k.startsWith('transition|')).reduce((n, [, l]) => n + l.filter((u) => u.cause === 'transition').length, 0);
      assert.equal(rattaches, presents, `${p} : boutons rattachés`);
    }
    // suivi-achats : refuser, viser et approuver, posés sur des écrans d'une autre fonctionnalité que leur cycle.
    const achats = indexDesUtilisations(ouvrir('suivi-achats'));
    const lignes = [...achats.utilisations].filter(([k]) => k.startsWith('transition|')).flatMap(([k, l]) => l.map((u) => [k.split('|')[2], u.source.fonctionnalite]));
    assert.ok(lignes.some(([cycle, ecran]) => cycle !== ecran), 'au moins un bouton hors de la fonctionnalité de son cycle');
  });

  test('libellé de transition changé : les écrans de ses boutons restent rapportés à la transition (revue : étape 6)', () => {
    const transition = { sorte: 'transition', module: 'reservations', fonctionnalite: 'reserver-salle', cycle: 'workflow', nom: 'valider' };
    const e = muter('gestion-salles', (lire) => { lire('modules/reservations/features/reserver-salle/workflow.json').transitions.find((t) => t.id === 'valider').label = 'Accepter'; });
    const index = indexDesUtilisations(e);
    assert.deepEqual(index.pour(transition).map((l) => l.source.nom).sort(), ['reservation-detail', 'reservation-validation']);
    const fiche = ficheElement(e, transition, { index });
    assert.equal(fiche.label, 'Accepter');
    assert.deepEqual(fiche.utilisePar.map((l) => l.nom).sort(), ['reservation-detail', 'reservation-validation']);
  });

  test('fiche d\'une règle : même « Utilisé par » avec ou sans sa fonctionnalité', () => {
    let n = 0;
    for (const p of ['gestion-salles', 'suivi-achats', 'conges']) {
      const e = ouvrir(p);
      const index = indexDesUtilisations(e);
      for (const [f, d] of e.fichiers) {
        const m = /^modules\/([^/]+)\/features\/([^/]+)\/rules\.json$/.exec(f);
        if (!m) continue;
        for (const nom of Object.keys(d.rules ?? {})) {
          const sans = ficheElement(e, { sorte: 'regle', module: m[1], nom }, { index });
          const avec = ficheElement(e, { sorte: 'regle', module: m[1], fonctionnalite: m[2], nom }, { index });
          assert.deepEqual(avec.utilisePar, sans.utilisePar, `${p} ${nom}`);
          assert.equal(avec.fonctionnalite, m[2]);
          n += sans.utilisePar.length;
        }
      }
    }
    assert.ok(n > 20, `${n} lignes d'« Utilisé par » comparées`);
    const e = ouvrir('gestion-salles');
    const capacite = ficheElement(e, { sorte: 'regle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'capaciteMax' }, { index: indexDesUtilisations(e) });
    assert.ok(capacite.utilisePar.length > 0, 'capaciteMax est citée');
  });

  test('empreinte d\'une fiche : elle change avec ce que la fiche montre, même tiré d\'un autre fichier', () => {
    const fiche = (e, x) => ficheElement(e, x, { index: indexDesUtilisations(e) });
    const salle = { sorte: 'entite', module: 'reservations', nom: 'Salle' };
    const ecran = { sorte: 'ecran', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'reservation-detail' };
    const e0 = ouvrir('gestion-salles');
    const avant = { salle: fiche(e0, salle), ecran: fiche(e0, ecran) };
    assert.match(avant.salle.empreinte, /^[0-9a-f]{64}$/);
    assert.equal(avant.salle.empreinteElement, empreinteElement(e0, salle), 'l\'empreinte du contenu propre reste servie à part');
    assert.notEqual(avant.salle.empreinte, avant.salle.empreinteElement);
    // (1) Libellé d'un attribut, dans domain.json : le rendu de l'écran change, l'écran lui-même non.
    const e1 = muter('gestion-salles', (lire) => { lire('modules/reservations/domain.json').entities.Reservation.attributes.objet.label = 'Objet de la réunion'; });
    const ecran1 = fiche(e1, ecran);
    assert.equal(ecran1.empreinteElement, avant.ecran.empreinteElement);
    assert.notEqual(ecran1.empreinte, avant.ecran.empreinte, 'rendu de l\'écran changé');
    // (2) Relation entrante ajoutée sur TypeSalle ; (3) accès du demandeur à Salle retiré dans roles.json.
    const e2 = muter('gestion-salles', (lire) => { lire('modules/reservations/domain.json').entities.TypeSalle.relations = { salles: { kind: 'association', target: 'Salle', label: 'Salles' } }; });
    const e3 = muter('gestion-salles', (lire) => { delete lire('modules/reservations/roles.json').roles.demandeur.entities.Salle; });
    for (const [cas, e] of [['relation entrante', e2], ['accès retiré', e3]]) {
      const f = fiche(e, salle);
      assert.notEqual(f.empreinte, avant.salle.empreinte, cas);
      assert.equal(f.empreinteElement, avant.salle.empreinteElement, `${cas} : contenu propre inchangé`);
    }
    // Une écriture qui ne touche pas ce que montre la fiche la laisse telle quelle.
    const e4 = muter('gestion-salles', (lire) => { lire('modules/reservations/domain.json').entities.TypeSalle.attributes.libelle.label = 'Libellé du type'; });
    assert.equal(fiche(e4, salle).empreinte, avant.salle.empreinte);
    // L'empreinte ne dépend pas d'elle-même : la fiche servie, cette empreinte retirée, hache à la même valeur.
    const { empreinte, ...reste } = avant.salle;
    assert.equal(empreinteDocument(reste), empreinte);
    // Un contenu changé que la fiche ne montre pas (les rôles d'app.json, page « Application ») la périme aussi : sans
    // cela le serveur la dirait inchangée, et la saisie suivante partirait d'une empreinte dépassée.
    const e5 = muter('gestion-salles', (lire) => { Object.values(lire('app.json').roles)[0].description = 'Autre description'; });
    const application = { sorte: 'application' };
    assert.notEqual(fiche(e5, application).empreinte, fiche(e0, application).empreinte);
    // Un élément sans contenu (projet sans rôle applicatif) a la même empreinte, nulle, sur sa fiche et à la garde.
    const e6 = muter('gestion-salles', (lire) => { delete lire('app.json').roles; });
    assert.deepEqual([fiche(e6, { sorte: 'droitsApplication' }).empreinteElement, empreinteElement(e6, { sorte: 'droitsApplication' })], [null, null]);
  });

  test('un élément listé par l\'index s\'ouvre, même dans un projet invalide (mutations de gestion-salles)', () => {
    const M = 'modules/reservations';
    const mutations = {
      roleApplicatifNull: (lire) => { lire('app.json').roles = { ...lire('app.json').roles, x: null }; },
      cibleNombre: (lire) => { lire(`${M}/domain.json`).entities.Reservation.relations.salle.target = 42; },
      entiteNull: (lire) => { lire(`${M}/domain.json`).entities.Salle = null; },
      attributNull: (lire) => { lire(`${M}/domain.json`).entities.Salle.attributes.nom = null; },
      roleNull: (lire) => { lire(`${M}/roles.json`).roles.directeur = null; },
      parametreNull: (lire, e) => { e.fichiers.set(`${M}/settings.json`, { settings: { delai: null, plafond: { type: 'integer', default: 3, label: 'Plafond' } } }); },
      fonctionnaliteOrpheline: (_l, e) => { e.fichiers.set(`${M}/features/fantome/screens/x.json`, { id: 'x', title: 'X', content: [] }); },
      ecranNull: (_l, e) => { e.fichiers.set(`${M}/features/reserver-salle/screens/reservation-detail.json`, null); },
      moduleOrphelin: (_l, e) => { e.fichiers.set('modules/fantome/domain.json', { entities: { A: { label: { singular: 'A' }, attributes: { n: { type: 'text' } } } } }); },
    };
    for (const [nom, changer] of Object.entries(mutations)) {
      const e = muter('gestion-salles', changer);
      const index = indexDesUtilisations(e);
      const elements = elementsDuModele(e);
      assert.ok(elements.length > 0, nom);
      for (const x of elements) {
        let f;
        assert.doesNotThrow(() => { f = ficheElement(e, x, { index }); }, `${nom} : ${cleElement(x)}`);
        assert.equal(f.sorte, x.sorte, `${nom} : ${cleElement(x)}`);
      }
    }
    // Ce qui n'est pas une définition n'est pas listé : la fiche le refuse (404), comme un élément absent.
    const nul = muter('gestion-salles', mutations.roleApplicatifNull);
    assert.equal(elementsDuModele(nul).some((x) => x.sorte === 'roleApplicatif' && x.nom === 'x'), false);
    assert.throws(() => ficheElement(nul, { sorte: 'roleApplicatif', nom: 'x' }, { index: indexDesUtilisations(nul) }), ElementIntrouvable);
    // Une fonctionnalité sans feature.json, un module sans module.json : une fiche minimale qui le dit.
    const orpheline = muter('gestion-salles', mutations.fonctionnaliteOrpheline);
    const fantome = ficheElement(orpheline, { sorte: 'fonctionnalite', module: 'reservations', nom: 'fantome' }, { index: indexDesUtilisations(orpheline) });
    assert.deepEqual([fantome.incomplet, fantome.ecrans.map((x) => x.nom)], ['sans feature.json', ['x']]);
    const module = muter('gestion-salles', mutations.moduleOrphelin);
    assert.equal(ficheElement(module, { sorte: 'module', module: 'fantome', nom: 'fantome' }, { index: indexDesUtilisations(module) }).incomplet, 'sans module.json');
  });

  test('route de la fiche : empreinte en ETag, 304 tant que ce que montre la fiche ne change pas', async () => {
    const dossier = copie('gestion-salles', 'fiche-etag');
    const { studio } = await studioSur(dossier);
    const lire = (etag) => fetch(`${studio.base}/api/modele/element?sorte=entite&module=reservations&nom=Salle`, { headers: { 'x-defar-jeton': studio.jeton, ...(etag ? { 'if-none-match': etag } : {}) } });
    try {
      const r1 = await lire();
      const fiche = await r1.json();
      assert.equal(r1.headers.get('etag'), `"${fiche.empreinte}"`);
      const r2 = await lire(r1.headers.get('etag'));
      assert.equal(r2.status, 304);
      assert.equal((await r2.text()).length, 0);
      // Accès du demandeur à Salle retiré dans roles.json : la fiche de Salle change, son contenu propre non.
      const fichier = join(dossier, 'modules/reservations/roles.json');
      const roles = JSON.parse(readFileSync(fichier, 'utf8'));
      delete roles.roles.demandeur.entities.Salle;
      writeFileSync(fichier, `${JSON.stringify(roles, null, 2)}\n`);
      const r3 = await lire(r1.headers.get('etag'));
      assert.equal(r3.status, 200);
      const apres = await r3.json();
      assert.notEqual(apres.empreinte, fiche.empreinte);
      assert.equal(apres.empreinteElement, fiche.empreinteElement);
    } finally { await studio.fermer(); }
  });

  test('entité du catalogue : cherchable, avec son adresse, et portée par l\'index', () => {
    const e = ouvrir('guichet-epreuve');
    const elements = elementsDuModele(e);
    const r = chercher(e, elements, 'Agent');
    const agent = r.resultats.find((x) => x.sorte === 'entite' && x.module === 'rh-socle' && x.nom === 'Agent');
    assert.ok(agent, JSON.stringify(r.resultats.slice(0, 5)));
    assert.equal(agent.adresse, '#/modele/objets/rh-socle/Agent');
    assert.equal(agent.catalogue, true);
    const fiche = ficheElement(e, { sorte: 'entite', module: 'rh-socle', nom: 'Agent' }, { index: indexDesUtilisations(e) });
    assert.equal(fiche.adresse, '#/modele/objets/rh-socle/Agent');
    // Une entité du catalogue qu'aucune relation du projet ne vise n'est pas proposée (Structure dans gestion-salles).
    const s = ouvrir('gestion-salles');
    assert.ok(chercher(s, elementsDuModele(s), 'Agent').resultats.some((x) => x.catalogue && x.nom === 'Agent'));
    assert.equal(chercher(s, elementsDuModele(s), 'Structure').resultats.some((x) => x.catalogue), false);
    // L'index les porte à part (étape 4 : la colonne « Objets gérés » les montre sous leur module du catalogue),
    // hors des compteurs et de l'aller-retour des éléments.
    const index = indexDuModele(e, { elements });
    assert.deepEqual(index.entitesCatalogue.map((x) => `${x.module}:${x.nom}`), ['rh-socle:Agent', 'rh-socle:Structure']);
    assert.equal(index.entitesCatalogue[0].label, agent.label);
    assert.equal(elementsDeLIndex(index).some((x) => x.module === 'rh-socle'), false);
    const sans = ouvrir('epreuve-primitives');
    assert.equal('entitesCatalogue' in indexDuModele(sans, { elements: elementsDuModele(sans) }), entitesDuCatalogue(sans, elementsDuModele(sans)).length > 0);
  });

  test('aperçu partagé : un autre contexte quand une implémentation ou le catalogue change', async () => {
    viderContextes();
    const dossier = copie('gestion-salles', 'apercu-implementations');
    const catalogue = join(temporaire, 'catalogue-apercu');
    cpSync(CATALOGUE, catalogue, { recursive: true });
    const e = ouvrirEspace(dossier, { catalogue });
    const c1 = await contexteDExecution(e, catalogue);
    assert.equal(await contexteDExecution(e, catalogue), c1);
    const impl = join(dossier, 'modules/reservations/implementations/reference/rules.pasDeChevauchement.js');
    writeFileSync(impl, `${readFileSync(impl, 'utf8')}\n// modifiée\n`);
    const c2 = await contexteDExecution(e, catalogue);
    assert.notEqual(c2, c1, 'implémentation modifiée : nouveau moteur');
    const domaine = join(catalogue, 'rh-socle/domain.json');
    writeFileSync(domaine, `${readFileSync(domaine, 'utf8')}\n`);
    assert.notEqual(await contexteDExecution(e, catalogue), c2, 'catalogue modifié : nouveau contexte');
    viderContextes();
  });
});
