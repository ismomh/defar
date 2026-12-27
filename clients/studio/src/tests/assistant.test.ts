import { expect, test } from 'vitest';
import { AUTREMENT, messageDesReponses } from '../metier/assistant';

const questions = [
  { question: 'Qui lit les observations ?', choix: [{ libelle: 'Les gestionnaires' }, { libelle: 'Tous' }] },
  { question: 'Quelle liste ?', choix: [{ libelle: 'Par salle', proposition: 'p3' }, { libelle: 'Par jour', proposition: 'p4' }] },
  { question: 'Un exemple ?' },
];

test('le message reprend chaque question répondue, la variante retenue, puis ce qui est écrit', () => {
  expect(messageDesReponses(questions, { 0: 'Tous', 1: 'Par jour' }, ' Merci. ')).toBe('Qui lit les observations ?\nRéponse : Tous\n\nQuelle liste ?\nRéponse : Par jour (je retiens la proposition p4)\n\nMerci.');
});
test('sans choix, ou avec « Autre réponse », seul ce qui est écrit part', () => {
  expect(messageDesReponses(questions, {}, 'Bonjour')).toBe('Bonjour');
  expect(messageDesReponses(questions, { 0: AUTREMENT }, '')).toBe('');
});
