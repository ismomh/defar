import { describe, expect, it } from 'vitest';
import {
  decalageDuFuseau, enInstant, formaterDate, formaterHeure, formaterInstant, formaterInstantLong, fuseauValide, instantVersLocal,
  lireDate, lireInstant, localVersInstant, nomDuDecalage,
} from './dates';

describe('dates sans heure', () => {
  it('écrit une date à la française, sans passer par un fuseau', () => {
    expect(formaterDate('2027-01-04')).toBe('04/01/2027');
    expect(formaterDate('2027-12-31')).toBe('31/12/2027');
  });

  it("refuse ce qui n'est pas une date", () => {
    expect(lireDate('2027-02-30')).toBeNull();
    expect(lireDate('04/01/2027')).toBeNull();
    expect(formaterDate('2027-13-01')).toBe('');
    expect(formaterDate(null)).toBe('');
    expect(formaterDate(20270104)).toBe('');
  });

  it('écrit une heure sans les secondes', () => {
    expect(formaterHeure('08:05')).toBe('08:05');
    expect(formaterHeure('18:30:45')).toBe('18:30');
    expect(formaterHeure('25:00')).toBe('');
  });
});

describe('instants', () => {
  it("ne lit que des instants complets, avec leur décalage", () => {
    expect(lireInstant('2027-01-04T08:00:00Z')).toBe(Date.UTC(2027, 0, 4, 8));
    expect(lireInstant('2027-01-04T09:00:00+01:00')).toBe(Date.UTC(2027, 0, 4, 8));
    expect(lireInstant('2027-01-04T08:00:00')).toBeNull();
    expect(lireInstant('2027-01-04')).toBeNull();
    expect(lireInstant(12)).toBeNull();
  });

  it("écrit l'instant comme l'API", () => {
    expect(enInstant(Date.UTC(2027, 0, 4, 8))).toBe('2027-01-04T08:00:00Z');
    expect(enInstant(Date.UTC(2027, 0, 4, 8, 0, 0, 250))).toBe('2027-01-04T08:00:00.250Z');
  });

  it("affiche l'instant dans le fuseau de l'application, pas dans celui du navigateur", () => {
    expect(formaterInstant('2027-01-04T08:00:00Z', 'Africa/Dakar')).toBe('04/01/2027 08:00');
    expect(formaterInstant('2027-01-04T08:00:00Z', 'Europe/Paris')).toBe('04/01/2027 09:00');
    expect(formaterInstant('2027-07-04T08:00:00Z', 'Europe/Paris')).toBe('04/07/2027 10:00');
    expect(formaterInstant('2027-01-04T23:30:00Z', 'Asia/Tokyo')).toBe('05/01/2027 08:30');
    expect(formaterInstant('pas un instant', 'UTC')).toBe('');
  });

  it("écrit l'instant en toutes lettres", () => {
    expect(formaterInstantLong('2027-01-04T08:00:00Z', 'Africa/Dakar')).toBe('lundi 4 janvier 2027 à 08:00');
    expect(formaterInstantLong('2027-01-04T23:30:00Z', 'Asia/Tokyo')).toBe('mardi 5 janvier 2027 à 08:30');
    expect(formaterInstantLong(null, 'UTC')).toBe('');
  });

  it("connaît le décalage d'un fuseau à un instant", () => {
    expect(decalageDuFuseau(Date.UTC(2027, 0, 4), 'Africa/Dakar')).toBe(0);
    expect(decalageDuFuseau(Date.UTC(2027, 0, 4), 'Europe/Paris')).toBe(3_600_000);
    expect(decalageDuFuseau(Date.UTC(2027, 6, 4), 'Europe/Paris')).toBe(7_200_000);
    expect(nomDuDecalage(Date.UTC(2027, 0, 4), 'Africa/Dakar')).toBe('UTC');
    expect(nomDuDecalage(Date.UTC(2027, 6, 4), 'Europe/Paris')).toBe('UTC+2');
    expect(nomDuDecalage(Date.UTC(2027, 0, 4), 'America/New_York')).toBe('UTC−5');
    expect(nomDuDecalage(Date.UTC(2027, 0, 4), 'Asia/Kolkata')).toBe('UTC+5:30');
  });

  it('reconnaît un fuseau valide', () => {
    expect(fuseauValide('Africa/Dakar')).toBe(true);
    expect(fuseauValide('Mars/Olympus')).toBe(false);
    expect(fuseauValide(null)).toBe(false);
  });
});

describe("saisie d'une date et heure", () => {
  it("convertit l'heure du mur dans le fuseau de l'application en instant, et retour", () => {
    expect(localVersInstant('2027-01-04T09:30', 'Africa/Dakar')).toBe('2027-01-04T09:30:00Z');
    expect(localVersInstant('2027-01-04T09:30:00', 'Europe/Paris')).toBe('2027-01-04T08:30:00Z');
    expect(localVersInstant('2027-07-04T09:30:00', 'Europe/Paris')).toBe('2027-07-04T07:30:00Z');
    expect(instantVersLocal('2027-07-04T07:30:00Z', 'Europe/Paris')).toBe('2027-07-04T09:30:00');
    expect(instantVersLocal('2027-01-04T08:00:00', 'UTC')).toBeNull();
    expect(localVersInstant('demain matin', 'UTC')).toBeNull();
  });

  it("pousse vers l'avant une heure qui n'existe pas (passage à l'heure d'été)", () => {
    // Le 28 mars 2027 à Paris, 02:30 n'existe pas : on passe de 02:00 à 03:00.
    expect(localVersInstant('2027-03-28T02:30:00', 'Europe/Paris')).toBe('2027-03-28T01:30:00Z');
    expect(instantVersLocal('2027-03-28T01:30:00Z', 'Europe/Paris')).toBe('2027-03-28T03:30:00');
  });

  it("désigne la première des deux heures identiques (retour à l'heure d'hiver)", () => {
    // Le 31 octobre 2027 à Paris, 02:30 existe deux fois.
    expect(localVersInstant('2027-10-31T02:30:00', 'Europe/Paris')).toBe('2027-10-31T00:30:00Z');
  });

  it('fait un aller-retour exact sur une année entière', () => {
    for (let jour = 0; jour < 365; jour += 7) {
      const instant = enInstant(Date.UTC(2027, 0, 1 + jour, 14, 15));
      for (const fuseau of ['Africa/Dakar', 'Europe/Paris', 'America/New_York', 'Asia/Kolkata']) {
        expect(localVersInstant(instantVersLocal(instant, fuseau)!, fuseau)).toBe(instant);
      }
    }
  });
});
