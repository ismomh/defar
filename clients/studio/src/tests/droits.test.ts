import { describe, expect, it } from 'vitest';
import { adresseDePage, lireRoute } from '../cadre/route';
import { caseDAcces, changements, reunir } from '../metier/droits';
import { dessinDImpact } from '../metier/Liens';
import { apresGeste } from '../vues/application/commun';
import { dessinDesStructures, enOrdre, MAX_BLOCS, type Arbre } from '../vues/structures/dessin';

describe('adresses des droits', () => {
  it('un accès s\'ouvre dans le panneau de son rôle, et se ferme sur la fiche du rôle', () => {
    const r = lireRoute('#/modele/droits/achats/demandeur?objet=Fournisseur');
    expect(r.element).toEqual({ sorte: 'role', module: 'achats', nom: 'demandeur' });
    expect(r.panneau).toMatchObject({ sorte: 'acces', nom: 'Fournisseur', role: 'demandeur' });
    expect(adresseDePage(r)).toBe('#/modele/droits/achats/demandeur');
  });
  it('une ouverture se lit de même sur un rôle de l\'application', () => {
    const r = lireRoute('#/modele/droits/@application/agent?ouvre=achats:demander-achat');
    expect(r.element).toMatchObject({ sorte: 'roleApplicatif', nom: 'agent' });
    expect(r.panneau).toMatchObject({ sorte: 'ouverture', module: 'achats', nom: 'demander-achat', role: 'agent' });
    expect(adresseDePage(r)).toBe('#/modele/droits/@application/agent');
  });
});

describe('droits', () => {
  it('une case dit le mot, puis ce qui le restreint', () => {
    expect(caseDAcces(undefined).mot).toBeNull();
    expect(caseDAcces({ acces: 'Lecture', operations: '—', filtre: 'Toutes', masques: '—', exceptions: '—' })).toEqual({ mot: 'Consulte', detail: [] });
    expect(caseDAcces({ acces: 'Écriture', operations: 'création, modification, suppression', filtre: 'Mes demandes', masques: '—', exceptions: '—' }).detail).toEqual(['une partie des fiches']);
  });
  it('un champ à étiquettes donne une opération par différence', () => {
    expect(changements(['a', 'b'], ['b', 'c'], (x) => ({ op: 'plus', x }), (x) => ({ op: 'moins', x }))).toEqual({ operations: expect.arrayContaining([{ op: 'plus', x: 'c' }, { op: 'moins', x: 'a' }]) });
  });
  it('réunir un rôle non exporté l\'exporte dans la même saisie', () => {
    const role = { cle: 'achats:demandeur', module: 'achats', moduleLabel: 'Achats', nom: 'demandeur', label: 'Demandeur' };
    expect(reunir('agent', role)).toHaveLength(1);
    expect(reunir('agent', { ...role, aExporter: true })).toHaveLength(2);
  });
});

describe('organigramme', () => {
  const s = (cle: string, parent: string | null, profondeur: number, enfants: string[] = []) => ({ cle, libelle: cle, parent, profondeur, enfants, personas: [], reserves: [], herites: [] });
  it('se lit de haut en bas, et une boucle ne l\'arrête pas', () => {
    const a: Arbre = { racines: ['A'], structures: [s('A', null, 0, ['B', 'C']), s('B', 'A', 1, ['A']), s('C', 'A', 1)] };
    expect(enOrdre(a, 'A').map((x) => x.cle)).toEqual(['A', 'B', 'C']);
    expect(dessinDesStructures(a, null).liens).toHaveLength(2);
  });
  it('un grand arbre montre ses premiers niveaux, puis ce qu\'on ouvre', () => {
    const sites = Array.from({ length: 10 }, (_, i) => `S${i}`);
    const a: Arbre = { racines: ['A'], structures: [s('A', null, 0, sites), ...sites.flatMap((x) => [s(x, 'A', 1, [0, 1, 2, 3, 4].map((j) => `${x}-${j}`)), ...[0, 1, 2, 3, 4].map((j) => s(`${x}-${j}`, x, 2))])] };
    const ferme = dessinDesStructures(a, null);
    expect(ferme.noeuds.length).toBeLessThanOrEqual(MAX_BLOCS);
    expect(ferme.caches).toBe(50);
    expect(ferme.noeuds[1]!.detail).toContain('5 en dessous');
    expect(dessinDesStructures(a, 'S3').noeuds.map((n) => n.id)).toContain('S3-4');
    expect(dessinDesStructures(a, 'S3-4').noeuds.map((n) => n.id)).toContain('S3-4');
  });
});

it('schéma d\'impact : un bloc par sorte, de part et d\'autre, sans se toucher', () => {
  const lignes = ['entite', 'role', 'role', 'ecran', 'regle'].map((sorte, i) => ({ sorte, module: 'm', nom: `n${i}`, label: `L${i}` }));
  const d = dessinDImpact(lignes, { sorte: 'Objet', titre: 'Fournisseur' }, () => '');
  expect(d.noeuds).toHaveLength(5);
  expect(d.liens.every((l) => l.source === '@sujet' || l.cible === '@sujet')).toBe(true);
  expect(new Set(d.noeuds.map((n) => `${n.place!.x}:${n.place!.y}`)).size).toBe(5);
});

it('menu : une entrée monte, descend ou se retire', () => {
  const f = { menu: [{ groupe: 'G', entrees: ['a', 'b', 'c'] }] } as any;
  expect(apresGeste(f, 'G', 'b', 'monter')).toMatchObject({ changements: { items: ['b', 'a', 'c'] } });
  expect(apresGeste(f, 'G', 'b', 'descendre')).toMatchObject({ changements: { items: ['a', 'c', 'b'] } });
  expect(apresGeste(f, 'G', 'b', 'retirer')).toMatchObject({ changements: { items: ['a', 'c'] } });
  expect(apresGeste(f, 'G', 'z', 'monter')).toHaveProperty('erreur');
});
