// Corriger une anomalie en un clic (src/studio/corrections.js) : chaque correction proposée enlève l'anomalie, n'en crée
// aucune et passe par une saisie ordinaire ; là où la réponse n'est pas sûre, rien n'est proposé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ouvrirEspace, validerEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { operationDansElement } from '../src/assistant/outils.js';
import { correctionDe } from '../src/studio/corrections.js';

const projet = (nom) => ouvrirEspace(`examples/${nom}`, { catalogue: 'examples/catalogue' });
const apres = (espace, operations) => ({ ...appliquerOperations(espace, operations).espace, dossier: espace.dossier });
/** Anomalies comptées sans leur place : un composant retiré décale les suivants. */
const compter = (anomalies) => anomalies.reduce((m, a) => { const k = `${a.code}|${a.fichier}|${a.message}`; return m.set(k, (m.get(k) ?? 0) + 1); }, new Map());

/** Corrige une à une tout ce qui peut l'être ; rend les phrases, et ce qui reste. */
async function corriger(espace) {
  const phrases = [];
  for (let tour = 0; tour < 60; tour += 1) {
    const { anomalies } = await validerEspace(espace);
    const c = anomalies.map((a) => correctionDe(espace, a)).find(Boolean);
    if (!c) return { espace, phrases, reste: anomalies };
    assert.ok(c.operations.every((o) => operationDansElement(o, c.element, espace)), `${c.phrase} : la fiche gardée porte l'opération`);
    const suivant = apres(espace, c.operations);
    const [avant, ensuite] = [compter(anomalies), compter((await validerEspace(suivant)).anomalies)];
    for (const [k, n] of ensuite) assert.ok(n <= (avant.get(k) ?? 0), `${c.phrase} introduit ${k}`);
    assert.ok([...avant].some(([k, n]) => (ensuite.get(k) ?? 0) < n), `${c.phrase} ne corrige rien`);
    phrases.push(c.phrase);
    espace = suivant;
  }
  assert.fail('les corrections n\'en finissent pas');
}

test('un écran supprimé : son entrée de menu, les boutons et les tableaux qui l\'ouvraient', async () => {
  const { phrases, reste } = await corriger(apres(projet('gestion-salles'), [
    { op: 'supprimerEcran', module: 'reservations', fonctionnalite: 'gerer-salles', ecran: 'salle-list' },
    { op: 'supprimerEcran', module: 'reservations', fonctionnalite: 'gerer-salles', ecran: 'salle-detail' },
  ]));
  assert.ok(phrases.some((p) => p.startsWith('Retirer du menu l\'entrée « Salles »')), phrases.join('\n'));
  assert.ok(!reste.some((a) => a.code === 'ecran-introuvable' && /feature\.json|\/screens\//.test(a.fichier)));
});

test('un attribut supprimé : ses champs et ses colonnes, avec leur en-tête', async () => {
  const depart = apres(projet('gestion-salles'), [{ op: 'supprimerAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite' }]);
  const { espace, phrases, reste } = await corriger(depart);
  assert.ok(phrases.some((p) => p.startsWith('Retirer la colonne')) && phrases.some((p) => p.startsWith('Retirer de l\'écran le champ')), phrases.join('\n'));
  assert.ok(!reste.some((a) => /\/bind/.test(a.chemin)));
  // Les lignes d'essai se corrigent toutes à la fois.
  assert.equal(phrases.filter((p) => /enregistrements d'essai/.test(p)).length, 1);
  // La règle qui s'en servait reste à revoir : sa réponse n'est pas sûre.
  assert.ok(reste.some((a) => a.fichier.endsWith('rules.json')));
  for (const [f, d] of espace.fichiers) {
    if (!f.includes('/screens/')) continue;
    JSON.stringify(d, (_, x) => { if (x && typeof x === 'object' && Array.isArray(x.bind) && typeof x.columns === 'string') assert.equal(x.columns.split('|').length, x.bind.length, f); return x; });
  }
});

test('un objet supprimé : le contrôle ne tombe pas, et les droits sur lui partent', async () => {
  const depart = apres(projet('suivi-achats'), [{ op: 'supprimerEntite', module: 'achats', entite: 'DemandeAchat' }]);
  const { phrases } = await corriger(depart);
  assert.ok(phrases.some((p) => /^Retirer du rôle « .+ » ses droits sur « DemandeAchat »/.test(p)), phrases.join('\n'));
});

test('une capacité dont le modèle se sert, un élément qu\'un autre module utilise', async () => {
  const espace = projet('suivi-achats');
  const app = structuredClone(espace.fichiers.get('app.json'));
  app.activations = { ...app.activations, notifications: false };
  const module = structuredClone(espace.fichiers.get('modules/achats/module.json'));
  delete module.exports?.roles;
  const depart = { ...espace, fichiers: new Map([...espace.fichiers, ['app.json', app], ['modules/achats/module.json', module]]) };
  const { phrases, reste } = await corriger(depart);
  assert.ok(phrases.some((p) => p.startsWith('Activer la capacité')), phrases.join('\n'));
  assert.ok(phrases.some((p) => p.startsWith('Permettre aux autres modules d\'utiliser')), phrases.join('\n'));
  assert.deepEqual(reste.filter((a) => a.gravite === 'erreur').map((a) => a.message), []);
});

test('rien n\'est proposé quand la réponse n\'est pas sûre', async () => {
  const depart = apres(projet('conges'), [{ op: 'supprimerPersona', persona: Object.keys(projet('conges').fichiers.get('trial.json').personas)[0] }]);
  const { anomalies } = await validerEspace(depart);
  assert.ok(anomalies.length);
  assert.deepEqual(anomalies.map((a) => correctionDe(depart, a)).filter(Boolean), []);
});

test('un message que plus rien n\'envoie se retire d\'un clic, sauf si un scénario l\'attend', async () => {
  const { phrases } = await corriger(apres(projet('suivi-achats'), [{ op: 'ajouterNotification', module: 'achats', notification: 'oubli', definition: { label: 'Oublié', entity: 'DemandeAchat', subject: 'x' } }]));
  assert.ok(phrases.includes('Retirer le message « Oublié », que plus rien n\'envoie.'), phrases.join('\n'));
  const espace = projet('suivi-achats');
  const w = [...espace.fichiers].filter(([f]) => f.endsWith('/workflow.json'));
  for (const [f, d] of w) for (const t of d.transitions) if (t.onComplete) espace.fichiers.set(f, { ...espace.fichiers.get(f), transitions: espace.fichiers.get(f).transitions.map((x) => (x.id === t.id ? { ...x, onComplete: undefined } : x)) });
  const oublies = (await validerEspace(espace)).anomalies.filter((a) => a.code === 'notification-inutilisee');
  assert.ok(oublies.length > 0 && oublies.every((a) => correctionDe(espace, a) === null));
});

test('une exigence qui citait un élément retiré s\'en délie, et reste', async () => {
  const espace = apres(projet('conges'), [{ op: 'lierExigence', identifiant: 'E1', element: 'conges:features.saisir-demandes.workflow.transitions.annuler' }, { op: 'supprimerTransition', module: 'conges', fonctionnalite: 'saisir-demandes', transition: 'annuler' }]);
  const a = (await validerEspace(espace)).anomalies.find((x) => x.code === 'reference-inconnue' && x.fichier === 'requirements.json');
  const c = correctionDe(espace, a);
  assert.match(c.phrase, /« annuler », qui n'existe plus, réalise E1/);
  const ensuite = apres(espace, c.operations);
  assert.ok(!(await validerEspace(ensuite)).anomalies.some((x) => x.code === 'reference-inconnue' && x.fichier === 'requirements.json'));
});
