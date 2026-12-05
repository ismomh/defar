import { describe, expect, it } from 'vitest';
import { espaces } from '../tests/modele';
import {
  decimalesDeDevise, deviseValide, formaterMontant, formaterNombre, formaterTaille, formaterTailleMaximale, lireTailleMaximale, symboleDeDevise,
} from './nombres';

describe('nombres', () => {
  it('sépare les milliers et écrit la virgule', () => {
    expect(espaces(formaterNombre(1234567.5))).toBe('1 234 567,5');
    expect(espaces(formaterNombre(12, 'fr', 2))).toBe('12');
    expect(espaces(formaterNombre(50, 'fr', 3))).toBe('50');
    expect(espaces(formaterNombre(12.5, 'fr', 3))).toBe('12,5');
    expect(espaces(formaterNombre(0.125, 'fr', 1))).toBe('0,1');
    expect(formaterNombre(0)).toBe('0');
  });

  it("n'écrit rien pour ce qui n'est pas un nombre", () => {
    expect(formaterNombre(null)).toBe('');
    expect(formaterNombre('12')).toBe('');
    expect(formaterNombre(Number.NaN)).toBe('');
  });
});

describe('montants', () => {
  it('écrit le franc CFA sans décimales et avec son abréviation', () => {
    expect(espaces(formaterMontant(12500, 'XOF'))).toBe('12 500 F CFA');
    expect(espaces(formaterMontant(2250000, 'XOF'))).toBe('2 250 000 F CFA');
    expect(espaces(formaterMontant(0, 'XOF'))).toBe('0 F CFA');
    // Sans échelle dans le modèle, les centimes ne sont pas cachés.
    expect(espaces(formaterMontant(21476.55, 'XOF'))).toBe('21 476,55 F CFA');
    expect(espaces(formaterMontant(12.5, 'EUR'))).toBe('12,50 €');
  });

  it("écrit l'euro avec deux décimales", () => {
    expect(espaces(formaterMontant(1234.5, 'EUR'))).toBe('1 234,50 €');
  });

  it('respecte le nombre de décimales du modèle', () => {
    expect(espaces(formaterMontant(3500, 'XOF', 'fr', 2))).toBe('3 500,00 F CFA');
    expect(espaces(formaterMontant(1234.567, 'EUR', 'fr', 0))).toBe('1 235 €');
  });

  it("écrit le nombre seul quand la devise n'est pas connue", () => {
    expect(espaces(formaterMontant(12500, null))).toBe('12 500');
    expect(espaces(formaterMontant(12500, 'franc'))).toBe('12 500');
    expect(formaterMontant('12500', 'XOF')).toBe('');
  });

  it('connaît le symbole et les décimales des devises', () => {
    expect(espaces(symboleDeDevise('XOF'))).toBe('F CFA');
    expect(symboleDeDevise('EUR')).toBe('€');
    expect(symboleDeDevise(null)).toBe('');
    expect(decimalesDeDevise('XOF')).toBe(0);
    expect(decimalesDeDevise('EUR')).toBe(2);
    expect(decimalesDeDevise('???')).toBe(2);
    expect(deviseValide('XOF')).toBe(true);
    expect(deviseValide('xof')).toBe(false);
  });
});

describe('tailles de fichier', () => {
  it('écrit une taille lisible', () => {
    expect(formaterTaille(0)).toBe('0 octet');
    expect(formaterTaille(820)).toBe('820 octets');
    expect(espaces(formaterTaille(1536))).toBe('1,5 Ko');
    expect(espaces(formaterTaille(204800))).toBe('200 Ko');
    expect(espaces(formaterTaille(5 * 1024 * 1024))).toBe('5 Mo');
    expect(formaterTaille(-1)).toBe('');
  });

  it('lit la taille maximale du modèle', () => {
    expect(lireTailleMaximale('200KB')).toBe(204800);
    expect(lireTailleMaximale('2MB')).toBe(2 * 1024 * 1024);
    expect(lireTailleMaximale('1.5 mb')).toBe(1.5 * 1024 * 1024);
    expect(lireTailleMaximale('512')).toBe(512);
    expect(lireTailleMaximale('gros')).toBeNull();
    expect(lireTailleMaximale(undefined)).toBeNull();
    expect(formaterTailleMaximale('200KB')).toBe('200 Ko');
    expect(formaterTailleMaximale('1.5MB')).toBe('1,5 Mo');
    expect(formaterTailleMaximale('gros')).toBe('gros');
  });
});
