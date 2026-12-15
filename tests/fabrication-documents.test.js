// Familles de contrôles dérivés du chantier 18 (docs/conception-documents.md, sections 10 et 14) : la famille
// « historique » (étape 2), vérifiée par mutation du moteur de référence qui joue gestion-salles et suivi-achats.
// Chaque mutant imite une cible fautive (nom résolu à la lecture, motif non copié, acte sans entrée, route servie
// sans la règle de la fiche, valeurs servies sans filtre ni mise en forme, ancien approbateur refusé, approbateur
// d'un circuit clos qui ne lit plus) et doit faire échouer au moins un contrôle de la famille ; le moteur sain les
// passe tous. La famille « documents » (étape 5) est vérifiée de même sur epreuve-documents, contre un oracle sain
// (l'exécution de référence du même modèle) ; la famille « numerotation » viendra avec l'étape 8. La section
// « Historique des actes » du bon et sa ligne fixe sur la conservation (section 10) sont vérifiées à la fin.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { jouerControles, FAMILLES } from '../src/fabrication/controles.js';
import { decrireHistorique, historiqueEnMarkdown, LIGNE_CONSERVATION } from '../src/fabrication/bon-historique.js';
import { fabriquer } from '../src/fabrication/chaine.js';
import { bonEnMarkdown } from '../src/fabrication/bon.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const FAMILLE = 'historique';

async function charger(nom) {
  const projet = await chargerProjet(join(racine, 'examples', nom), { catalogue: CATALOGUE });
  const { modele, essai } = resoudreProjet(projet);
  const { implementations } = await chargerImplementations(projet, modele);
  return { modele, essai, implementations };
}
const salles = await charger('gestion-salles');
const achats = await charger('suivi-achats');

/**
 * Joue la famille sur le moteur de référence altéré : `modele` est celui du moteur et des contrôles ;
 * `alterer(moteur)` est appelé après chaque réinitialisation (le magasin est neuf) ; `envelopper(traiter)`
 * remplace le routeur de l'API.
 */
async function controler(projet, { modele = projet.modele, alterer = () => {}, envelopper = (t) => t } = {}) {
  const moteur = creerMoteur(modele, { implementations: projet.implementations, essai: projet.essai });
  const reinitialiser = moteur.reinitialiser;
  moteur.reinitialiser = function (...args) { const r = reinitialiser.apply(this, args); alterer(this); return r; };
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const traiter = envelopper(api.traiter, moteur);
  return jouerControles({ modele, essai: projet.essai, transport: transportLocal({ traiter }), familles: [FAMILLE] });
}
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok).map((c) => c.description);
const echoue = (bilan, motif) => echecs(bilan).some((d) => motif.test(d));

/** Journal du magasin : lecture et écriture interceptées (le magasin est neuf à chaque réinitialisation). */
function journal(moteur, { lire = (x) => x, ecrire = (x) => x }) {
  const m = moteur.magasin;
  const tous = m.tous.bind(m);
  const inserer = m.inserer.bind(m);
  m.tous = (nom) => (nom === '_history' ? tous(nom).map(lire) : tous(nom));
  m.inserer = (nom, x) => (nom === '_history' ? (ecrire(x) === null ? undefined : inserer(nom, ecrire(x))) : inserer(nom, x));
}

/** gestion-salles où « rejeter » exige aussi la salle et où le demandeur ne lit pas le commentaire. */
function sallesAvecValeurs() {
  const modele = structuredClone(salles.modele);
  modele.workflows.find((w) => w.entity === 'reservations:Reservation').transitions.find((t) => t.id === 'rejeter').requires = ['commentaire', 'salle'];
  modele.moduleRoles['reservations:demandeur'].entities['reservations:Reservation'].attributes.commentaire = 'none';
  return modele;
}

describe('famille « historique »', () => {
  test('est enregistrée et passe sur le moteur de référence sain (gestion-salles, suivi-achats, valeurs liées)', async () => {
    assert.ok(FAMILLES.historique);
    for (const [projet, modele] of [[salles], [achats], [salles, sallesAvecValeurs()]]) {
      const bilan = await controler(projet, { modele });
      assert.ok(bilan.total > 20, `${bilan.total} contrôles`);
      assert.deepEqual(echecs(bilan), []);
    }
    // Les contrôles couvrent chaque règle de la section 10.
    const descriptions = (await controler(salles, { modele: sallesAvecValeurs() })).controles.map((c) => c.description).join('\n');
    for (const motif of [/une entrée d'historique à son nom/, /est servi comme sa fiche \(404\)/, /les valeurs exigées \(commentaire, salle\) sont copiées/,
      /awa : les valeurs de l'historique .* ne citent que des membres que sa fiche montre/, /servi comme un lien \{ id, _display \}/,
      /qui a décidé une étape .* lit encore sa fiche et son historique/]) {
      assert.match(descriptions, motif);
    }
    assert.match((await controler(achats)).controles.map((c) => c.description).join('\n'), /garde le nom du moment de l'acte quand la personne est renommée ensuite/);
  });

  test('mutant « nom résolu à la lecture » : le renommage après l\'acte se voit dans le journal', async () => {
    const bilan = await controler(achats, {
      alterer: (moteur) => journal(moteur, { lire: (x) => ({ ...x, by: x.by.login ? { login: x.by.login, label: moteur.nomDe(x.by.login) } : x.by }) }),
    });
    assert.ok(echoue(bilan, /garde le nom du moment de l'acte/), echecs(bilan).join('\n'));
  });

  test('mutant « motif non copié » : les valeurs exigées manquent à l\'entrée', async () => {
    const bilan = await controler(salles, { alterer: (moteur) => journal(moteur, { ecrire: ({ values: _v, ...x }) => x }) });
    assert.ok(echoue(bilan, /les valeurs exigées \(commentaire\) sont copiées/), echecs(bilan).join('\n'));
  });

  test('mutant « acte sans entrée » : une transition franchie n\'écrit rien au journal', async () => {
    const bilan = await controler(salles, { alterer: (moteur) => journal(moteur, { ecrire: (x) => (x.kind === 'transition' ? null : x) }) });
    assert.ok(echoue(bilan, /après « soumettre » par awa .*, une entrée d'historique à son nom/), echecs(bilan).join('\n'));
  });

  test('mutant « route sans la règle de la fiche » : le journal est servi à qui ne lit pas l\'enregistrement', async () => {
    const bilan = await controler(salles, {
      envelopper: (traiter) => (appel) => {
        const r = traiter(appel);
        return appel.chemin.endsWith('/_history') && r.status >= 400 ? { status: 200, corps: { items: [], page: 1, size: 50, total: 0 } } : r;
      },
    });
    assert.ok(echoue(bilan, /est servi comme sa fiche \((403|404)\)/), echecs(bilan).join('\n'));
  });

  test('mutant « valeurs sans filtre ni mise en forme » : membre à none servi, lien avec les membres de la cible', async () => {
    const bilan = await controler(salles, {
      modele: sallesAvecValeurs(),
      envelopper: (traiter) => (appel) => {
        const r = traiter(appel);
        const route = /^\/api\/data\/(.+)\/([^/]+)\/([^/]+)\/_history$/.exec(appel.chemin);
        if (appel.methode !== 'GET' || !route || r.status !== 200) return r;
        const entite = `${route[1]}:${route[2]}`;
        const brut = traiter({ methode: 'POST', chemin: '/api/essai/observer', corps: { entity: entite, id: route[3], history: true } }).corps.history;
        return { ...r, corps: { ...r.corps, items: r.corps.items.map((x, i) => (brut[i]?.values ? { ...x, values: brut[i].values } : x)) } };
      },
    });
    assert.ok(echoue(bilan, /awa : les valeurs de l'historique .* ne citent que des membres que sa fiche montre/), echecs(bilan).join('\n'));
    assert.ok(echoue(bilan, /servi comme un lien \{ id, _display \}/), echecs(bilan).join('\n'));
  });

  test('mutant « ancien approbateur refusé » : le journal n\'est servi qu\'au créateur', async () => {
    const bilan = await controler(salles, {
      envelopper: (traiter, moteur) => (appel) => {
        const route = /\/([^/]+)\/_history$/.exec(appel.chemin);
        if (!route || appel.methode !== 'GET') return traiter(appel);
        const premiere = moteur.magasin.tous('_history').find((x) => x.record === route[1]);
        const login = moteur.annuaire.get(appel.identifiant)?.login ?? appel.identifiant;
        return premiere && premiere.by.login !== login ? { status: 404, corps: { code: 'not-found' } } : traiter(appel);
      },
    });
    assert.ok(echoue(bilan, /qui a décidé une étape .* lit encore sa fiche et son historique/), echecs(bilan).join('\n'));
  });

  test('mutant « l\'approbateur d\'un circuit clos ne lit plus » : seuls les circuits ouverts font lire leurs approbateurs', async () => {
    // Revient à un estApprobateur limité aux circuits ouverts : un accord intermédiaire laisse lire, le dernier
    // accord ou le refus, qui ferment le circuit, ne le font plus. Le contrôle doit voir ces décisions-là aussi.
    const bilan = await controler(salles, {
      alterer: (moteur) => {
        const m = moteur.magasin;
        const tous = m.tous.bind(m);
        m.tous = (n) => (n === '_approvals' ? tous(n).filter((x) => x.status === 'open') : tous(n));
      },
    });
    assert.ok(echoue(bilan, /qui a décidé une étape .* lit encore sa fiche et son historique/), echecs(bilan).join('\n'));
  });
});

// ---------------------------------------------------------------- famille « documents »

const epreuve = await (async () => {
  const projet = await chargerProjet(join(racine, 'examples', 'epreuve-documents'), { catalogue: CATALOGUE });
  const { modele, essai, ressources } = resoudreProjet(projet);
  const { implementations } = await chargerImplementations(projet, modele);
  return { modele, essai, ressources, implementations };
})();

/**
 * Joue la famille « documents » : l'application est le moteur de référence altéré (moteur : modèle du moteur, s'il
 * diffère de celui des contrôles ; alterer(moteur) après chaque réinitialisation ; envelopper(traiter, moteur)
 * remplace le routeur), l'oracle le moteur de référence sain du même modèle et du même jeu d'essai.
 */
async function controlerDocuments({ modele = epreuve.modele, essai = epreuve.essai, moteur: modeleDuMoteur = modele, alterer = () => {}, envelopper = (t) => t } = {}) {
  const creer = (m) => creerMoteur(m, { implementations: epreuve.implementations, essai, ressources: epreuve.ressources });
  const moteur = creer(modeleDuMoteur);
  const reinitialiser = moteur.reinitialiser;
  moteur.reinitialiser = function (...args) { const r = reinitialiser.apply(this, args); alterer(this); return r; };
  moteur.reinitialiser();
  const traiter = envelopper(creerApi(moteur).traiter, moteur);
  const sain = creer(modele);
  sain.reinitialiser();
  return jouerControles({ modele, essai, transport: transportLocal({ traiter }), oracle: transportLocal(creerApi(sain)), familles: ['documents'] });
}

/** epreuve-documents où awa est aussi contrôleur : un rôle qui cite le document (filtré sur ses demandes), un autre qui lit tout sans le citer. */
function deuxRoles() {
  const essai = structuredClone(epreuve.essai);
  essai.personas.awa.roles = ['demandeur', 'controleur'];
  return essai;
}

/**
 * epreuve-documents où les équipements sont cloisonnés par structure (le demandeur ne voit que ceux de sa structure)
 * et un scénario déplace l'équipement d'une demande hors de la structure de sa demandeuse avant l'aperçu.
 */
function equipementsCloisonnes() {
  const modele = structuredClone(epreuve.modele);
  modele.capabilities = [...new Set([...modele.capabilities, 'organization/1', 'dataScope/1'])];
  modele.organization = { module: 'rh-socle', entity: 'rh-socle:Structure', parent: 'parent', level: 'niveau', members: { entity: 'rh-socle:Agent', structure: 'structure' } };
  const equipement = modele.entities['materiel:Equipement'];
  equipement.members.structure = { kind: 'relation', relation: 'manyToOne', target: 'rh-socle:Structure', name: 'structure', label: 'Structure' };
  equipement.behaviors = { ...equipement.behaviors, dataScope: ['structure'] };
  for (const [nom, r] of Object.entries(modele.moduleRoles)) if (r.entities?.['materiel:Equipement']) r.scope = nom === 'materiel:demandeur' ? 'structure' : 'all';
  const essai = structuredClone(epreuve.essai);
  const structures = { 'VID-01': 'ETU', 'PER-02': 'LOG', 'ECH-03': 'DG' };
  for (const ligne of essai.data.find((b) => b.entity === 'materiel:Equipement').rows) ligne.structure = structures[ligne.code];
  const modeleDeScenario = essai.scenarios.find((x) => x.id === 'materiel:equipement-renomme-dans-l-apercu');
  const deplace = structuredClone(modeleDeScenario);
  deplace.id = 'materiel:equipement-deplace-hors-de-la-structure';
  deplace.steps[1].with = { structure: 'LOG' };
  deplace.steps[2].expect = { document: { name: 'bon-de-sortie' } };
  essai.scenarios = [deplace];
  return { modele, essai };
}

describe('famille « documents »', () => {
  test('est enregistrée et passe sur le moteur de référence sain (epreuve-documents, deux rôles, équipements cloisonnés)', async () => {
    assert.ok(FAMILLES.documents);
    const bilan = await controlerDocuments();
    assert.ok(bilan.total > 100, `${bilan.total} contrôles`);
    assert.deepEqual(echecs(bilan), []);
    assert.deepEqual(echecs(await controlerDocuments({ essai: deuxRoles() })), []);
    const cloisonnes = await controlerDocuments(equipementsCloisonnes());
    assert.deepEqual(echecs(cloisonnes), []);
    // Les contrôles couvrent chaque règle de la section 10.
    const descriptions = bilan.controles.map((c) => c.description).join('\n');
    for (const motif of [/ibrahima, dont aucun rôle ne cite « bon-de-sortie », ne l'obtient pas/, /est rendu à la demande comme l'annoncent sa fiche et _allowed\.documents \(404\)/,
      /est rendu à la demande comme l'annoncent sa fiche et _allowed\.documents \(403\)/, /est marqué « Document non définitif »/, /refuse un format inconnu \(400\)/,
      /porte valeurs\.json, égal à \?format=values/, /calculées comme le système, sont celles de l'exécution de référence/,
      /rendu à la demande sont celles de l'exécution de référence/, /figé\) est attaché à l'enregistrement et définitif/,
      /code de vérification .* se résout vers ce document, avec l'empreinte du fichier/, /\(son déposant\) : le spécimen .* n'est pas servi par \/api\/files \(404\)/,
      /\(son titulaire\) : le spécimen .* n'est pas servi par \/api\/files \(404\)/, /le spécimen « image » .* est servi sans identifiant/]) {
      assert.match(descriptions, motif);
    }
  });

  test('mutant « produit hors de la transaction » : le document figé ne voit pas la décision qui le produit', async () => {
    // Le document est calculé comme s'il l'était hors de la transaction de l'acte, avant que l'acte ne soit consigné :
    // pendant une transition, l'historique lu est celui d'avant la requête.
    const etat = { avant: null };
    const bilan = await controlerDocuments({
      alterer: (moteur) => {
        const m = moteur.magasin;
        const tous = m.tous.bind(m);
        m.tous = (n) => (n === '_history' && etat.avant ? tous(n).filter((x) => etat.avant.has(x.id)) : tous(n));
      },
      envelopper: (traiter, moteur) => (appel) => {
        if (appel.methode !== 'POST' || !/\/transitions\/[^/]+$/.test(appel.chemin)) return traiter(appel);
        etat.avant = new Set(moteur.magasin.tous('_history').map((x) => x.id));
        try { return traiter(appel); } finally { etat.avant = null; }
      },
    });
    assert.ok(echoue(bilan, /figé\), calculées comme le système, sont celles de l'exécution de référence/), echecs(bilan).join('\n'));
  });

  test('mutant « spécimen servi à son déposant » : le dépôt d\'un spécimen reste lisible par qui l\'a déposé', async () => {
    const bilan = await controlerDocuments({
      alterer: (moteur) => {
        if (moteur.lireFichierSain) return;
        moteur.lireFichierSain = moteur.lireFichier;
        moteur.lireFichier = function (session, id) {
          const f = this.magasin.lire('_files', id);
          return f?.specimen && f.by === session.login ? f : this.lireFichierSain(session, id);
        };
      },
    });
    assert.ok(echoue(bilan, /\(son déposant\) : le spécimen .* n'est pas servi/), echecs(bilan).join('\n'));
  });

  test('mutant « à la demande sans la rubrique » : tout rôle qui lit l\'enregistrement obtient le document', async () => {
    const moteur = structuredClone(epreuve.modele);
    for (const r of Object.values(moteur.moduleRoles)) if (r.entities?.['materiel:DemandeSortie']) r.documents = ['materiel:bon-de-sortie'];
    const bilan = await controlerDocuments({ moteur });
    assert.ok(echoue(bilan, /ibrahima, dont aucun rôle ne cite « bon-de-sortie », ne l'obtient pas/), echecs(bilan).join('\n'));
    assert.ok(echoue(bilan, /ibrahima : le document .* est rendu à la demande comme par l'exécution de référence \(403\)/), echecs(bilan).join('\n'));
  });

  test('mutant « rubrique d\'un rôle, lecture d\'un autre » : le rôle qui cite le document n\'a pas à voir l\'enregistrement', async () => {
    const bilan = await controlerDocuments({
      essai: deuxRoles(),
      alterer: (moteur) => {
        if (moteur.visibleSain) return;
        moteur.visibleSain = moteur.visible;
        moteur.visible = function (session, ref, id) {
          const r = this.visibleSain(session, ref, id);
          return session.systeme ? r : { ...r, acces: { ...r.acces, roles: this.rolesSur(session, ref) } };
        };
      },
    });
    assert.ok(echoue(bilan, /awa : le document .* est rendu à la demande comme par l'exécution de référence \(403\)/), echecs(bilan).join('\n'));
  });

  test('mutant « chemin cloisonné lu sans la portée » : l\'équipement hors de la portée paraît dans l\'aperçu', async () => {
    const bilan = await controlerDocuments({
      ...equipementsCloisonnes(),
      alterer: (moteur) => { moteur.cibleVisible = () => true; },
    });
    assert.ok(echoue(bilan, /awa : les valeurs du document .* rendu à la demande sont celles de l'exécution de référence/), echecs(bilan).join('\n'));
  });

  test('mutant « dernier tour ignoré » : l\'aperçu lit le premier tour du circuit', async () => {
    // Le document lit les décisions du circuit dans l'ordre inverse : après un refus et une nouvelle soumission, il
    // reprend l'approbateur du premier tour au lieu du dernier.
    const bilan = await controlerDocuments({
      alterer: (moteur) => {
        const m = moteur.magasin;
        const tous = m.tous.bind(m);
        m.tous = (n) => (n === '_approvals' && /documents\.js/.test(new Error().stack) ? [...tous(n)].reverse() : tous(n));
      },
    });
    assert.ok(echoue(bilan, /dernier-tour-apres-un-refus .* calculées comme le système, sont celles de l'exécution de référence/), echecs(bilan).join('\n'));
  });

  test('mutant « code qui ne se résout pas » : la vérification ne trouve pas le document figé', async () => {
    const bilan = await controlerDocuments({
      envelopper: (traiter) => (appel) => (appel.chemin.startsWith('/api/documents/verification/') ? { status: 404, corps: { code: 'not-found', detail: 'code de vérification inconnu' } } : traiter(appel)),
    });
    assert.ok(echoue(bilan, /code de vérification .* se résout vers ce document/), echecs(bilan).join('\n'));
  });
});

describe('bon de livraison : historique des actes', () => {
  test('ligne fixe sur la conservation dès qu\'une entité a un cycle de vie ; rien sans workflow', () => {
    const { section } = decrireHistorique({ modele: salles.modele });
    assert.deepEqual(section.entites, [{ entite: 'reservations:Reservation', libelle: 'Réservation' }]);
    assert.deepEqual(section.lignes, ['L\'historique garde les noms des personnes au moment de l\'acte, sans purge ; sa conservation relève du chantier 23.']);
    const texte = historiqueEnMarkdown(section).join('\n');
    assert.match(texte, /^## Historique des actes/);
    assert.match(texte, /Réservation \(`reservations:Reservation`\)/);
    assert.doesNotMatch(texte, /\[object Object\]/);
    assert.match(texte, /- L'historique garde les noms des personnes au moment de l'acte, sans purge ; sa conservation relève du chantier 23\./);
    assert.equal(decrireHistorique({ modele: { ...salles.modele, workflows: [] } }).section, null);
  });

  test('le bon d\'une fabrication porte la section, en Markdown aussi', async () => {
    const bon = await fabriquer({ dossierProjet: join(racine, 'examples/gestion-salles'), catalogue: CATALOGUE, cible: 'reference', jusquA: 1 });
    assert.deepEqual(bon.historique.lignes, [LIGNE_CONSERVATION]);
    assert.match(bonEnMarkdown(bon), /## Historique des actes\n\nEntités dont les actes du cycle de vie sont consignés/);
  });
});
