import { describe, expect, it } from 'vitest';
import {
  ajouterMois, comparerElements, empiler, fenetre, filtreDeFenetre, joursDElement, ordonnerLignes, periodeVoisine, rangCouleur,
  requeteCalendrier, titreDePeriode, jourEnToutesLettres, type Vue,
} from './calendrier';

// Vecteurs partagés avec la référence (src/calendrier.js) : toute cible doit les passer.
import vecteurs from '../../../../tests/vecteurs/calendrier.json';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const V = vecteurs as unknown as Record<string, any[]>;

describe('calendrier : vecteurs de conformité', () => {
  it.each(V.fenetres!)('$nom', (v) => {
    expect(fenetre(v.vue as Vue, v.jour, v.precedente)).toEqual(v.attendu);
  });
  it.each(V.filtres!)('$nom', (v) => {
    expect(filtreDeFenetre(v.periode, v.debut, v.fin)).toEqual(v.attendu);
  });
  it.each(V.requetes!)('$nom', (v) => {
    expect(requeteCalendrier(v.composant, v.membres, { debut: v.debut, fin: v.fin })).toEqual(v.attendu);
  });
  it.each(V.jours!)('$nom', (v) => {
    expect(joursDElement(v.debut, v.fin, v.type, v.fuseau ?? 'UTC')).toEqual(v.attendu);
  });
  it.each(V.ordre!)('$nom', (v) => {
    expect([...v.elements].sort(comparerElements).map((e) => e.id)).toEqual(v.attendu);
  });
  it.each(V.empilement!)('$nom', (v) => {
    expect(empiler(v.elements)).toEqual(v.attendu);
  });
  it.each(V.lignes!)('$nom', (v) => {
    expect(ordonnerLignes(v.membre, v.valeurs)).toEqual(v.attendu);
  });
  it.each(V.couleurs!)('$nom', (v) => {
    expect(rangCouleur(v.code, v.codes)).toBe(v.attendu);
  });
});

describe('calendrier : textes et navigation', () => {
  it('titre de période : mois, semaine dans un mois, à cheval sur deux mois et deux années', () => {
    expect(titreDePeriode('month', fenetre('month', '2027-01-04'))).toBe('janvier 2027');
    expect(titreDePeriode('week', fenetre('week', '2027-01-04'))).toBe('semaine du 4 au 10 janvier 2027');
    expect(titreDePeriode('week', fenetre('week', '2027-03-31'))).toBe('semaine du 29 mars au 4 avril 2027');
    expect(titreDePeriode('week', fenetre('week', '2027-01-01'))).toBe('semaine du 28 décembre 2026 au 3 janvier 2027');
    expect(titreDePeriode('week', fenetre('week', '2027-02-01'))).toBe('semaine du 1er au 7 février 2027');
  });
  it('période voisine : semaine de lundi en lundi, mois au 1er', () => {
    expect(periodeVoisine('week', '2027-01-06', 1)).toBe('2027-01-11');
    expect(periodeVoisine('week', '2027-01-06', -1)).toBe('2026-12-28');
    expect(periodeVoisine('month', '2027-01-31', 1)).toBe('2027-02-01');
    expect(ajouterMois('2027-01-15', -1)).toBe('2026-12-01');
  });
  it('jour en toutes lettres', () => {
    expect(jourEnToutesLettres('2027-01-06')).toBe('mercredi 6 janvier 2027');
    expect(jourEnToutesLettres('2027-02-01', false)).toBe('lundi 1er février');
  });
  it('jours d\'un élément illisible : aucun', () => {
    expect(joursDElement('pas une date', null, 'date', 'UTC')).toEqual([]);
    expect(joursDElement(null, null, 'datetime', 'UTC')).toEqual([]);
  });
});
