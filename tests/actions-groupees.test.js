// Actions sur plusieurs dossiers à la fois (bulk, business-lifecycle 2.8.0 ; docs/conception-actions-groupees.md) : ce
// que le validateur refuse, ce que /api/meta/app sert, ce que l'analyste lit dans la comparaison, la revue et le bon.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { demarrer } from '../src/execution/demarrage.js';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { releverSensibles } from '../src/sensibles.js';
import { actionsGroupeesEnMarkdown, decrireActionsGroupees } from '../src/fabrication/bon-actions-groupees.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const catalogue = join(racine, 'examples/catalogue');
const achats = join(racine, 'examples/suivi-achats');
const base = await chargerProjet(achats, { catalogue });
const materiel = await chargerProjet(join(racine, 'examples/epreuve-documents'), { catalogue });

const anomalies = (projet, mutation) => {
  const p = structuredClone(projet);
  mutation(p);
  return verifierProjet(p).anomalies.filter((a) => a.code === 'action-groupee-impossible');
};
const cycle = (p, module, fonctionnalite) => p.modules.get(module).features.get(fonctionnalite).elements.get('workflow.json').document;

describe('validateur', () => {
  test('les exemples sont acceptés', () => {
    const r = verifierProjet(structuredClone(base));
    assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
  });

  test('transition réservée au système', () => {
    const [a, ...reste] = anomalies(base, (p) => { const t = cycle(p, 'achats', 'demander-achat').transitions.find((x) => x.id === 'approuver'); t.system = true; });
    assert.equal(reste.length, 0);
    assert.match(a.chemin, /^\/transitions\/\d+\/bulk$/);
    assert.match(a.message, /réservée au système/);
  });

  test('champ exigé propre à un seul dossier : fichier, image, lignes, liste de liens', () => {
    const exiger = (membre, definir) => anomalies(base, (p) => {
      definir?.(p.modules.get('achats').domain.entities.DemandeAchat);
      cycle(p, 'achats', 'demander-achat').transitions.find((x) => x.id === 'refuser').requires = ['motifRefus', membre];
    });
    const cas = [
      ['piece', (e) => { e.attributes.piece = { type: 'file', label: 'Pièce' }; }, 'un fichier'],
      ['photo', (e) => { e.attributes.photo = { type: 'image', label: 'Photo' }; }, 'une image'],
      ['liens', (e) => { e.relations.liens = { kind: 'manyToMany', target: 'Fournisseur', label: 'Liens' }; }, 'une liste de liens'],
      ['parts', (e) => { e.relations.parts = { kind: 'oneToMany', target: 'Fournisseur', composition: true, label: 'Parts' }; }, 'des lignes'],
    ];
    for (const [membre, definir, quoi] of cas) {
      const r = exiger(membre, definir);
      assert.equal(r.length, 1, `${membre} : ${JSON.stringify(r)}`);
      assert.match(r[0].chemin, /^\/transitions\/\d+\/requires\/1$/);
      assert.ok(r[0].message.includes(quoi), r[0].message);
    }
    assert.deepEqual(exiger('fournisseur'), [], 'une relation vers un seul enregistrement vaut pour tous');
  });
});

describe('modèle résolu et /api/meta/app', () => {
  test('bulk servi pour les seules transitions que l\'analyste a permises', async () => {
    const { api } = await demarrer(achats, { catalogue });
    const meta = api.traiter({ methode: 'GET', chemin: '/api/meta/app', identifiant: 'fatou' }).corps;
    const t = meta.workflows.find((w) => w.entity === 'achats:DemandeAchat').transitions;
    assert.deepEqual(t.filter((x) => x.bulk).map((x) => x.id), ['viser', 'approuver', 'refuser']);
    assert.ok(t.filter((x) => !x.bulk).every((x) => !Object.hasOwn(x, 'bulk')), 'absent plutôt que faux');
  });

  test('aucune capacité d\'exécution de plus', () => {
    const avec = resoudreProjet(structuredClone(base)).modele;
    const p = structuredClone(base);
    for (const t of cycle(p, 'achats', 'demander-achat').transitions) delete t.bulk;
    assert.deepEqual(resoudreProjet(p).modele.capabilities, avec.capabilities);
  });
});

describe('ce que lit l\'analyste', () => {
  const regler = (transition, valeur) => {
    const avant = ouvrirEspace(achats, { catalogue });
    const apres = appliquerOperations(avant, [{ op: 'modifierTransition', module: 'achats', fonctionnalite: 'demander-achat', transition, changements: { bulk: valeur } }]);
    return { avant, apres: apres.espace ?? apres };
  };

  test('comparaison : la phrase dit le geste, dans les deux sens', () => {
    const resumes = (t, v) => { const { avant, apres } = regler(t, v); return comparer(avant, apres).map((c) => c.resume); };
    assert.deepEqual(resumes('soumettre', true), ['La transition « Soumettre » peut désormais se faire sur plusieurs dossiers à la fois.']);
    assert.deepEqual(resumes('approuver', null), ['La transition « Approuver » ne se fait plus que dossier par dossier.']);
  });

  test('revue sensible : signalée sur une décision d\'approbation seulement, et seulement quand on l\'active', () => {
    const { avant, apres } = regler('approuver', null);
    const signalements = releverSensibles(apres, avant);
    assert.equal(signalements.length, 1, JSON.stringify(signalements));
    assert.match(signalements[0].titre, /^« Approuver » sur .* peut se faire sur plusieurs dossiers à la fois$/);
    assert.equal(releverSensibles(avant, apres).length, 0);
    const refus = regler('refuser', null);
    assert.equal(releverSensibles(refus.apres, refus.avant).length, 1, 'le refus d\'un circuit est une décision');
    const autre = regler('soumettre', true);
    assert.deepEqual(releverSensibles(autre.avant, autre.apres), []);
  });

  test('bon de livraison : les décisions permises en nombre, avec leur circuit ; rien sinon', () => {
    const { section } = decrireActionsGroupees({ modele: resoudreProjet(structuredClone(base)).modele });
    assert.deepEqual(section.decisions.map((d) => [d.libelle, d.refus, d.circuits.length]), [['Viser', false, 1], ['Approuver', false, 1], ['Refuser', true, 2]]);
    assert.match(actionsGroupeesEnMarkdown(section).join('\n'), /\| Refuser \(refus\) \| Demande d'achat \|/);
    assert.equal(decrireActionsGroupees({ modele: resoudreProjet(structuredClone(materiel)).modele }).section, null);
  });
});
