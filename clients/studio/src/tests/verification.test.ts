import { expect, it } from 'vitest';
import { libelleCite, numeroSuivant, parUrgence, referenceDe } from '../metier/besoin';
import { ajouter, modifier, supprimer } from '../metier/essai';
import { adresseNouveau, cheminVers, cyclesDuTrajet, identifiant, quiPeut, trajet } from '../metier/scenarios';
import { hautDuDetour } from '../schema/disposition';
import { lireRoute } from '../cadre/route';

const cycle: any = {
  sorte: 'cycle', module: 'm', fonctionnalite: 'f', nom: 'w', label: 'Cycle', etats: [{ code: 'B', label: 'Brouillon' }, { code: 'S', label: 'Soumise' }, { code: 'V', label: 'Validée' }, { code: 'A', label: 'Archivée' }], transitions: [], rolesModule: [], reglesModule: [],
  definition: { initial: 'B', final: ['A'], transitions: [{ id: 'soumettre', label: 'Soumettre', from: 'B', to: 'S', roles: ['agent'] }, { id: 'valider', label: 'Valider', from: 'S', to: 'V' }, { id: 'classer', from: 'B', to: 'A', system: true }, { id: 'rouvrir', from: 'A', to: 'B' }] },
};
const vise = (nom: string) => ({ vise: { sorte: 'transition', module: 'm', fonctionnalite: 'f', cycle: 'w', nom } });
const scenario: any = {
  etapes: [{}, vise('soumettre'), vise('valider'), vise('valider')],
  definition: { steps: [{ create: 'X', name: 'd' }, { transition: 'soumettre', on: 'd' }, { transition: 'valider', on: 'd', expect: { refused: true } }, { transition: 'valider', on: 'd' }] },
};

it('le trajet dit les étapes, le refus attendu et l\'étape rouge, en mots', () => {
  expect(cyclesDuTrajet(scenario)).toEqual([{ sorte: 'cycle', module: 'm', fonctionnalite: 'f', nom: 'w' }]);
  const { liens } = trajet(scenario, cycle);
  expect(liens.find((l) => l.id === 'soumettre|B')).toMatchObject({ note: 'étape 2', accent: true });
  expect(liens.find((l) => l.id === 'valider|S')!.phrase).toMatch(/Étape 4\. refus attendu, étape 3$/);
  expect(liens.find((l) => l.id === 'rouvrir|A')!.libelle).toBeUndefined();
  expect(trajet(scenario, cycle, 4).liens.find((l) => l.id === 'valider|S')).toMatchObject({ alerte: true, note: 'étape 4 · refus étape 3 · rouge étape 4' });
});
it('un scénario commencé suit le plus court chemin jusqu\'à la transition, sans le système', () => {
  expect(cheminVers(cycle, 'valider')!.map((t) => t.id)).toEqual(['soumettre', 'valider']);
  expect(cheminVers(cycle, 'rouvrir')).toBeNull();
  const personnes: any[] = [{ valeur: 'moussa', roles: ['chef'] }, { valeur: 'awa', roles: ['agent'] }];
  expect(quiPeut(personnes, cycle.definition.transitions[0], null)).toBe('awa');
  expect(identifiant('Une demande', 'm', [{ module: 'm', nom: 'une-demande' }])).toBe('une-demande-2');
  const r = lireRoute(adresseNouveau('m', 'f', { cycle: 'w', nom: 'valider' }));
  expect([r.creation, r.requete.get('transition')]).toEqual([{ module: 'm', fonctionnalite: 'f' }, 'w/valider']);
});
it('un lien qui saute des états passe au-dessus d\'eux', () => {
  const noeuds: any[] = ['a', 'b', 'c'].map((id) => ({ id, titre: id, sorte: 'État', forme: 'etat' }));
  const p = { a: { x: 0, y: 40 }, b: { x: 200, y: 10 }, c: { x: 400, y: 40 } };
  const lien = (source: string, cible: string): any => ({ id: `${source}${cible}`, source, cible, phrase: '' });
  expect(hautDuDetour(lien('a', 'c'), noeuds, p)).toBe(-14);
  expect(hautDuDetour(lien('a', 'b'), noeuds, p)).toBeNull();
});
it('le besoin montre d\'abord ce qui manque, et ne reprend pas un numéro', () => {
  const e = (id: string, verdict: any): any => ({ id, verdict });
  expect(parUrgence([e('E1', 'couverte'), e('E2', 'non jouée'), e('E3', 'en échec'), e('E4', 'non couverte')]).map((x) => x.id)).toEqual(['E4', 'E3', 'E2', 'E1']);
  expect(numeroSuivant({ exigences: [{ id: 'E2' }, { id: 'autre' }], hypotheses: [{ id: 'E3' }] }, 'E')).toBe('E4');
  expect(numeroSuivant(undefined, 'H')).toBe('H1');
  expect([referenceDe({ sorte: 'entite', module: 'm', nom: 'X' }), referenceDe({ sorte: 'cycle', module: 'm', nom: 'w' })]).toEqual(['m:entities.X', null]);
  expect(libelleCite('Entité « X », attribut « Y »')).toBe('Objet « X », champ « Y »');
});
it('un enregistrement d\'essai n\'envoie que ce qui a changé', () => {
  const f: any = { module: 'm', nom: 'X', label: 'X', nommant: 'titre', jeux: { sample: 'essai', seed: 'base' }, champs: [{ nom: 'titre', label: 'Titre', type: 'texte' }, { nom: 'note', label: 'Note', type: 'texte' }, { nom: 'lignes', label: 'Lignes', type: 'lignes', champs: [] }], enregistrements: [{ valeurs: { _ref: 'bon' } }] };
  const e: any = { origine: 'module', jeu: 'essai', position: 2, valeurs: { titre: 'Bon', note: 'n', lignes: [{ a: 1 }] } };
  expect(modifier(f, e, { titre: 'Bon', note: '', lignes: [{ a: 1, b: null }, {}] })).toEqual({ op: 'modifierEnregistrement', module: 'm', jeu: 'essai', position: 2, attendu: e.valeurs, changements: { note: null } });
  expect(modifier(f, e, e.valeurs)).toEqual({ erreur: 'Rien n\'a changé.' });
  expect(ajouter(f, { titre: 'Bon', note: null }, 'seed')).toEqual({ op: 'ajouterEnregistrement', module: 'm', jeu: 'base', entite: 'X', sorte: 'seed', valeurs: { _ref: 'bon-2', titre: 'Bon' } });
  expect(ajouter({ ...f, jeux: null }, { titre: 'Z' }, 'sample')).toMatchObject({ entite: 'm:X', valeurs: { _ref: 'z' } });
  expect(supprimer(f, { ...e, origine: 'essai' })).toMatchObject({ entite: 'm:X', position: 2 });
});
