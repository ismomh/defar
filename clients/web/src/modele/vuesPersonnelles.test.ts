import { describe, expect, it } from 'vitest';
import { META_DE_GALERIE as meta } from '../galerie/donnees';
import { cheminsDeFiltres } from './filtres';
import { aGarder, memesReglages, reglagesDe, relireVues, SANS_REGLAGE, type VuePersonnelle } from './vuesPersonnelles';

const entite = 'atelier:Commande';
const admis = { meta, entite, chemins: cheminsDeFiltres(meta, entite, Object.keys(meta.entities[entite]!.members)), triables: ['budget'], groupables: ['statut'], vues: ['a-traiter'] };
const V: VuePersonnelle = { id: 'a1', nom: 'Matin', base: 'a-traiter', filtres: [{ chemin: 'statut', operateur: 'est', valeur: 'SOUMISE' }, { chemin: 'budget', operateur: 'gte', valeur: 5 }], avance: null, tri: { chemin: 'budget', ordre: 'descend' }, groupe: 'statut' };

describe('vues personnelles', () => {
  it("dit quand l'application a changé et que la vue montre plus que son nom", () => {
    expect(reglagesDe(admis, V)).toEqual({ filtres: V.filtres, avance: null, tri: V.tri, groupe: 'statut', base: 'a-traiter', reduite: false });
    expect(reglagesDe({ ...admis, vues: [] }, V)).toMatchObject({ base: null, reduite: true });
    expect(reglagesDe(admis, { ...V, filtres: [{ chemin: 'disparu', operateur: 'est', valeur: 1 }] })).toMatchObject({ filtres: [], reduite: true });
    expect(reglagesDe(admis, { ...V, avance: { lien: 'et', termes: [{ chemin: 'statut', operateur: 'est', valeur: 'INCONNU' }] } })).toMatchObject({ avance: null, reduite: true });
    // Un tri perdu ne montre rien de plus.
    expect(reglagesDe(admis, { ...V, tri: { chemin: 'disparu', ordre: 'ascend' } })).toMatchObject({ tri: null, reduite: false });
  });
  it("compare sans tenir compte de l'ordre des pastilles", () => {
    expect(memesReglages(V, { ...V, filtres: [...V.filtres].reverse() })).toBe(true);
    expect(memesReglages(V, SANS_REGLAGE)).toBe(false);
    expect(memesReglages(V, { ...V, tri: null, groupe: null })).toBe(false);
  });
  it("ne garde pas le nom d'un enregistrement lié", () => {
    const lien = { chemin: 'client', operateur: 'est' as const, valeur: { id: 'x', _display: 'Awa' } };
    const garde = aGarder({ filtres: [lien], avance: { lien: 'ou', termes: [{ ...lien, operateur: 'parmi', valeur: [lien.valeur] }, { lien: 'et', termes: [lien] }] }, tri: null, groupe: null });
    expect(JSON.stringify(garde)).not.toContain('Awa');
    expect(memesReglages(garde, { filtres: [lien], avance: null, tri: null, groupe: null })).toBe(false);
    expect(memesReglages({ ...garde, avance: null }, { filtres: [lien], avance: null, tri: null, groupe: null })).toBe(true);
  });
  it('ignore ce qui n\'a pas la forme attendue', () => {
    expect(relireVues(JSON.parse(JSON.stringify([V])))).toEqual([V]);
    for (const x of [null, {}, [null], [{ ...V, filtres: [3] }], [{ ...V, nom: '' }], [{ ...V, avance: { lien: 'et', termes: [{ lien: 'ou', termes: [{}] }] } }]]) expect(relireVues(x)).toEqual([]);
  });
});
