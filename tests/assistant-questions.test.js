// Questions de l'assistant à choix (outil questions_poser) : ce que la conversation garde, et la variante qui doit exister.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ajouterQuestions, questionsLues } from '../src/assistant/questions.js';
import { sansRedites } from '../src/assistant/outils-mcp.js';
import { boiteAOutils } from '../src/assistant/moteurs/en-processus.js';
import { messageAnalyste } from '../src/assistant/moteurs/consigne.js';

test('seul ce qui se lit est gardé : un choix unique, en double ou illisible ne se propose pas', () => {
  assert.deepEqual(questionsLues(null), []);
  assert.deepEqual(questionsLues([{ question: ' ' }, null, { question: 'Qui ?', exemple: '', choix: [{ libelle: 'A' }] }]), [{ question: 'Qui ?' }]);
  assert.deepEqual(questionsLues([{ question: 'Qui ?', exemple: 'Ali', choix: [{ libelle: 'A ' }, { libelle: 'A' }, {}, { libelle: 'B', proposition: 'p2' }, { libelle: 'C' }, { libelle: 'D' }, { libelle: 'E' }] }]),
    [{ question: 'Qui ?', exemple: 'Ali', choix: [{ libelle: 'A' }, { libelle: 'B', proposition: 'p2' }, { libelle: 'C' }, { libelle: 'D' }] }]);
});

test('une question reposée remplace la première', () => {
  assert.deepEqual(ajouterQuestions([{ question: 'A' }, { question: 'B' }], [{ question: 'A', exemple: 'x' }]), [{ question: 'B' }, { question: 'A', exemple: 'x' }]);
});

test('une variante cite une proposition qui existe ; sinon l\'outil refuse et rien n\'est montré', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-questions-'));
  try {
    cpSync('examples/gestion-salles', dossier, { recursive: true });
    const vus = [];
    const boite = boiteAOutils({ dossier, catalogue: 'examples/catalogue', evenement: (e) => vus.push(e.type) });
    await boite.types();
    const poser = (proposition) => boite.appeler('questions_poser', { questions: [{ question: 'Laquelle ?', choix: [{ libelle: 'A', proposition }, { libelle: 'B' }] }] });
    assert.equal((await poser('p99')).erreur, true);
    assert.ok(!vus.includes('questions'));
    const p = await boite.appeler('proposer', { demande: 'x', perimetre: [{ module: 'reservations', entite: 'Salle' }], operations: [{ op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: 'note', definition: { type: 'text', label: 'Note' }, pourquoi: 'x' }] });
    assert.ok(!(await poser(p.resultat.id)).erreur);
    assert.ok(vus.includes('questions'));
  } finally { rmSync(dossier, { recursive: true, force: true }); }
});

test('le schéma de proposer ne garde que les descriptions qui apprennent quelque chose', () => {
  const p = (description) => ({ type: 'string', description });
  assert.deepEqual(sansRedites({ oneOf: [{ description: 'Ajoute', properties: { entite: p('Entité'), label: p('Libellé'), nom: p('Nom du rôle'), description: p('Description') } }] }),
    { oneOf: [{ description: 'Ajoute', properties: { entite: { type: 'string' }, label: { type: 'string' }, nom: p('Nom du rôle'), description: { type: 'string' } } }] });
});

test('la suite rappelle au moteur les choix offerts', () => {
  const m = messageAnalyste({ demande: 'La première', suite: { demande: 'x', questions: [{ question: 'Qui ?', choix: [{ libelle: 'A' }, { libelle: 'B' }] }] } });
  assert.match(m, /Vos questions : Qui \? \(choix : A ; B\)/);
});
