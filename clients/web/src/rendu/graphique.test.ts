import { describe, expect, it } from 'vitest';
import { barre, dessiner, graduations, libellesTiennent } from './graphique';

const DONNEES = { categories: ['Service des études', 'Service logistique'], series: [''], valeurs: [[2], [9]] };

describe('géométrie des graphiques (règles de wf-chart)', () => {
  it("part de zéro, sur des valeurs rondes, sans pas fractionnaire pour des comptes", () => {
    expect(graduations(0, 9, true)).toEqual({ min: 0, max: 10, pas: [0, 5, 10] });
    expect(graduations(0, 7, true).pas).toEqual([0, 2, 4, 6, 8]);
    expect(graduations(0, 0.9, false).pas).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(graduations(-3, 5, true)).toMatchObject({ min: -4, max: 6 });
    expect(graduations(0, 0, true)).toMatchObject({ min: 0, max: 1 });
  });

  it('dessine une barre par catégorie, arrondie au bout, avec infobulle et valeur', () => {
    const d = dessiner(DONNEES, { sorte: 'bar', afficherValeurs: true, largeur: 600, hauteur: 200 });
    expect(d.marques).toHaveLength(2);
    expect(d.marques.map((m) => m.infobulle)).toEqual(['Service des études : 2', 'Service logistique : 9']);
    expect(d.marques[0]!.d).toMatch(/^M[\d.]+,[\d.]+V[\d.]+Q/);
    expect(d.etiquettes.map((e) => e.texte)).toEqual(['2', '9']);
    // La plus grande valeur monte plus haut (y plus petit).
    const sommet = (chemin: string) => Number(/V([\d.]+)/.exec(chemin)![1]);
    expect(sommet(d.marques[1]!.d!)).toBeLessThan(sommet(d.marques[0]!.d!));
    expect(d.grille.find((g) => g.zero)).toBeTruthy();
  });

  it('attribue les couleurs dans l’ordre des séries, empile et nomme la série dans l’infobulle', () => {
    const d = dessiner({ categories: ['2026', '2027'], series: ['Annuel', 'Maladie'], valeurs: [[6, 0], [5, 3]] }, { sorte: 'bar', empile: true });
    expect(d.marques.map((m) => m.serie)).toEqual([0, 0, 1]);
    expect(d.marques[2]!.infobulle).toBe('2027 · Maladie : 3');
    expect(d.etiquettes).toEqual([]);
  });

  it('barres horizontales : libellés à gauche, valeurs à droite des barres', () => {
    const d = dessiner(DONNEES, { sorte: 'bar', horizontal: true, afficherValeurs: true });
    expect(d.categories.every((c) => c.ancre === 'end')).toBe(true);
    expect(d.etiquettes.every((e) => e.ancre === 'start')).toBe(true);
  });

  it('courbe sans lissage : un point par catégorie et par série', () => {
    const d = dessiner({ categories: ['janv.', 'févr.', 'mars'], series: ['2026', '2027'], valeurs: [[1, 2], [3, 1], [2, 2]] }, { sorte: 'line' });
    expect(d.courbes).toHaveLength(2);
    expect(d.courbes[0]!.points).toHaveLength(3);
    expect(d.marques.filter((m) => m.point)).toHaveLength(6);
  });

  it('secteurs en anneau : parts positives seulement, total au centre', () => {
    const d = dessiner({ categories: ['A', 'B', 'C'], series: [''], valeurs: [[3], [0], [1]] }, { sorte: 'pie', afficherValeurs: true });
    expect(d.marques.map((m) => m.serie)).toEqual([0, 2]);
    expect(d.total?.texte).toBe('4');
    expect(dessiner({ categories: ['A'], series: [''], valeurs: [[0]] }, { sorte: 'pie' }).anneauVide).not.toBeNull();
  });

  it('tronque les libellés trop longs et garde le libellé complet', () => {
    const d = dessiner({ categories: ['Un libellé beaucoup trop long pour la bande', 'B'], series: [''], valeurs: [[1], [2]] }, { sorte: 'bar', largeur: 280 });
    expect(d.categories[0]!.texte.endsWith('…')).toBe(true);
    expect(d.categories[0]!.complet).toBe('Un libellé beaucoup trop long pour la bande');
  });

  it('sait quand les libellés ne tiennent pas sous des barres verticales', () => {
    expect(libellesTiennent(['A', 'B'], 600)).toBe(true);
    expect(libellesTiennent(['Service des études', 'Service logistique', 'Direction générale'], 340)).toBe(false);
  });

  it("n'arrondit que l'extrémité opposée à l'axe", () => {
    expect(barre(0, 0, 10, 20, 'haut-plat')).toBe('M0,20V0Q0,0 0,0H10Q10,0 10,0V20Z');
    expect(barre(0, 0, 0, 20, 'haut')).toBe('');
  });
});
