import { describe, expect, it } from 'vitest';
import { applicable, fichiersAcceptes, libelleDuStatut, phraseDeLaMarque, phraseDuLot, texteDeLaFenetre, texteDeLaLigne, texteDesComptes } from './reprise';

const comptes = { created: 3, updated: 1, unchanged: 2, rejected: 0, warnings: 0 };
const fichier = { sha256: 'x', size: 10, lines: 6 };

describe('reprise de données : phrases du client', () => {
  it('compte les lignes par issue, au singulier et au pluriel, avertissements à part', () => {
    expect(texteDesComptes(comptes)).toBe('3 créées, 1 mise à jour, 2 inchangées, 0 refusée');
    expect(texteDesComptes({ ...comptes, rejected: 2, warnings: 1 })).toBe('3 créées, 1 mise à jour, 2 inchangées, 2 refusées ; 1 avertissement');
  });

  it("n'applique qu'un lot contrôlé sans refus, et le dit", () => {
    expect(applicable({ status: 'checked', counts: comptes })).toBe(true);
    expect(applicable({ status: 'checked', counts: { ...comptes, rejected: 1 } })).toBe(false);
    expect(applicable({ status: 'applied', counts: comptes })).toBe(false);
    expect(phraseDuLot({ status: 'checked', counts: comptes, file: fichier })).toMatch(/^Contrôle à blanc, rien n'a été écrit : 6 lignes lues, .*Le lot peut être appliqué, avec le même fichier\.$/);
    expect(phraseDuLot({ status: 'checked', counts: { ...comptes, rejected: 1 }, file: fichier })).toMatch(/un lot avec des refus ne s'applique pas\.$/);
    expect(phraseDuLot({ status: 'rejected', counts: { ...comptes, rejected: 1 }, file: fichier })).toMatch(/^Lot refusé à l'application, rien n'a été écrit/);
    expect(phraseDuLot({ status: 'applied', counts: comptes, file: { ...fichier, lines: 1 } })).toBe('Lot appliqué : 1 ligne lue, 3 créées, 1 mise à jour, 2 inchangées, 0 refusée.');
    expect([libelleDuStatut('checked'), libelleDuStatut('applied'), libelleDuStatut('rejected')]).toEqual(['Contrôlé à blanc', 'Appliqué', "Refusé à l'application"]);
  });

  it('désigne une ligne de la feuille principale ou de la feuille des lignes', () => {
    expect(texteDeLaLigne({ line: 4 })).toBe('Ligne 4');
    expect(texteDeLaLigne({ line: 5, sheet: 'Lignes' })).toBe('Lignes, ligne 5');
  });

  it("dit la fenêtre, avec l'instant de fermeture dans le fuseau de l'application", () => {
    expect(texteDeLaFenetre({ open: true, until: null }, 'Africa/Dakar')).toBe('La reprise de données est ouverte.');
    expect(texteDeLaFenetre({ open: true, until: '2027-03-31T18:00:00Z' }, 'Europe/Paris')).toBe("La reprise de données est ouverte jusqu'au 31/03/2027 20:00.");
    expect(texteDeLaFenetre({ open: false, until: null }, 'Africa/Dakar')).toMatch(/^La reprise de données est fermée/);
  });

  it('propose les fichiers du format déclaré', () => {
    expect(fichiersAcceptes({ source: { format: 'csv' } })).toBe('.csv,text/csv');
    expect(fichiersAcceptes({ source: { format: 'xlsx' } })).toMatch(/^\.xlsx,/);
  });

  it("dit d'où vient un enregistrement repris", () => {
    const marque = { import: 'fournitures:demandes', label: "Demandes de l'ancien registre", run: 'l1', outcome: 'created' as const, at: '2027-01-04T08:00:00Z', by: { login: 'A009', label: 'Zoé Exemple' } };
    expect(phraseDeLaMarque(marque, 'Africa/Dakar')).toBe("Repris par la reprise « Demandes de l'ancien registre », par Zoé Exemple le 04/01/2027 08:00");
    expect(phraseDeLaMarque({ ...marque, outcome: 'updated' }, 'Africa/Dakar')).toMatch(/^Mis à jour par la reprise/);
  });
});
