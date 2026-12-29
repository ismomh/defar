// Calculs de la revue d'un changement : ce que dessinent les schémas, ce que deviennent les choix, ce que dit une demande.
import { describe, expect, it } from 'vitest';
import { cibleDuTrait, ciblesDuDessin, poserLesNotes } from '../metier/annotations';
import { apresRecalcul, apresRetouche, attendUneDecision, chronologie, compteDesNatures, demandeDeRefaire, demandeDeRetouche, demandePourAgent, dessinDesObjetsChange, dessinDuCycleChange, dollars, enClair, groupesDeLaRelecture, morceauxDeReponse, nomDeLigne, secondes, statutDe } from '../metier/revue';
import { sujetsDesSchemas } from '../vues/changements/Effet';
import { resumeDeLEffet } from '../vues/changements/EffetDonnees';
import { exempleDe } from '../vues/changements/Nouvelle';

describe('schémas avant et après', () => {
  const w = {
    fichier: 'a/w.json', label: 'Cycle', nature: 'modification', etatsAjoutes: ['En attente'], etatsRetires: [],
    schema: [{ code: 'BROUILLON', label: 'Brouillon', depart: true }, { code: 'EN_ATTENTE', label: 'En attente', marque: 'ajout' }, { code: 'ANCIEN', label: 'Ancien', marque: 'suppression' }],
    transitions: [{ id: 'attendre', label: 'Attendre', de: ['BROUILLON'], vers: 'EN_ATTENTE', deLibelles: ['Brouillon'], versLibelle: 'En attente', marque: 'ajout' }, { id: 'classer', label: 'Classer', de: ['BROUILLON'], vers: 'ANCIEN', deLibelles: ['Brouillon'], versLibelle: 'Ancien', marque: 'suppression' }],
  };
  const titres = (l: 'ensemble' | 'avant' | 'apres') => dessinDuCycleChange(w, l).noeuds.map((n) => n.titre).sort();
  it('un cycle : tout ensemble, puis chaque moment sans ce qui n\'y est pas', () => {
    expect(titres('ensemble')).toEqual(['Ancien', 'Brouillon', 'En attente']);
    expect(titres('avant')).toEqual(['Ancien', 'Brouillon']);
    expect(titres('apres')).toEqual(['Brouillon', 'En attente']);
    expect(dessinDuCycleChange(w, 'avant').liens).toHaveLength(1);
    expect(dessinDuCycleChange(w, 'apres').noeuds.every((n) => !n.marque)).toBe(true);
  });
  it('un sujet par cycle et par module', () => {
    const e = (module: string, entite: string) => ({ module, moduleLabel: module.toUpperCase(), entite, label: entite, nature: 'modification', attributs: [], relations: [] });
    expect(sujetsDesSchemas({ workflows: [w], entites: [e('a', 'X'), e('b', 'Y'), e('a', 'Z')] }).map((s) => s.libelle)).toEqual(['Cycle', 'Objets de A', 'Objets de B']);
    expect(sujetsDesSchemas({ workflows: [], entites: [e('a', 'X')] }).map((s) => s.libelle)).toEqual(['Objets']);
    expect(dessinDesObjetsChange([{ ...e('a', 'X'), nature: 'ajout' }], 'avant').noeuds).toEqual([]);
  });
});

describe('choix', () => {
  it('un recalcul retire le choix des seules lignes changées', () => {
    expect(apresRecalcul({ 0: 'garder', 1: 'ecarter', 2: 'garder' }, [1])).toEqual({ 0: 'garder', 2: 'garder' });
  });
  it('une retouche garde le choix des lignes reprises, à leur nouveau rang', () => {
    expect(apresRetouche({ 0: 'ecarter', 1: 'garder', 2: 'garder' }, [{ indice: 0, avant: null }, { indice: 1, avant: 0 }, { indice: 2, avant: 2 }])).toEqual({ 1: 'ecarter', 2: 'garder' });
  });
});

describe('mots', () => {
  it('ce que fait une proposition se compte, et une demande de retouche dit quoi remplacer', () => {
    expect(compteDesNatures({ ajout: 2, renommage: 1, modification: 1, suppression: 1 }).map((x) => x.texte)).toEqual(['2 ajouts', '2 modifications', '1 suppression']);
    expect(demandeDeRetouche({ id: 'p4', demande: 'Motif' }, 'Dire pourquoi', 'obligatoire ')).toMatch(/p4, « Motif »[^]*Dire pourquoi[^]*obligatoire\n[^]*remplace: "p4"/);
  });
  it('un résumé parle d\'objet et de cycle de vie, sans toucher aux noms du projet', () => {
    expect(enClair('Modification de l\'entité « Une entité » : ajoutée au workflow.')).toBe('Modification de l\'objet « Une entité » : ajoutée au cycle de vie.');
    expect(nomDeLigne({ sensibles: [{ titre: 'Portée élargie' }] })).toBe('Portée élargie');
  });
  it('durées, coûts et réponse', () => {
    expect([secondes(1240), secondes(61_000)]).toEqual(['1,2 s', '61 s']);
    expect([dollars(0.1234), dollars(null)]).toEqual(['0,123 USD', null]);
    expect(morceauxDeReponse('a **b** `c` <i>')).toEqual([{ sorte: 'texte', texte: 'a ' }, { sorte: 'gras', texte: 'b' }, { sorte: 'texte', texte: ' ' }, { sorte: 'code', texte: 'c' }, { sorte: 'texte', texte: ' <i>' }]);
  });
  it('la demande de refaire et la demande pour un agent se suffisent à elles-mêmes', () => {
    expect(demandeDeRefaire({ id: 'p4', demande: 'Ajouter un motif', peremption: { texte: 'le projet a changé.' } })).toMatch(/p4.*« Ajouter un motif ».*le projet a changé\.$/);
    const d = demandePourAgent({ projet: 'Congés', id: 'conges', libelle: 'l\'objet « Demande »', adresse: 'https://studio.exemple.test/p/conges/#/x' });
    for (const x of ['Congés', 'conges', 'Demande', 'https://studio.exemple.test/p/conges/#/x']) expect(d).toContain(x);
  });
});

it('la relecture range les changements par module, puis par élément', () => {
  const c = (module: string, nom: string) => ({ groupe: { module, moduleLabel: module.toUpperCase(), element: { sorte: 'entite', module, nom }, elementLabel: nom } });
  expect(groupesDeLaRelecture([c('a', 'X'), c('b', 'Y'), c('a', 'X'), c('a', 'Z'), {}]).map((m) => [m.label, m.elements.map((e) => [e.label, e.indices])])).toEqual([
    ['A', [['X', [0, 2]], ['Z', [3]]]], ['B', [['Y', [1]]]], ['Autres changements', [['Autres changements', [4]]]],
  ]);
});

it('l\'activité de l\'assistant garde l\'ordre et dit une réponse découpée', () => {
  const e = chronologie({ statut: 'terminée', evenements: [{ t: 10, type: 'info', titre: 'Réponse trop longue, l\'assistant découpe sa proposition', texte: '' }] });
  expect(e.map((x) => x.titre)).toEqual(['Réponse trop longue, l\'assistant découpe sa proposition']);
});

it('l\'exemple de saisie vient du projet ouvert, et se tait sans objet', () => {
  expect(exempleDe({ modules: [] } as any)).toBeNull();
  const x = exempleDe({ modules: [{ nom: 'a', entites: [{ nom: 'Pret', label: 'Prêt' }], roles: [], fonctionnalites: [] }] } as any)!;
  expect(JSON.parse(x.operations).map((o: any) => o.entite)).toEqual(['Pret', 'Pret']);
});

it('l\'effet sur les données se résume en une phrase', () => {
  const m = (plus: object) => ({ questions: [], automatiques: [], enAttente: 0, ...plus });
  expect(resumeDeLEffet(m({}))).toBe('Aucun effet sur les données');
  expect(resumeDeLEffet(m({ questions: [{ decision: { perte: true } }], automatiques: ['x'] }))).toBe('Tout est décidé, 1 changement automatique, 1 perte de données');
});

describe('notes sur un schéma', () => {
  const noeuds: any[] = [{ id: 'A', titre: 'Brouillon', sorte: 'État' }, { id: 'B', titre: 'Soumise', sorte: 'État' }];
  const liens: any[] = [{ id: 't|A', groupe: 'transition:t', source: 'A', cible: 'B', libelle: 'Soumettre', phrase: 'x' }, { id: 't|B', groupe: 'transition:t', source: 'B', cible: 'B', libelle: 'Soumettre', phrase: 'x' }];
  it('une transition de plusieurs états est une seule cible, numérotée sur chacun de ses traits', () => {
    expect(ciblesDuDessin(noeuds, liens).map((c) => c.cle)).toEqual(['A', 'B', 'transition:t']);
    const note = (n: number, cible: string): any => ({ n, cible });
    const d = poserLesNotes({ noeuds, liens }, [note(1, 'A'), note(2, 'transition:t'), note(4, 'A')]);
    expect(d.noeuds.map((n) => n.repere)).toEqual(['1, 4', undefined]);
    expect(d.liens.map((l) => l.repere)).toEqual(['2', '2']);
    expect(cibleDuTrait(liens, 't|B')).toBe('transition:t');
  });
});

it('où en est une proposition : le mot dit si le projet a changé, ou seulement le brouillon', () => {
  const dit = (x: object) => statutDe(x).texte;
  expect(dit({ statut: 'en attente' })).toBe('À décider');
  expect(dit({ statut: 'périmée' })).toBe('Périmée');
  expect(dit({ statut: 'refusée' })).toBe('Écartée');
  expect(dit({ statut: 'acceptée', decision: { cible: 'projet' } })).toBe('Dans le projet');
  expect(dit({ statut: 'acceptée', decision: { cible: 'brouillon' } })).toBe('Dans le brouillon');
  expect(dit({ statut: 'acceptée', decision: { cible: 'brouillon', publication: { statut: 'publié' } } })).toBe('Dans le projet');
  expect(dit({ statut: 'acceptée', decision: { cible: 'brouillon', publication: { statut: 'abandonné' } } })).toBe('Abandonnée avec son brouillon');
  expect([{ statut: 'en attente' }, { statut: 'périmée', aVerifier: true }, { statut: 'périmée' }].map(attendUneDecision)).toEqual([true, true, false]);
});
