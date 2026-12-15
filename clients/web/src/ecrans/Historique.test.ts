import { describe, expect, it } from 'vitest';
import type { EntreeDHistorique } from '../api/types';
import { META, REGION } from '../tests/modele';
import { phraseDeLEntree, valeursDeLEntree } from './Historique';

const commun = { at: '2027-01-04T08:00:00Z', by: { login: 'A001', label: 'Zoé Exemple' }, source: 'engine' };

describe("entrées de l'historique d'un enregistrement", () => {
  it('dit chaque acte avec ses libellés figés', () => {
    expect(phraseDeLEntree({ ...commun, kind: 'created' })).toBe('Création');
    expect(phraseDeLEntree({ ...commun, kind: 'transition', transition: 'soumettre', transitionLabel: 'Soumettre', from: 'BROUILLON', fromLabel: 'Brouillon', to: 'SOUMISE', toLabel: 'Soumise' }))
      .toBe('« Soumettre » : Brouillon → Soumise');
    expect(phraseDeLEntree({ ...commun, kind: 'step', circuit: 'validation', circuitLabel: 'Validation', run: 'r1', rank: 1, stepLabel: 'Chef de service', outcome: 'rejected' }))
      .toBe('Étape « Chef de service » (Validation) rejetée');
    expect(phraseDeLEntree({ ...commun, kind: 'step', circuit: 'validation', run: 'r1', rank: 3, stepLabel: 'Directeur', outcome: 'skipped' }))
      .toBe('Étape « Directeur » passée (non requise)');
  });

  it("dit une création par reprise de données : la reprise et l'état écrit, sans transition", () => {
    const reprise: EntreeDHistorique = { ...commun, source: 'import', kind: 'created', import: 'fournitures:demandes', importLabel: "Demandes de l'ancien registre", run: 'l1', to: 'VALIDEE', toLabel: 'Validée' };
    expect(phraseDeLEntree(reprise)).toBe("Création par la reprise « Demandes de l'ancien registre », à l'état Validée");
    expect(phraseDeLEntree({ ...reprise, to: undefined, toLabel: undefined })).toBe("Création par la reprise « Demandes de l'ancien registre »");
  });

  it("nomme le circuit d'une clôture par son libellé figé, même sans étape du même tour", () => {
    const close: EntreeDHistorique = { ...commun, kind: 'closed', circuit: 'visa', circuitLabel: 'Visa', run: 'r1', outcome: 'rejected', closedBy: 'refuser' };
    expect(phraseDeLEntree(close, [close])).toBe('Circuit « Visa » clos : rejeté');
    expect(phraseDeLEntree({ ...close, outcome: 'cancelled', closedBy: 'annuler' })).toBe('Circuit « Visa » clos : annulé');
  });

  it("à défaut de libellé sur la clôture, le prend aux étapes du même tour, et dit une suppression", () => {
    const etape: EntreeDHistorique = { ...commun, kind: 'step', circuit: 'validation', circuitLabel: 'Validation', run: 'r1', rank: 1, stepLabel: 'Chef', outcome: 'approved' };
    const close: EntreeDHistorique = { ...commun, kind: 'closed', circuit: 'validation', run: 'r1', outcome: 'approved', closedBy: 'valider' };
    expect(phraseDeLEntree(close, [etape, close])).toBe('Circuit « Validation » clos : approuvé');
    expect(phraseDeLEntree({ ...close, run: 'r2' }, [etape])).toBe('Circuit clos : approuvé');
    expect(phraseDeLEntree({ ...close, outcome: 'cancelled', closedBy: 'deleted' }, [etape, close])).toBe("Circuit « Validation » annulé : l'enregistrement est supprimé");
  });

  it('rend les valeurs servies, par le libellé du membre, un lien par son affichage', () => {
    const entree: EntreeDHistorique = { ...commun, kind: 'transition', transition: 'refuser', values: { note: 'Quantité à préciser', client: { id: 'c1', _display: 'Client fictif' }, urgent: true } };
    expect(valeursDeLEntree(META, 'atelier:Commande', entree, REGION)).toEqual(['Note : Quantité à préciser', 'Client : Client fictif', 'Urgent : Oui']);
    expect(valeursDeLEntree(META, 'atelier:Commande', { ...commun, kind: 'created' }, REGION)).toEqual([]);
  });
});
