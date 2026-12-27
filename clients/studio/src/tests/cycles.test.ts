import { expect, it } from 'vitest';
import { adresseDe, elementDeLAdresse } from '../../../../src/studio/adresses.js';
import { adresseDePage, lireRoute } from '../cadre/route';
import { conditionEtape, dessinDuCircuit, dessinDuCycle, joursDe, optionsApprobateurs, quiDe, quiFaitQuoi, surEtape, texteDelai, trajetDe } from '../metier/cycles';
import { nomEnTirets } from '../metier/noms';

const f: any = {
  sorte: 'cycle', module: 'achats', fonctionnalite: 'demander', nom: 'workflow', label: 'Cycle',
  etats: [{ code: 'B', label: 'Brouillon', initial: true }, { code: 'S', label: 'Soumise' }, { code: 'V', label: 'Validée' }, { code: 'P', label: 'Perdue' }],
  rolesModule: [{ nom: 'agent', label: 'Agent' }, { nom: 'chef', label: 'Chef' }],
  reglesModule: [{ nom: 'gros', label: 'Montant élevé', usage: 'condition' }, { nom: 'superieur', label: 'Supérieur', usage: 'approver' }],
  transitions: [{ id: 'valider', approbation: { etapes: [{}, { condition: 'Montant ≥ 5' }] } }],
  definition: {
    initial: 'B', final: ['V'], editableStates: ['B'],
    transitions: [{ id: 'soumettre', label: 'Soumettre', from: ['B', 'V'], to: 'S', roles: ['agent'] }, { id: 'valider', label: 'Valider', from: 'S', to: 'V', approval: 'visa' }, { id: 'refuser', label: 'Refuser', from: 'S', to: 'B' }, { id: 'clore', from: 'S', to: 'V', system: true }],
    approvals: { visa: { label: 'Visa', onReject: 'refuser', steps: [{ label: 'Chef', approver: { rule: 'superieur' }, timeout: 'P1D', onTimeout: 'remind' }, { label: 'Direction', approver: { role: 'chef' }, when: { rule: ['gros', { n: 5 }] } }] } },
  },
};

it('dessine un trait par état de départ, réunis sous la même transition', () => {
  const { noeuds, liens } = dessinDuCycle(f);
  expect(noeuds.map((n) => [n.id, n.forme, n.detail, n.alerte])).toEqual([['B', 'depart', 'Départ', undefined], ['S', 'etat', undefined, undefined], ['V', 'fin', 'Fin', undefined], ['P', 'etat', undefined, 'Aucune transition n\'y mène']]);
  expect(liens.filter((l) => l.groupe === 'transition:soumettre').map((l) => l.source)).toEqual(['B', 'V']);
  expect(liens.find((l) => l.source === 'S' && l.cible === 'V')!.libelle).toBe('Valider · approbation');
  expect(liens.find((l) => l.groupe === 'transition:clore')!.pointille).toBe(true);
});
it('un cycle tout neuf ne signale rien', () => {
  expect(dessinDuCycle({ ...f, definition: { ...f.definition, transitions: [] } }).noeuds.some((n) => n.alerte)).toBe(false);
});
it('dessine un circuit, à la suite ou en même temps, avec le refus', () => {
  const suite = dessinDuCircuit(f, 'visa');
  expect(suite.liens.filter((l) => !l.pointille).map((l) => l.id)).toEqual(['@demande>0', '0>1', '1>@accord']);
  expect(suite.liens.filter((l) => l.pointille).map((l) => l.id)).toEqual(['0>@refus', '1>@refus']);
  expect(suite.noeuds[1]).toMatchObject({ titre: '1. Chef', lignes: [{ texte: 'Supérieur' }, { texte: '1 jour, puis relance' }] });
  expect(suite.noeuds[2].lignes!.map((l) => l.texte)).toEqual(['Chef', 'Si montant ≥ 5']);
  const ensemble = dessinDuCircuit({ ...f, definition: { ...f.definition, approvals: { visa: { ...f.definition.approvals.visa, mode: 'parallel' } } } }, 'visa');
  expect(ensemble.liens.filter((l) => !l.pointille).map((l) => l.id)).toEqual(['@demande>0', '0>@accord', '@demande>1', '1>@accord']);
});
it('dit qui fait quoi', () => {
  const [soumettre, valider, refuser, clore] = f.definition.transitions;
  expect([soumettre, valider, refuser, clore].map((t) => quiDe(f, t))).toEqual(['Agent', 'Les approbateurs de « Visa »', 'Toute personne qui peut modifier la fiche', 'Le système, sans personne']);
  expect(quiFaitQuoi(f).map((x) => [x.label, x.gestes.map((g) => g.id)])).toEqual([['Agent', ['soumettre']], ['Toute personne qui peut modifier la fiche', ['refuser']]]);
  expect(trajetDe(f, soumettre)).toBe('Brouillon, Validée → Soumise');
  expect(optionsApprobateurs(f).map((o) => o.libelle)).toEqual(['Agent', 'Chef', 'Supérieur']);
  expect(conditionEtape(f, 'visa', 0)).toBeNull();
});
it('lit un délai en jours, et désigne une étape par sa place et son nom', () => {
  expect([joursDe('P3D'), joursDe('PT4H'), joursDe()]).toEqual([3, null, null]);
  expect(texteDelai({ timeout: 'PT4H', onTimeout: 'escalate' })).toBe('PT4H, puis escalade');
  expect(surEtape('visa', 1, () => ({ op: 'retirerEtapeApprobation' }))(f)).toEqual({ op: 'retirerEtapeApprobation', module: 'achats', fonctionnalite: 'demander', circuit: 'visa', position: 1, libelle: 'Direction' });
  expect(surEtape('visa', 9, () => ({}))(f)).toEqual({ erreur: 'Cette étape n\'existe plus.' });
});
it('tire un nom en tirets d\'un libellé', () => {
  expect(nomEnTirets('Valider la demande', ['valider-la-demande'])).toBe('valider-la-demande-2');
  expect(nomEnTirets('2e visa')).toBe('n-2e-visa');
});
it('état, circuit et étape ont une adresse, dans le panneau de leur cycle', () => {
  const cycle = { module: 'achats', fonctionnalite: 'demander', cycle: 'workflow' };
  for (const e of [{ sorte: 'etat', ...cycle, nom: 'S' }, { sorte: 'circuit', ...cycle, nom: 'visa' }, { sorte: 'etape', ...cycle, circuit: 'visa', nom: '1' }]) {
    const a = adresseDe(e)!;
    expect(elementDeLAdresse(a)).toEqual(e);
    const r = lireRoute(`${a}&vue=schema`);
    expect(r).toMatchObject({ vue: 'cycles', schema: true, element: { sorte: 'cycle', nom: 'workflow' }, panneau: e });
    expect(adresseDePage(r)).toBe('#/modele/cycles/achats/demander/workflow?vue=schema');
  }
});
