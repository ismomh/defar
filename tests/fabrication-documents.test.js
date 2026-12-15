// Familles de contrôles dérivés du chantier 18 (docs/conception-documents.md, sections 10 et 14) : la famille
// « historique » (étape 2), vérifiée par mutation du moteur de référence qui joue gestion-salles et suivi-achats.
// Chaque mutant imite une cible fautive (nom résolu à la lecture, motif non copié, acte sans entrée, route servie
// sans la règle de la fiche, valeurs servies sans filtre ni mise en forme, ancien approbateur refusé, approbateur
// d'un circuit clos qui ne lit plus) et doit faire échouer au moins un contrôle de la famille ; le moteur sain les
// passe tous. Les familles « documents » et « numerotation » y viendront avec les étapes 5 et 8. La section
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
