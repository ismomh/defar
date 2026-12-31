import { describe, expect, it } from 'vitest';
import type { Approbation, Enregistrement, TransitionDeWorkflow } from '../api/types';
import { suiteEnAttente, texteDIssue } from './issueDActe';

const circuit = (canDecide: boolean, transition = 'valider') => ({ transition, canDecide, steps: [] }) as unknown as Approbation;
const enr = (approbation?: Approbation | null): Enregistrement => ({ id: 'c1', ...(approbation === undefined ? {} : { _approval: approbation }) });
const soumettre: TransitionDeWorkflow = { id: 'soumettre', label: 'Soumettre', from: ['BROUILLON'], to: 'SOUMISE' };
const valider: TransitionDeWorkflow = { id: 'valider', label: 'Valider', from: ['SOUMISE'], to: 'VALIDEE', approval: 'validation' };
const rejeter: TransitionDeWorkflow = { id: 'rejeter', label: 'Rejeter', from: ['SOUMISE'], to: 'REJETEE', reject: true };

describe('ce que lit la personne après son action', () => {
  it('qui envoie une demande apprend qu\'elle est en attente, même s\'il est aussi approbateur', () => {
    for (const apres of [circuit(false), circuit(true)]) {
      expect(texteDIssue({ nom: 'Soumettre', transition: soumettre, avant: enr(null), apres: enr(apres) })).toBe("Soumettre : action enregistrée, demande envoyée et en attente d'approbation");
    }
  });
  it('sans circuit, l\'action est enregistrée, rien de plus', () => {
    expect(texteDIssue({ nom: 'Annuler', transition: { ...soumettre, id: 'annuler' }, avant: enr(circuit(false)), apres: enr(null) })).toBe('Annuler : action enregistrée');
  });
  it('qui décide lit son accord, le dernier compris', () => {
    const dire = (apres: Enregistrement) => texteDIssue({ nom: 'Valider', transition: valider, avant: enr(circuit(true)), apres });
    expect(dire(enr(circuit(false)))).toBe('Valider : votre accord est enregistré');
    expect(dire(enr(null))).toBe('Valider : action enregistrée, votre accord était le dernier attendu');
    // Un second circuit s'ouvre, ou l'enregistrement n'est plus lisible : on ne dit pas que c'était le dernier.
    expect(dire(enr(circuit(false, 'approuver')))).toBe('Valider : votre accord est enregistré');
    expect(dire(enr())).toBe('Valider : votre accord est enregistré');
  });
  it('un refus, une décision en remplacement', () => {
    expect(texteDIssue({ nom: 'Rejeter', transition: rejeter, avant: enr(circuit(true)), apres: enr(null) })).toBe('Rejeter : votre refus est enregistré');
    expect(texteDIssue({ nom: 'Rejeter', transition: rejeter, avant: enr(circuit(false)), apres: enr(null) })).toBe('Rejeter : action enregistrée');
    expect(texteDIssue({ nom: 'Valider', transition: valider, avant: enr(circuit(true)), apres: enr(circuit(false)), pour: { login: 'A2', label: 'Yann Carre' } })).toBe('Valider : votre accord est enregistré, en remplacement de Yann Carre');
  });
  it('plusieurs dossiers : tous, une partie, aucun', () => {
    expect([suiteEnAttente(3, 3), suiteEnAttente(2, 3), suiteEnAttente(0, 3)]).toEqual([", en attente d'approbation", ", dont 2 en attente d'approbation", '']);
  });
});
