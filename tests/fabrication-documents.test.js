// Familles de contrôles dérivés du chantier 18 (docs/conception-documents.md, sections 10 et 14) : la famille
// « historique » (étape 2), vérifiée par mutation du moteur de référence qui joue gestion-salles et suivi-achats.
// Chaque mutant imite une cible fautive (nom résolu à la lecture, motif non copié, acte sans entrée, route servie
// sans la règle de la fiche, valeurs servies sans filtre ni mise en forme, ancien approbateur refusé, approbateur
// d'un circuit clos qui ne lit plus) et doit faire échouer au moins un contrôle de la famille ; le moteur sain les
// passe tous. La famille « documents » (étape 5) est vérifiée de même sur epreuve-documents, contre un oracle sain
// (l'exécution de référence du même modèle) ; la famille « numerotation » (étape 8) de même, sans oracle. La section
// « Historique des actes » du bon et sa ligne fixe sur la conservation (section 10) sont vérifiées à la fin.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
    const achatsDecrits = (await controler(achats)).controles.map((c) => c.description).join('\n');
    assert.match(achatsDecrits, /garde le nom du moment de l'acte quand la personne est renommée ensuite/);
    // Lecture de l'historique (docs/conception-suivi-contrat.md, E5 et E6).
    for (const motif of [/order=desc rend exactement l'inverse de order=asc/, /kind=step,closed rend les seules étapes et clôtures/,
      /un order ou un kind inconnu est refusé \(400\)/, /chaque étape et clôture porte le tour \(round\) de son circuit/, /le circuit en cours porte son run et son tour/]) {
      assert.match(achatsDecrits, motif);
    }
  });

  /** Routeur dont la lecture de l'historique est altérée : `requete` réécrit les paramètres, `corps` la réponse. */
  const lectureAlteree = ({ requete = (q) => q, corps = (c) => c }) => (traiter) => (appel) => {
    const historique = appel.methode === 'GET' && /\/_history$/.test(appel.chemin);
    const r = traiter(historique ? { ...appel, requete: requete({ ...(appel.requete ?? {}) }) } : appel);
    return r.status === 200 && appel.methode === 'GET' && appel.chemin.startsWith('/api/data/') ? { ...r, corps: corps(r.corps, historique) } : r;
  };

  test('mutant « order ignoré » : order=desc rend l\'ordre d\'écriture, et une valeur inconnue passe', async () => {
    const bilan = await controler(achats, { envelopper: lectureAlteree({ requete: ({ order: _o, ...q }) => q }) });
    assert.ok(echoue(bilan, /order=desc rend exactement l'inverse de order=asc/), echecs(bilan).join('\n'));
    assert.ok(echoue(bilan, /un order ou un kind inconnu est refusé \(400\)/), echecs(bilan).join('\n'));
  });

  test('mutant « kind ignoré » : le filtre rend toutes les entrées', async () => {
    const bilan = await controler(achats, { envelopper: lectureAlteree({ requete: ({ kind: _k, ...q }) => q }) });
    assert.ok(echoue(bilan, /kind=step,closed rend les seules étapes et clôtures/), echecs(bilan).join('\n'));
  });

  test('mutant « tours comptés à partir de 0 » : round décalé dans l\'historique et dans _approval', async () => {
    const decaler = (x) => (x && typeof x.round === 'number' ? { ...x, round: x.round - 1 } : x);
    const bilan = await controler(achats, {
      envelopper: lectureAlteree({ corps: (c, historique) => (historique ? { ...c, items: c.items.map(decaler) } : c?._approval ? { ...c, _approval: decaler(c._approval) } : c) }),
    });
    assert.ok(echoue(bilan, /chaque étape et clôture porte le tour \(round\) de son circuit/), echecs(bilan).join('\n'));
    assert.ok(echoue(bilan, /le circuit en cours porte son run et son tour/), echecs(bilan).join('\n'));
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

  test('mutants « rôle non noté » et « rôle qui n\'a pas permis l\'acte »', async () => {
    const motif = /après « soumettre » par awa .*, l'entrée note au titre de quels rôles il a agi/;
    const muet = await controler(salles, { alterer: (moteur) => journal(moteur, { ecrire: ({ roles: _r, ...x }) => x }) });
    assert.ok(echoue(muet, motif), echecs(muet).join('\n'));
    const autre = await controler(salles, { alterer: (moteur) => journal(moteur, { ecrire: (x) => (x.roles ? { ...x, roles: [...x.roles, { name: 'reservations:directeur', label: 'Directeur' }] } : x) }) });
    assert.ok(echoue(autre, motif), echecs(autre).join('\n'));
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

  test('mutant « lignes répétées dans le désordre » : les rangées ne suivent pas l\'ordre de la liste', async () => {
    const bilan = await controlerDocuments({
      alterer: (moteur) => {
        const lies = Object.getPrototypeOf(moteur).lies;
        moteur.lies = function (ref, enr, nom, m) { const l = lies.call(this, ref, enr, nom, m); return nom === 'complements' && /documents\.js/.test(new Error().stack) ? [...l].reverse() : l; };
      },
    });
    assert.ok(echoue(bilan, /calculées comme le système, sont celles de l'exécution de référence/), echecs(bilan).join('\n'));
  });

  test('mutant « nombre de lignes au plus ignoré » : une liste trop longue passe (famille « validation »)', async () => {
    const jouer = async (modele) => {
      const moteur = creerMoteur(modele, { implementations: epreuve.implementations, essai: epreuve.essai, ressources: epreuve.ressources });
      moteur.reinitialiser();
      return jouerControles({ modele: epreuve.modele, essai: epreuve.essai, transport: transportLocal(creerApi(moteur)), familles: ['validation'] });
    };
    const sain = await jouer(epreuve.modele);
    assert.deepEqual(echecs(sain), []);
    assert.ok(sain.controles.some((c) => /plus de 10 lignes/.test(c.description)), sain.controles.map((c) => c.description).join('\n'));
    const sansBorne = structuredClone(epreuve.modele);
    delete sansBorne.entities['materiel:DemandeSortie'].members.complements.maxItems;
    assert.ok(echoue(await jouer(sansBorne), /plus de 10 lignes/));
  });

  test('mutant « code qui ne se résout pas » : la vérification ne trouve pas le document figé', async () => {
    const bilan = await controlerDocuments({
      envelopper: (traiter) => (appel) => (appel.chemin.startsWith('/api/documents/verification/') ? { status: 404, corps: { code: 'not-found', detail: 'code de vérification inconnu' } } : traiter(appel)),
    });
    assert.ok(echoue(bilan, /code de vérification .* se résout vers ce document/), echecs(bilan).join('\n'));
  });
});

/** Joue la famille « numerotation » sur le moteur de référence d'epreuve-documents, altéré comme controlerDocuments. */
async function controlerNumerotation({ alterer = () => {}, envelopper = (t) => t } = {}) {
  const moteur = creerMoteur(epreuve.modele, { implementations: epreuve.implementations, essai: epreuve.essai, ressources: epreuve.ressources });
  const reinitialiser = moteur.reinitialiser;
  moteur.reinitialiser = function (...args) { const r = reinitialiser.apply(this, args); alterer(this); return r; };
  moteur.reinitialiser();
  const traiter = envelopper(creerApi(moteur).traiter, moteur);
  return jouerControles({ modele: epreuve.modele, essai: epreuve.essai, transport: transportLocal({ traiter }), familles: ['numerotation'] });
}

describe('famille « numerotation »', () => {
  test('est enregistrée et passe sur le moteur de référence sain (epreuve-documents)', async () => {
    assert.ok(FAMILLES.numerotation);
    const bilan = await controlerNumerotation();
    assert.deepEqual(echecs(bilan), []);
    const descriptions = bilan.controles.map((c) => c.description).join('\n');
    for (const motif of [/vide à la création, le numéro n'est attribué que par la transition « soumettre »/, /une ligne chargée qui porte « DS-2027-0040 » avance le compteur/,
      /deux attributions successives donnent n et n \+ 1/, /une validation à blanc ne consomme aucun numéro/,
      /une nouvelle soumission \(« soumettre »\) garde le numéro/, /au passage de la période 2027 à 2028, le compteur repart \(« DS-2028-0001 »\)/,
      // Numéro attribué à la création (aucune transition ne cite l'attribut ; relecture de l'étape 8).
      /Equipement\.inventaire \(EQ-\{n:3\}\) : une ligne chargée qui porte « EQ-043 » avance le compteur ; l'attribution suivante rend « EQ-044 »/,
      /Equipement\.inventaire \(EQ-\{n:3\}\) : deux attributions successives donnent n et n \+ 1 \(« EQ-045 »\)/,
      /Equipement\.inventaire \(EQ-\{n:3\}\) : une validation à blanc ne consomme aucun numéro/]) {
      assert.match(descriptions, motif);
    }
    assert.equal(bilan.total, 9);
  });

  test('mutant « numérotation à la création absente » : un attribut qu\'aucune transition ne cite reste vide', async () => {
    const bilan = await controlerNumerotation({ alterer: (moteur) => { moteur.numerotesALaCreation = new Map(); } });
    assert.ok(echoue(bilan, /Equipement\.inventaire \(EQ-\{n:3\}\) : une ligne chargée qui porte « EQ-043 »/), echecs(bilan).join('\n'));
  });

  test('mutant « compteur non avancé par le chargement » : les lignes chargées ne portent pas les compteurs', async () => {
    const bilan = await controlerNumerotation({ alterer: (moteur) => { moteur.magasin.compteurs = new Map(); moteur.magasin.porterCompteur = () => {}; } });
    assert.ok(echoue(bilan, /une ligne chargée qui porte « DS-2027-0040 » avance le compteur/), echecs(bilan).join('\n'));
  });

  test('mutant « numéro consommé par une validation à blanc » : le compteur avance hors du journal de la transaction', async () => {
    const bilan = await controlerNumerotation({
      alterer: (moteur) => {
        const m = moteur.magasin;
        m.avancerCompteur = (cle) => { const n = (m.compteurs.get(cle) ?? 0) + 1; m.compteurs.set(cle, n); return n; };
      },
    });
    assert.ok(echoue(bilan, /une validation à blanc ne consomme aucun numéro/), echecs(bilan).join('\n'));
  });

  test('mutant « numéro réattribué à une nouvelle soumission » : la transition qui attribue efface d\'abord le numéro', async () => {
    const bilan = await controlerNumerotation({
      envelopper: (traiter, moteur) => (appel) => {
        const t = /^\/api\/data\/materiel\/DemandeSortie\/([^/]+)\/transitions\/soumettre$/.exec(appel.methode === 'POST' ? appel.chemin : '');
        const enr = t ? moteur.magasin.lire('materiel:DemandeSortie', t[1]) : null;
        if (enr?.numero) enr.numero = null;
        return traiter(appel);
      },
    });
    assert.ok(echoue(bilan, /une nouvelle soumission \(« soumettre »\) garde le numéro/), echecs(bilan).join('\n'));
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

// ---------------------------------------------------------------- famille « anonyme » : ressources du thème (étape 6)

/** Joue la famille « anonyme » sur epreuve-documents ; envelopper(traiter, moteur) remplace le routeur. */
async function controlerAnonyme(envelopper = (t) => t) {
  const moteur = creerMoteur(epreuve.modele, { implementations: epreuve.implementations, essai: epreuve.essai, ressources: epreuve.ressources });
  moteur.reinitialiser();
  const traiter = envelopper(creerApi(moteur).traiter, moteur);
  return jouerControles({ modele: epreuve.modele, essai: epreuve.essai, transport: transportLocal({ traiter }), familles: ['anonyme'] });
}

const RESSOURCE_DU_THEME = /^\/api\/meta\/assets\/([^/]+)$/;

describe('famille « anonyme » : logo et police du système de design', () => {
  test('passe sur le moteur sain : logo et police servis, gabarit, fichiers d\'essai et empreinte inconnue refusés', async () => {
    const bilan = await controlerAnonyme();
    assert.deepEqual(echecs(bilan), []);
    const descriptions = bilan.controles.map((c) => c.description);
    assert.ok(descriptions.some((d) => /sert le logo du système de design \(image\/png\)/.test(d)), descriptions.join('\n'));
    assert.ok(descriptions.some((d) => /sert la police du système de design \(font\/ttf\)/.test(d)));
    assert.ok(descriptions.some((d) => /ne sert pas le gabarit du document « Bon de sortie/.test(d)));
    assert.equal(descriptions.filter((d) => /ne sert pas le fichier d'essai/.test(d)).length, 2);
    assert.ok(descriptions.some((d) => /ne sert pas une empreinte inconnue \(404\)/.test(d)));
  });

  test('mutant : la route sert toute ressource transportée (gabarit, fichier d\'essai)', async () => {
    const bilan = await controlerAnonyme((traiter, moteur) => (req) => {
      const m = RESSOURCE_DU_THEME.exec(req.chemin);
      const r = m && moteur.ressources.get(m[1]);
      if (r) return { status: 200, corps: Buffer.from(r.octets ?? r).toString('base64'), type: r.mediaType ?? 'application/octet-stream' };
      return traiter(req);
    });
    assert.ok(echoue(bilan, /ne sert pas le gabarit du document/), echecs(bilan).join('\n'));
    assert.ok(echoue(bilan, /ne sert pas le fichier d'essai/), echecs(bilan).join('\n'));
    assert.ok(!echoue(bilan, /sert (le logo|la police)/));
  });

  test('mutant : la route demande une authentification (401), ou sert la police sous un autre type', async () => {
    const refuse = await controlerAnonyme((traiter) => (req) => (RESSOURCE_DU_THEME.test(req.chemin) && !req.identifiant
      ? { status: 401, corps: { code: 'unauthenticated', detail: 'authentification requise' } } : traiter(req)));
    assert.ok(echoue(refuse, /sert le logo du système de design/), echecs(refuse).join('\n'));
    assert.ok(echoue(refuse, /sert la police du système de design/));
    const malType = await controlerAnonyme((traiter) => (req) => {
      const r = traiter(req);
      return r.type === 'font/ttf' ? { ...r, type: 'application/octet-stream' } : r;
    });
    assert.deepEqual(echecs(malType).length, 1, echecs(malType).join('\n'));
    assert.ok(echoue(malType, /sert la police du système de design/));
  });
});

// ---------------------------------------------------------------- section « Documents » du bon (décision 9)

describe('section « Documents » du bon et approbation du rendu', async () => {
  const { ouvrirEspace, systemeDeFichiers } = await import('../src/espace.js');
  const { appliquerOperations } = await import('../src/edition.js');
  const { decrireDocuments, documentsEnMarkdown, LIGNES_SIGNATURE, HORS_CHAMP_DOCUMENTS } = await import('../src/fabrication/bon-documents.js');
  const { rendreALaFinDuScenario, empreintesDuDocument, lecteurDEspace } = await import('../src/approbation.js');
  const DOSSIER = join(racine, 'examples/epreuve-documents');
  const REF = 'materiel:bon-de-sortie';
  const demande = { document: REF, scenario: 'materiel:bon-produit-a-la-validation', enregistrement: 'sortie', persona: 'awa' };
  const execution = async (espace) => {
    const projet = await chargerProjet(espace.dossier, { catalogue: CATALOGUE, fs: systemeDeFichiers(espace) });
    const { modele, essai, ressources } = resoudreProjet(projet);
    const { implementations } = await chargerImplementations(projet, modele);
    return { modele, essai, ressources, implementations };
  };
  const decrire = async (espace) => {
    const x = await execution(espace);
    return decrireDocuments({ modele: x.modele, lecteur: lecteurDEspace(espace), execution: x });
  };
  /** Approuve le rendu courant du scénario de l'approbation, comme le fait « Approuver ce rendu » du studio. */
  const approuver = async (espace) => {
    const rendu = await rendreALaFinDuScenario(await execution(espace), demande);
    assert.equal(rendu.ok, true, rendu.raison);
    return appliquerOperations(espace, [{ op: 'approuverDocument', ...demande, valeurs: rendu.valeurs, empreintes: empreintesDuDocument(lecteurDEspace(espace), REF), par: 'Analyste fictif', instant: '2026-12-15T10:00:00Z' }]).espace;
  };
  const generique = (espace, operations) => appliquerOperations(espace, operations).espace;
  const ENUM = '/enums/PrioriteSortie/values/1/label';
  const DOMAINE_M = 'modules/materiel/domain.json';

  test('epreuve-documents : approuvé, rejoué, sans réserve ; lignes fixes et hors du champ', async () => {
    const { section, reserves, horsChamp } = await decrire(ouvrirEspace(DOSSIER, { catalogue: CATALOGUE }));
    assert.deepEqual(reserves, []);
    assert.deepEqual(horsChamp, HORS_CHAMP_DOCUMENTS);
    assert.deepEqual(section.lignes, LIGNES_SIGNATURE);
    const [d] = section.documents;
    assert.equal(d.approbation.etat, 'approuve');
    assert.deepEqual(d.roles.map((r) => r.role), ['materiel:demandeur', 'materiel:chef', 'materiel:magasinier']);
    assert.deepEqual(d.productions, [{ transition: 'valider', libelle: 'Valider', attribut: 'bonSigne' }]);
    assert.deepEqual(d.signatures, ['signature_demandeur', 'visa_chef_signature', 'visa_magasin_signature']);
    assert.deepEqual(d.gabarit.rangees, [{ liste: 'Équipements complémentaires', nombre: 10 }]);
    assert.deepEqual({ lies: d.gabarit.lies, vides: d.gabarit.vides }, { lies: 21, vides: 1 });
    const md = documentsEnMarkdown(section).join('\n');
    assert.match(md, /## Documents/);
    assert.match(md, /21 champ\(s\) lié\(s\), 1 laissé\(s\) vide\(s\), 10 ligne\(s\) prévue\(s\) pour « Équipements complémentaires »/);
    assert.match(md, /approuvé, par Analyste fictif le 2026-12-15/);
  });

  test('sans approbation : réserve « non approuvé sur sa version courante »', async () => {
    const espace = ouvrirEspace(DOSSIER, { catalogue: CATALOGUE });
    espace.fichiers.delete('signoffs.json');
    const { reserves, section } = await decrire(espace);
    assert.equal(section.documents[0].approbation.etat, 'non-approuve');
    assert.equal(reserves.length, 1);
    assert.match(reserves[0], /« Bon de sortie de matériel » \(materiel:bon-de-sortie\) non approuvé sur sa version courante : aucune approbation/);
  });

  test('définition du document changée après l\'approbation : réserve « non approuvé sur sa version courante »', async () => {
    const espace = generique(ouvrirEspace(DOSSIER, { catalogue: CATALOGUE }), [{ op: 'modifierDocument', module: 'materiel', document: 'bon-de-sortie', changements: { label: 'Bon de sortie' } }]);
    const { reserves } = await decrire(espace);
    assert.equal(reserves.length, 1);
    assert.match(reserves[0], /non approuvé sur sa version courante : la définition du document .* a changé depuis l'approbation/);
  });

  test('gabarit remplacé après l\'approbation (mêmes champs) : réserve « le gabarit a changé »', async () => {
    const { entreeDeRessource } = await import('../src/ressources.js');
    const espace = ouvrirEspace(DOSSIER, { catalogue: CATALOGUE });
    const chemin = 'modules/materiel/templates/bon-de-sortie.pdf';
    // Une autre version du même gabarit : mêmes champs, un commentaire de plus en fin de fichier.
    espace.ressources.set(chemin, entreeDeRessource(Buffer.concat([espace.ressources.get(chemin).octets, Buffer.from('\n% v2\n')])));
    const { reserves, section } = await decrire(espace);
    assert.equal(section.documents[0].approbation.etat, 'version-changee');
    assert.equal(reserves.length, 1);
    assert.match(reserves[0], /non approuvé sur sa version courante : le gabarit a changé depuis l'approbation/);
  });

  test('police du système de design changée après l\'approbation : réserve « la police a changé »', async () => {
    const { entreeDeRessource } = await import('../src/ressources.js');
    const espace = ouvrirEspace(DOSSIER, { catalogue: CATALOGUE });
    espace.ressources.set('assets/polices/autre.ttf', entreeDeRessource(readFileSync(join(racine, 'tests/vecteurs/fichiers/police-reduite.ttf'))));
    espace.fichiers.get('app.json').designSystem.font = 'assets/polices/autre.ttf';
    const { reserves, section } = await decrire(espace);
    assert.equal(section.documents[0].approbation.etat, 'version-changee');
    assert.match(reserves[0], /non approuvé sur sa version courante : la police a changé depuis l'approbation/);
  });

  test('champ délié puis relié à la même source, blank réordonné : la définition est la même, l\'approbation tient', async () => {
    // Le champ « motif » repasse en dernière position de fields : même contenu, autre ordre des clés.
    let espace = generique(ouvrirEspace(DOSSIER, { catalogue: CATALOGUE }), [
      { op: 'delierChampDeDocument', module: 'materiel', document: 'bon-de-sortie', champ: 'motif' },
      { op: 'lierChampDeDocument', module: 'materiel', document: 'bon-de-sortie', champ: 'motif', source: { value: 'motif' } },
    ]);
    assert.equal(Object.keys(espace.fichiers.get('modules/materiel/documents.json').documents['bon-de-sortie'].fields).at(-1), 'motif');
    let r = await decrire(espace);
    assert.equal(r.section.documents[0].approbation.etat, 'approuve', r.reserves.join('\n'));
    // blank à deux champs, puis dans l'autre ordre : même empreinte canonique.
    const { empreinteCanonique } = await import('../src/approbation.js');
    const def = { label: 'x', entity: 'E', template: 'templates/a.pdf', fields: { a: { value: 'a' } }, blank: ['c', 'b'] };
    assert.equal(empreinteCanonique(def), empreinteCanonique({ blank: ['b', 'c'], fields: { a: { value: 'a' } }, template: 'templates/a.pdf', entity: 'E', label: 'x' }));
    assert.notEqual(empreinteCanonique(def), empreinteCanonique({ ...def, label: 'y' }));
    espace = generique(espace, [{ op: 'modifierDocument', module: 'materiel', document: 'bon-de-sortie', changements: { description: null } }]);
    r = await decrire(espace);
    assert.equal(r.section.documents[0].approbation.etat, 'version-changee', 'une description retirée est un changement');
  });

  test('libellé d\'énumération changé après l\'approbation : réserve « approuvé sur un autre rendu »', async () => {
    // Le champ texte « motif » montre le libellé de l'énumération de la priorité (sans table de mise en forme) ; on
    // l'approuve ainsi (le scénario de l'approbation ne constate pas ce champ).
    let espace = generique(ouvrirEspace(DOSSIER, { catalogue: CATALOGUE }), [{ op: 'lierChampDeDocument', module: 'materiel', document: 'bon-de-sortie', champ: 'motif', source: { value: 'priorite' } }]);
    espace = await approuver(espace);
    assert.deepEqual((await decrire(espace)).reserves, []);
    // Le libellé « Normale » devient « Ordinaire » : ni le gabarit, ni la définition du document, ni la police n'ont changé.
    assert.equal(espace.fichiers.get(DOMAINE_M).enums.PrioriteSortie.values[1].label, 'Normale');
    espace = generique(espace, [{ op: 'remplacer', fichier: DOMAINE_M, chemin: ENUM, valeur: 'Ordinaire' }]);
    const { reserves, section } = await decrire(espace);
    assert.equal(section.documents[0].approbation.etat, 'autre-rendu');
    assert.deepEqual(section.documents[0].approbation.ecarts, ['motif']);
    assert.equal(reserves.length, 1);
    assert.match(reserves[0], /« Bon de sortie de matériel » \(materiel:bon-de-sortie\) approuvé sur un autre rendu : le champ « motif » ne montre plus la valeur approuvée/);
  });

  test('scénario de l\'approbation disparu : réserve « approuvé sur un autre rendu »', async () => {
    const espace = ouvrirEspace(DOSSIER, { catalogue: CATALOGUE });
    const signoffs = espace.fichiers.get('signoffs.json');
    // Le validateur refuse un scénario inconnu ; le bon, lui, le dit en réserve s'il lit une approbation orpheline.
    signoffs.documents[REF].scenario = 'materiel:scenario-retire';
    const { reserves } = await decrire(espace);
    assert.match(reserves[0], /approuvé sur un autre rendu : le scénario « materiel:scenario-retire » n'existe plus/);
  });
});
