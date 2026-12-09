import { describe, expect, it } from 'vitest';
import type { MetaApplication, Parametre } from '../api/types';
import { espaces, META, REGION } from '../tests/modele';
import { membreDuParametre, memeValeur, natureDuChangement, parModule, texteDesBornes, texteDuChangement, texteDuParametre } from './parametres';

const meta = { ...META, settings: [] } as MetaApplication;

function parametre(surcharges: Partial<Parametre> = {}): Parametre {
  return {
    id: 'atelier:seuil', module: 'atelier', name: 'seuil', label: 'Seuil', type: 'integer', default: 10, min: 1, max: 60, unit: 'jours ouvrés',
    value: 10, isDefault: true, editable: true, _version: 0, ...surcharges,
  };
}

describe('paramètres applicatifs : mise en forme', () => {
  it('membre équivalent : type, énumération et bornes du paramètre, en écriture', () => {
    expect(membreDuParametre(parametre({ type: 'enum', enum: 'atelier:Priorite', min: undefined, max: undefined }))).toMatchObject({ kind: 'attribute', name: 'seuil', type: 'enum', enum: 'atelier:Priorite', access: 'write' });
  });

  it('valeur suivie de son unité, selon le type ; énumération par son libellé ; booléen en Oui/Non', () => {
    expect(texteDuParametre(meta, parametre(), 10, REGION)).toBe('10 jours ouvrés');
    expect(espaces(texteDuParametre(meta, parametre({ unit: undefined }), 12500, REGION))).toBe('12 500');
    expect(texteDuParametre(meta, parametre({ type: 'decimal', unit: '%' }), 2.5, REGION)).toBe('2,5 %');
    expect(espaces(texteDuParametre(meta, parametre({ type: 'amount', unit: undefined }), 12500, REGION))).toBe('12 500 F CFA');
    expect(texteDuParametre(meta, parametre({ type: 'boolean', unit: 'x' }), true, REGION)).toBe('Oui');
    expect(texteDuParametre(meta, parametre({ type: 'boolean' }), false, REGION)).toBe('Non');
    expect(texteDuParametre(meta, parametre({ type: 'enum', enum: 'atelier:Priorite' }), 'HAUTE', REGION)).toBe('Haute');
    // Énumération inconnue du client : le code reste lisible.
    expect(texteDuParametre(meta, parametre({ type: 'enum', enum: 'ailleurs:Inconnue' }), 'X', REGION)).toBe('X');
    expect(texteDuParametre(meta, parametre({ type: 'date', unit: undefined }), '2026-09-01', REGION)).toBe('01/09/2026');
    expect(texteDuParametre(meta, parametre(), null, REGION)).toBe('—');
  });

  it('bornes écrites en clair : les deux, une seule, aucune ; dates « du … au … »', () => {
    expect(texteDesBornes(meta, parametre(), REGION)).toBe('De 1 à 60 jours ouvrés');
    expect(texteDesBornes(meta, parametre({ max: undefined }), REGION)).toBe('Au moins 1 jours ouvrés');
    expect(texteDesBornes(meta, parametre({ min: undefined, unit: undefined }), REGION)).toBe('Au plus 60');
    expect(texteDesBornes(meta, parametre({ type: 'boolean', min: undefined, max: undefined }), REGION)).toBeNull();
    expect(texteDesBornes(meta, parametre({ type: 'date', unit: undefined, min: '2026-01-01', max: '2027-12-31' }), REGION)).toBe('Du 01/01/2026 au 31/12/2027');
    expect(texteDesBornes(meta, parametre({ type: 'date', unit: undefined, min: '2026-01-01', max: undefined }), REGION)).toBe('À partir du 01/01/2026');
    expect(texteDesBornes(meta, parametre({ type: 'date', unit: undefined, min: undefined, max: '2027-12-31' }), REGION)).toBe("Jusqu'au 31/12/2027");
    expect(espaces(texteDesBornes(meta, parametre({ type: 'amount', unit: undefined, min: 0, max: 1000000 }), REGION) ?? '')).toBe('De 0 F CFA à 1 000 000 F CFA');
  });

  it('journal : modification, retour au défaut, et valeur fixée à ce qu\'était le défaut (before = after, reset faux)', () => {
    const p = parametre();
    const par = { login: 'K001', label: 'Khady Sarr' };
    expect(natureDuChangement({ before: 10, after: 8, reset: false })).toBe('modifie');
    expect(natureDuChangement({ before: 8, after: 10, reset: true })).toBe('defaut');
    expect(natureDuChangement({ before: 10, after: 10, reset: false })).toBe('fixe');
    expect(texteDuChangement(meta, p, { at: '2027-01-04T09:00:00Z', by: par, before: 10, after: 8, reset: false }, REGION)).toBe('10 jours ouvrés → 8 jours ouvrés');
    expect(texteDuChangement(meta, p, { at: '2027-01-04T09:00:00Z', by: par, before: 8, after: 10, reset: true }, REGION)).toBe('Retour au défaut : 8 jours ouvrés → 10 jours ouvrés');
    expect(texteDuChangement(meta, p, { at: '2027-01-04T09:00:00Z', by: par, before: 10, after: 10, reset: false }, REGION)).toBe('Fixé à 10 jours ouvrés : ne suit plus le défaut livré');
  });

  it('valeurs identiques et regroupement par module dans l\'ordre du modèle', () => {
    expect(memeValeur(8, 8)).toBe(true);
    expect(memeValeur(8, '8')).toBe(false);
    expect(memeValeur(null, undefined)).toBe(true);
    const a = parametre({ id: 'b:x', module: 'b' });
    const b = parametre({ id: 'a:y', module: 'a' });
    const c = parametre({ id: 'b:z', module: 'b' });
    expect(parModule([a, b, c]).map((g) => [g.module, g.parametres.map((p) => p.id)])).toEqual([['b', ['b:x', 'b:z']], ['a', ['a:y']]]);
  });
});
