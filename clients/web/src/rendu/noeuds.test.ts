import { describe, expect, it } from 'vitest';
import {
  booleen, decouperCellules, entree, lignes, liste, nombre, normaliserContenu, parcourir, texte, type Composant,
} from './noeuds';

const composant = (noeud: unknown): Composant => {
  const [n] = normaliserContenu(noeud);
  if (!n || n.type !== 'composant') throw new Error('pas un composant');
  return n;
};

describe('normalisation du contenu wf', () => {
  it('lit une chaîne, un nœud ou une liste', () => {
    expect(normaliserContenu('Bonjour')).toEqual([{ type: 'texte', html: 'Bonjour' }]);
    expect(normaliserContenu(['a', '', 3])).toEqual([{ type: 'texte', html: 'a' }, { type: 'texte', html: '3' }]);
    expect(normaliserContenu(undefined)).toEqual([]);
    expect(normaliserContenu(null)).toEqual([]);
    expect(normaliserContenu(true)).toEqual([]);
  });

  it('sépare attributs, contenu et slots', () => {
    const c = composant({ card: { title: 'Salle', content: [{ field: { bind: 'nom' } }, 'texte'], slots: { actions: [{ button: 'Fermer' }] } } });
    expect(c.nom).toBe('card');
    expect(c.attributs).toEqual({ title: 'Salle' });
    expect(c.contenu.map((n) => n.type)).toEqual(['composant', 'texte']);
    expect((c.contenu[0] as Composant).attributs).toEqual({ bind: 'nom' });
    expect((c.slots.actions![0] as Composant).contenu).toEqual([{ type: 'texte', html: 'Fermer' }]);
  });

  it('accepte les écritures courtes : chaîne, liste, corps vide', () => {
    expect(composant({ button: 'Enregistrer' }).contenu).toEqual([{ type: 'texte', html: 'Enregistrer' }]);
    expect(composant({ row: [{ button: 'A' }, { button: 'B' }] }).contenu).toHaveLength(2);
    expect(composant({ divider: null })).toMatchObject({ nom: 'divider', attributs: {}, contenu: [] });
    expect(composant({ empty: true }).contenu).toEqual([]);
  });

  it('retire le préfixe wf- et garde les noms composés', () => {
    expect(composant({ 'wf-heading': { title: 'Titre' } }).nom).toBe('heading');
    expect(composant({ 'app-timeslots': {} }).nom).toBe('app-timeslots');
  });

  it("garde les lignes de cellules d'un tableau", () => {
    const c = composant({ table: { cols: 'Nom|Capacité', content: [['Baobab', 12], ['Fromager', null]] } });
    expect(c.contenu).toEqual([{ type: 'cellules', cellules: ['Baobab', '12'] }, { type: 'cellules', cellules: ['Fromager', ''] }]);
  });

  it("ignore ce qui n'est pas un nœud", () => {
    expect(normaliserContenu([{ a: 1, b: 2 }, {}, { field: { bind: 'x' } }])).toHaveLength(1);
  });
});

describe('lecture des attributs', () => {
  const c = composant({ x: { titre: 'Bonjour', n: 3, texteNombre: '12', vide: '', oui: true, non: false, faux: 'false', options: ['a', ' b ', ''], barres: 'un | deux|', objet: { a: 1 } } });

  it('texte', () => {
    expect(texte(c, 'titre')).toBe('Bonjour');
    expect(texte(c, 'n')).toBe('3');
    expect(texte(c, 'options')).toBe('a| b |');
    expect(texte(c, 'oui')).toBeUndefined();
    expect(texte(c, 'absent')).toBeUndefined();
    expect(texte(c, 'objet')).toBeUndefined();
  });

  it('booléen : présent et non faux', () => {
    expect(booleen(c, 'oui')).toBe(true);
    expect(booleen(c, 'vide')).toBe(true);
    expect(booleen(c, 'non')).toBe(false);
    expect(booleen(c, 'faux')).toBe(false);
    expect(booleen(c, 'absent')).toBe(false);
  });

  it('nombre', () => {
    expect(nombre(c, 'n')).toBe(3);
    expect(nombre(c, 'texteNombre')).toBe(12);
    expect(nombre(c, 'titre')).toBeUndefined();
    expect(nombre(c, 'vide', 7)).toBe(7);
    expect(nombre(c, 'absent', 2)).toBe(2);
  });

  it('liste : tableau JSON ou valeurs séparées par |', () => {
    expect(liste(c, 'options')).toEqual(['a', 'b']);
    expect(liste(c, 'barres')).toEqual(['un', 'deux']);
    expect(liste(c, 'n')).toEqual(['3']);
    expect(liste(c, 'absent')).toEqual([]);
  });
});

describe('entrées de liste wf', () => {
  it('lit le libellé, le lien, l’icône et les marques', () => {
    expect(entree('Accueil')).toMatchObject({ libelle: 'Accueil', lien: null, actif: false, icone: null });
    expect(entree('*[home] Accueil@/accueil')).toMatchObject({ libelle: 'Accueil', lien: '/accueil', actif: true, icone: 'home' });
    expect(entree('! Supprimer')).toMatchObject({ libelle: 'Supprimer', danger: true });
    expect(entree('-')).toMatchObject({ separateur: true });
    expect(entree('# Administration')).toMatchObject({ groupe: true, libelle: 'Administration' });
  });

  it("ne prend pas pour un lien une adresse de courriel en tête", () => {
    expect(entree('@mention')).toMatchObject({ libelle: '@mention', lien: null });
  });
});

describe('lignes tabulaires', () => {
  it('découpe sur les barres hors des balises', () => {
    expect(decouperCellules('Baobab | 12 | <span title="a|b">ok</span>')).toEqual(['Baobab', '12', '<span title="a|b">ok</span>']);
    expect(decouperCellules('seule')).toEqual(['seule']);
  });

  it('rend une liste de cellules par ligne, texte ou JSON', () => {
    expect(lignes(normaliserContenu(['Soumission | Par le demandeur\n\n* Décision | Directeur', ['a', 'b']]))).toEqual([
      ['Soumission', 'Par le demandeur'], ['* Décision', 'Directeur'], ['a', 'b'],
    ]);
  });
});

describe('parcours', () => {
  it("visite tous les composants, slots compris, dans l'ordre du document", () => {
    const contenu = normaliserContenu([{ tabs: { content: [{ tab: { content: [{ field: { bind: 'a' } }] } }] } }, { modal: { slots: { actions: [{ button: 'OK' }] }, content: [{ field: { bind: 'b' } }] } }]);
    const noms: string[] = [];
    parcourir(contenu, (c) => noms.push(c.nom));
    expect(noms).toEqual(['tabs', 'tab', 'field', 'modal', 'field', 'button']);
  });
});
