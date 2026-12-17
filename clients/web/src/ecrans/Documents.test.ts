import { describe, expect, test } from 'vitest';
import type { Enregistrement, MetaApplication } from '../api/types';
import { documentsOfferts, nomDuDocument } from './Documents';

const meta = {
  entities: {
    'materiel:DemandeSortie': { documents: [{ name: 'bon-de-sortie', label: 'Bon de sortie' }, { name: 'fiche', label: 'Fiche' }] },
    'materiel:Equipement': {},
  },
} as unknown as MetaApplication;

describe('menu « Documents »', () => {
  test('les documents de l\'entité que _allowed.documents permet, dans l\'ordre de l\'entité', () => {
    const enr = { id: 'd1', _allowed: { update: false, delete: false, transitions: [], documents: ['fiche', 'bon-de-sortie'] } } as Enregistrement;
    expect(documentsOfferts(meta, 'materiel:DemandeSortie', enr).map((d) => d.name)).toEqual(['bon-de-sortie', 'fiche']);
  });

  test('rien sans permission, ni sur une entité sans document, ni sans enregistrement', () => {
    const sans = { id: 'd1', _allowed: { update: false, delete: false, transitions: [], documents: [] } } as Enregistrement;
    expect(documentsOfferts(meta, 'materiel:DemandeSortie', sans)).toEqual([]);
    expect(documentsOfferts(meta, 'materiel:DemandeSortie', { id: 'd1' } as Enregistrement)).toEqual([]);
    expect(documentsOfferts(meta, 'materiel:Equipement', { id: 'e1', _allowed: { update: false, delete: false, transitions: [], documents: ['fiche'] } } as Enregistrement)).toEqual([]);
    expect(documentsOfferts(meta, 'materiel:DemandeSortie', null)).toEqual([]);
  });

  test('nom du fichier : libellé et désignation, caractères interdits remplacés', () => {
    expect(nomDuDocument('Bon de sortie', { id: 'd1', _display: 'DS/2027:0001' } as Enregistrement)).toBe('Bon de sortie - DS-2027-0001.pdf');
    expect(nomDuDocument('Bon', { id: 'd1' } as Enregistrement)).toBe('Bon.pdf');
  });
});
