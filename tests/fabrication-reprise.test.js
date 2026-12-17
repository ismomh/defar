// Famille de contrôles « reprise » et section « Reprise de données » du bon (docs/conception-reprise.md, sections 0.5
// et 12, étape 4) : la famille est vérifiée par mutation du moteur de référence qui joue epreuve-reprise, contre un
// oracle sain (l'exécution de référence du même modèle). Chaque mutant imite une cible fautive et doit faire échouer
// au moins un contrôle de la famille ; le moteur sain les passe tous.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { jouerControles, FAMILLES } from '../src/fabrication/controles.js';
import { decrireReprise, repriseEnMarkdown, LIGNES_REPRISE, HORS_CHAMP_REPRISE } from '../src/fabrication/bon-reprise.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const projet = await chargerProjet(join(racine, 'examples/epreuve-reprise'), { catalogue: join(racine, 'examples/catalogue') });
const { modele, essai, ressources } = resoudreProjet(projet);
const FAMILLE = 'reprise';

const sain = () => {
  const moteur = creerMoteur(modele, { essai, ressources });
  moteur.reinitialiser();
  return transportLocal(creerApi(moteur));
};

/** Joue la famille sur un moteur altéré : alterer(moteur) après chaque réinitialisation, envelopper(traiter, moteur). */
async function controler({ essai: e = essai, alterer = () => {}, envelopper = (t) => t } = {}) {
  const moteur = creerMoteur(modele, { essai: e, ressources });
  const reinitialiser = moteur.reinitialiser;
  moteur.reinitialiser = function (...args) { const r = reinitialiser.apply(this, args); alterer(this); return r; };
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const traiter = envelopper(api.traiter, moteur);
  return jouerControles({ modele, essai: e, ressources, transport: transportLocal({ traiter }), oracle: sain(), familles: [FAMILLE] });
}
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok).map((c) => c.description);
const echoue = (bilan, motif) => echecs(bilan).some((d) => motif.test(d));
const estReprise = (appel, fin) => appel.chemin.startsWith('/api/imports/') && fin.test(appel.chemin);

describe('famille « reprise »', () => {
  test('est enregistrée et passe sur le moteur de référence sain', async () => {
    assert.ok(FAMILLES.reprise);
    assert.match(FAMILLES.transitions, /hors reprise de données/);
    const bilan = await controler();
    assert.ok(bilan.total > 80, `${bilan.total} contrôles`);
    assert.deepEqual(echecs(bilan), []);
  });

  test('un moteur qui laisse lancer la reprise sans la rubrique imports échoue', async () => {
    const bilan = await controler({
      envelopper: (traiter) => (appel) => traiter(appel.chemin.startsWith('/api/imports') && appel.identifiant === 'awa' ? { ...appel, identifiant: 'mariama' } : appel),
    });
    assert.ok(echoue(bilan, /ne contrôle pas de fichier|ne lit pas le journal|ne voit pas la reprise/), echecs(bilan).join('\n'));
  });

  test('un moteur qui ignore la fenêtre fermée échoue', async () => {
    const bilan = await controler({ alterer: (m) => { m.repriseFermee = false; } });
    assert.ok(echoue(bilan, /Fenêtre fermée/), echecs(bilan).join('\n'));
  });

  test('un contrôle à blanc qui écrit échoue', async () => {
    const bilan = await controler({
      envelopper: (traiter) => (appel) => {
        const r = traiter(appel);
        if (appel.methode === 'POST' && estReprise(appel, /\/check$/) && r.status === 201 && !r.corps.counts.rejected) {
          traiter({ ...appel, chemin: appel.chemin.replace(/\/check$/, `/runs/${r.corps.id}/apply`), corps: { ...appel.corps, plan: r.corps.plan.sha256 } });
        }
        return r;
      },
    });
    assert.ok(echoue(bilan, /rien n'est écrit|ne change pas les/), echecs(bilan).join('\n'));
  });

  test('un moteur qui applique sur un autre plan que celui du contrôle échoue', async () => {
    const bilan = await controler({
      envelopper: (traiter) => (appel) => {
        const m = /^(.*\/runs\/[^/]+)\/apply$/.exec(appel.chemin);
        if (appel.methode !== 'POST' || !m) return traiter(appel);
        const lot = traiter({ methode: 'GET', chemin: m[1], requete: {}, corps: null, identifiant: appel.identifiant });
        return traiter({ ...appel, corps: { ...appel.corps, plan: lot.corps?.plan?.sha256 ?? appel.corps.plan } });
      },
    });
    assert.ok(echoue(bilan, /autre plan/), echecs(bilan).join('\n'));
  });

  test('un moteur qui laisse un autre opérateur appliquer le lot échoue', async () => {
    // Un second opérateur de reprise : Ibrahima porte aussi le rôle de reprise.
    const e = structuredClone(essai);
    e.personas.ibrahima.roles = [...(e.personas.ibrahima.roles ?? []), 'operateur-reprise'];
    const bilan = await controler({
      essai: e,
      // Le mutant applique au nom de l'opérateur du lot, quel que soit l'appelant.
      envelopper: (traiter) => (appel) => {
        const m = /^(.*\/runs\/[^/]+)\/apply$/.exec(appel.chemin);
        if (appel.methode !== 'POST' || !m) return traiter(appel);
        const lot = traiter({ methode: 'GET', chemin: m[1], requete: {}, corps: null, identifiant: appel.identifiant });
        const auteur = Object.entries(e.personas).find(([, x]) => x.login === lot.corps?.by?.login)?.[0];
        return traiter(auteur ? { ...appel, identifiant: auteur } : appel);
      },
    });
    assert.ok(echoue(bilan, /autre opérateur/), echecs(bilan).join('\n'));
  });

  test('un moteur dont l\'application émet un événement échoue', async () => {
    let n = 0;
    const bilan = await controler({
      envelopper: (traiter, moteur) => (appel) => {
        const r = traiter(appel);
        if (appel.methode === 'POST' && estReprise(appel, /\/apply$/) && r.status === 200) {
          moteur.magasin.inserer('_events', { id: `mutant-${n += 1}`, event: 'fournitures:mutant', version: 1, entity: null, record: null, payload: {}, at: moteur.instant() });
        }
        return r;
      },
    });
    assert.ok(echoue(bilan, /aucun événement/), echecs(bilan).join('\n'));
  });

  test('un moteur qui ne pose pas la marque _import échoue', async () => {
    const bilan = await controler({
      envelopper: (traiter) => (appel) => {
        const r = traiter(appel);
        if (appel.methode === 'GET' && appel.chemin.startsWith('/api/data/') && r.status === 200 && r.corps?._import) return { ...r, corps: { ...r.corps, _import: null } };
        return r;
      },
    });
    assert.ok(echoue(bilan, /marque _import/), echecs(bilan).join('\n'));
  });

  test('un compte rendu qui diffère de celui de la référence échoue', async () => {
    const bilan = await controler({
      envelopper: (traiter) => (appel) => {
        const r = traiter(appel);
        if (appel.methode === 'GET' && estReprise(appel, /\/runs\/[^/]+$/) && r.status === 200) {
          return { ...r, corps: { ...r.corps, items: r.corps.items.map((l) => ({ ...l, errors: l.errors?.map((x) => ({ ...x, column: null })) })) } };
        }
        return r;
      },
    });
    assert.ok(echoue(bilan, /égal à celui de la référence/), echecs(bilan).join('\n'));
  });

  test('un moteur qui met une valeur de cellule dans un message échoue', async () => {
    const bilan = await controler({
      envelopper: (traiter) => (appel) => {
        const r = traiter(appel);
        if (appel.methode === 'GET' && estReprise(appel, /\/runs\/[^/]+$/) && r.status === 200) {
          return { ...r, corps: { ...r.corps, items: r.corps.items.map((l) => ({ ...l, errors: l.errors?.map((x) => ({ ...x, message: `${x.message} : Fournitures imaginaires` })) })) } };
        }
        return r;
      },
    });
    // « Fournitures imaginaires » n'est une valeur d'aucun fichier : le mutant est vérifié sur une vraie valeur.
    assert.deepEqual(echecs(bilan).filter((d) => /valeur de cellule/.test(d)), []);
    const avecValeur = await controler({
      envelopper: (traiter) => (appel) => {
        const r = traiter(appel);
        if (appel.methode === 'GET' && estReprise(appel, /\/runs\/[^/]+$/) && r.status === 200) {
          return { ...r, corps: { ...r.corps, items: r.corps.items.map((l) => ({ ...l, errors: l.errors?.map((x) => ({ ...x, message: `${x.message} : ${valeurDuFichier}` })) })) } };
        }
        return r;
      },
    });
    assert.ok(echoue(avecValeur, /valeur de cellule/), echecs(avecValeur).join('\n'));
  });

  test('un second passage qui ne rend pas tout inchangé échoue', async () => {
    const bilan = await controler({
      envelopper: (traiter) => (appel) => {
        const r = traiter(appel);
        if (appel.methode === 'POST' && estReprise(appel, /\/check$/) && r.status === 201 && r.corps.counts.unchanged > 0) {
          return { ...r, corps: { ...r.corps, counts: { ...r.corps.counts, unchanged: 0, updated: r.corps.counts.unchanged } } };
        }
        return r;
      },
    });
    assert.ok(echoue(bilan, /second passage/), echecs(bilan).join('\n'));
  });
});

// Une valeur d'objet du fichier corrigé des demandes, absente du modèle (pour le mutant des messages).
const { lireFichier } = await import('../src/tableur/index.js');
const corrige = [...ressources.values()].map((r) => r.octets).find((o) => Buffer.from(o).toString('utf8').includes('N° registre'));
const valeurDuFichier = lireFichier(corrige, modele.imports['fournitures:demandes'].source).lignes
  .map((l) => l.cellules?.Objet).map((c) => (typeof c === 'string' ? c : c?.texte ?? c?.valeur ?? null)).find((v) => typeof v === 'string' && v.length >= 4 && !JSON.stringify(modele).includes(v));

describe('section « Reprise de données » du bon', () => {
  test('décrit chaque reprise, ses réserves et ses lignes fixes', () => {
    const { section, reserves, horsChamp } = decrireReprise({ modele, essai });
    assert.equal(section.reprises.length, 2);
    const demandes = section.reprises.find((r) => r.reprise === 'fournitures:demandes');
    assert.match(demandes.source, /points-virgules, UTF-8/);
    assert.ok(demandes.correspondance.some((p) => /« Date de la demande » remplit .* jour\/mois\/année/.test(p)));
    assert.ok(demandes.correspondance.some((p) => /En attente → Soumise/.test(p)));
    assert.ok(demandes.correspondance.some((p) => /« Origine » = Ancien registre/.test(p)));
    assert.match(demandes.circuits, /écarté des approbateurs/);
    assert.ok(demandes.scenarios.length >= 5);
    assert.deepEqual(demandes.fichiers.sort(), ['demandes-essai-corrige.csv', 'demandes-essai.csv', 'demandes-motif-corrige.csv']);
    assert.ok(reserves.some((r) => /notInPast n'est pas contrôlée/.test(r)));
    assert.ok(reserves.some((r) => /s'écrivent sans transition/.test(r)));
    assert.ok(reserves.some((r) => /avec la mise à jour/.test(r)));
    assert.deepEqual(section.lignes, LIGNES_REPRISE);
    assert.deepEqual(horsChamp, [HORS_CHAMP_REPRISE]);
    const md = repriseEnMarkdown(section).join('\n');
    assert.match(md, /## Reprise de données/);
    assert.doesNotMatch(md, /fichier réel vérifié/);
  });

  test('une reprise jouée par aucun scénario est une réserve ; exemption de règle, unscoped et correctClosed aussi', () => {
    const m = structuredClone(modele);
    m.imports['fournitures:demandes'].correctClosed = { reason: 'Erreurs de saisie de l\'ancien registre' };
    m.imports['fournitures:demandes'].unscoped = 'allow';
    m.imports['fournitures:demandes'].exempt = { rules: ['inconnue'] };
    const { reserves } = decrireReprise({ modele: m, essai: { ...essai, scenarios: [] } });
    assert.equal(reserves.filter((r) => /jouée par aucun scénario/.test(r)).length, 2);
    assert.ok(reserves.some((r) => /Motif déclaré : Erreurs de saisie/.test(r)));
    assert.ok(reserves.some((r) => /unscoped/.test(r)));
    assert.ok(reserves.some((r) => /La règle « inconnue » n'est pas appliquée/.test(r)));
  });

  test('aucune section sans reprise', () => {
    assert.equal(decrireReprise({ modele: { ...modele, imports: {} }, essai }).section, null);
  });
});
