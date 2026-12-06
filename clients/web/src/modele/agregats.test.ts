import { describe, expect, it } from 'vitest';
import type { Agregat } from '../api/types';
import { META, espaces } from '../tests/modele';
import { donneesDeGraphique, texteDeCellule, texteDePeriode } from './agregats';

const REGION = { langue: 'fr', fuseau: 'Africa/Dakar', devise: 'XOF' };

describe('mise en forme des agrégats', () => {
  it('écrit les périodes à la française', () => {
    expect(texteDePeriode('month', '2027-02', 'fr')).toBe('février 2027');
    expect(texteDePeriode('day', '2027-02-03', 'fr')).toBe('03/02/2027');
    expect(texteDePeriode('year', '2027', 'fr')).toBe('2027');
  });

  it('met en forme chaque cellule selon le type décrit par le serveur', () => {
    const t = (col: Parameters<typeof texteDeCellule>[1], v: unknown) => espaces(texteDeCellule(META, col, v, REGION));
    expect(t({ key: 'statut', kind: 'group', label: 'Statut', type: 'enum', enum: 'atelier:Statut' }, 'VALIDEE')).toBe('Validée');
    expect(t({ key: 'client', kind: 'group', label: 'Client', type: 'relation' }, { id: 'k1', _display: 'Teranga' })).toBe('Teranga');
    expect(t({ key: 'client', kind: 'group', label: 'Client', type: 'relation' }, null)).toBe('Non renseigné');
    expect(t({ key: 'sum:total', kind: 'measure', function: 'sum', label: 'Total', type: 'amount', currency: 'XOF', scale: 0 }, 229500)).toBe('229 500 F CFA');
    expect(t({ key: 'avg:quantite', kind: 'measure', function: 'avg', label: 'Q', type: 'decimal', scale: 2 }, 1.5)).toBe('1,5');
    expect(t({ key: 'avg:quantite', kind: 'measure', function: 'avg', label: 'Q', type: 'decimal', scale: 2 }, null)).toBe('—');
    expect(t({ key: 'count', kind: 'measure', function: 'count', label: 'Nombre', type: 'integer' }, 1234)).toBe('1 234');
    expect(t({ key: 'month:livraison', kind: 'group', granularity: 'month', label: 'Livraison (mois)', type: 'text' }, '2027-01')).toBe('janvier 2027');
    expect(t({ key: 'max:livraison', kind: 'measure', function: 'max', label: 'L', type: 'date' }, '2027-01-20')).toBe('20/01/2027');
  });

  it('passe deux regroupements en catégories et séries (énumération dans son ordre)', () => {
    const agregat: Agregat = {
      entity: 'atelier:Commande',
      columns: [
        { key: 'year:livraison', kind: 'group', granularity: 'year', label: 'Livraison (année)', type: 'text' },
        { key: 'statut', kind: 'group', label: 'Statut', type: 'enum', enum: 'atelier:Statut' },
        { key: 'count', kind: 'measure', function: 'count', label: 'Nombre', type: 'integer' },
      ],
      rows: [
        { 'year:livraison': '2026', statut: 'CLOSE', count: 2 },
        { 'year:livraison': '2027', statut: 'BROUILLON', count: 1 },
        { 'year:livraison': '2027', statut: 'CLOSE', count: 4 },
      ],
      total: 3,
      truncated: false,
    };
    expect(donneesDeGraphique(META, agregat, REGION)).toEqual({ categories: ['2026', '2027'], series: ['Brouillon', 'Close'], valeurs: [[0, 2], [1, 4]] });
    expect(donneesDeGraphique(META, { ...agregat, columns: [agregat.columns[0]!, agregat.columns[2]!], rows: [{ 'year:livraison': null, count: 3 }] }, REGION))
      .toEqual({ categories: ['Non renseigné'], series: ['Nombre'], valeurs: [[3]] });
  });
});
