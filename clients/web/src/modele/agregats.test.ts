import { describe, expect, it } from 'vitest';
import type { Agregat } from '../api/types';
import { META, espaces } from '../tests/modele';
import { donneesDeGraphique, metaDeLaSource, texteDeCellule, texteDeDuree, texteDePeriode } from './agregats';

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

  it('écrit un montant comme une liste : les décimales de la devise, et les centimes quand il y en a', () => {
    const t = (plus: object, v: unknown, entite: 'atelier:Commande' | null = null, meta = META) => espaces(texteDeCellule(meta, { key: 'm', kind: 'measure', function: 'sum', path: 'total', label: 'M', type: 'amount', currency: 'XOF', scale: 2, ...plus }, v, REGION, entite));
    expect(t({}, 6_000_000)).toBe('6 000 000 F CFA');
    expect(t({}, 21_476.55)).toBe('21 476,55 F CFA');
    expect(t({ currency: 'EUR' }, 12_500)).toBe('12 500,00 €');
    // Une moyenne : deux décimales au plus, aucune quand elle tombe juste.
    expect(t({ function: 'avg', scale: 4 }, 12_500)).toBe('12 500 F CFA');
    expect(t({ function: 'avg', scale: 4 }, 12_500.3333)).toBe('12 500,33 F CFA');
    // Sans devise connue, le nombre seul ; un groupe par montant se lit comme une mesure.
    expect(t({ currency: undefined }, 1_000)).toBe('1 000 F CFA');
    expect(t({ kind: 'group', function: undefined }, 6_000_000)).toBe('6 000 000 F CFA');
    // Une échelle écrite dans le modèle vaut partout, dans une liste comme ici.
    const commande = META.entities['atelier:Commande']!;
    const declaree = { ...META, entities: { ...META.entities, 'atelier:Commande': { ...commande, members: { ...commande.members, total: { ...commande.members.total!, type: 'amount', scale: 2 } } } } } as typeof META;
    expect(t({}, 6_000_000, 'atelier:Commande', declaree)).toBe('6 000 000,00 F CFA');
  });

  it('écrit un délai en minutes, en heures ou en jours, et une moyenne vide « — »', () => {
    expect([0, 0.75, 1, 5.5, 23.99, 24, 34.87, 76.2].map(texteDeDuree)).toEqual(['0 min', '45 min', '1 h', '5 h 30', '23 h 59', '1 j', '1 j 11 h', '3 j 4 h']);
    const col = { key: 'avg:duration', kind: 'measure', function: 'avg', label: 'Délai (moyenne)', type: 'decimal', scale: 2, unit: 'hours' } as const;
    expect(texteDeCellule(META, col, 76.2, REGION)).toBe('3 j 4 h');
    expect(texteDeCellule(META, col, null, REGION)).toBe('—');
  });

  it('ajoute les membres d\'une étape à l\'entité lue par la source des étapes, sans toucher aux métadonnées', () => {
    const vue = metaDeLaSource(META, 'atelier:Commande', 'steps');
    expect(vue.entities['atelier:Commande']!.members.decidedAt).toMatchObject({ type: 'datetime', label: 'Décidée le' });
    expect(vue.entities['atelier:Commande']!.members.statut).toBeDefined();
    expect(META.entities['atelier:Commande']!.members.decidedAt).toBeUndefined();
    expect(metaDeLaSource(META, 'atelier:Commande', undefined)).toBe(META);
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
