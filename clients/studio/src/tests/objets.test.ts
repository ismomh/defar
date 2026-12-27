import { expect, it } from 'vitest';
import { auPluriel, nomDeChamp, nomDObjet, valeursDuTexte } from '../metier/noms';
import { contrainteDe, CONTRAINTE_VIDE, definitionDuSens, fautesDeContrainte, phraseContrainte, sensDe, texteDuSens } from '../metier/objets';
import { dessinDesObjets, principaux, SUITE } from '../vues/objets/SchemaObjets';

/** Les guillemets portent des espaces insécables ; les attendus s'écrivent avec des espaces ordinaires. */
const lisible = (t: unknown) => String(t).replaceAll('\u00a0', ' ');

it('un nom technique se déduit du libellé, sans reprendre un nom pris', () => {
  expect(nomDObjet('Équipement prêté')).toBe('EquipementPrete');
  expect(nomDObjet('2e visa')).toBe('Objet2eVisa');
  expect(nomDeChamp('Numéro d\'inventaire', ['numeroDInventaire'])).toBe('numeroDInventaire2');
  expect(valeursDuTexte('À rénover\n\n À rénover \n3 jours')).toEqual([{ code: 'A_RENOVER', label: 'À rénover' }, { code: 'A_RENOVER_2', label: 'À rénover' }, { code: 'V_3_JOURS', label: '3 jours' }]);
});
it('le pluriel proposé s\'arrête à la première préposition', () => {
  expect([auPluriel('Demande d\'achat'), auPluriel('Lieu de visite'), auPluriel('Bureau'), auPluriel('Avis'), auPluriel('Journal')]).toEqual(['Demandes d\'achat', 'Lieux de visite', 'Bureaux', 'Avis', 'Journaux']);
});
it('chaque sens d\'une relation se dit en phrase, et se relit', () => {
  for (const s of ['un', 'plusieurs', 'contient', 'seul', 'multiple'] as const) expect(sensDe(definitionDuSens(s))).toBe(s);
  expect(lisible(texteDuSens('contient', { label: 'Demande' }, { label: 'Ligne', pluriel: 'Lignes' }))).toBe('« Demande » contient des « Lignes », créés et supprimés en même temps');
});
it('une contrainte saisie en phrase se relit dans les mêmes mots', () => {
  const f = { sorte: 'entite', attributs: [{ nom: 'debut', label: 'Début' }, { nom: 'fin', label: 'Fin' }], relations: [], definition: { attributes: { debut: { type: 'date' }, fin: { type: 'date' } } } };
  const v = { ...CONTRAINTE_VIDE, champ: 'fin', regle: 'after', avec: 'debut' };
  expect(Object.values(fautesDeContrainte(v)).filter(Boolean)).toEqual([]);
  expect(lisible(phraseContrainte(contrainteDe(v, f), f))).toBe('« Fin » vient après « Début »');
  expect(Object.values(fautesDeContrainte(CONTRAINTE_VIDE)).filter(Boolean).length).toBeGreaterThan(0);
});
it('un bloc montre ses attributs principaux, et tous quand il est choisi ; sans voisins, aucun lien vers eux', () => {
  const a = (nom: string, plus = {}) => ({ nom, label: nom, type: 'texte', ...plus });
  const attributs = [a('x1'), a('x2'), a('x3'), a('x4'), a('cle', { affichage: true }), a('oblige', { obligatoire: true })];
  expect(principaux(attributs).map((x) => x.nom)).toEqual(['x1', 'x2', 'cle', 'oblige']);
  const o = (nom: string, plus = {}) => ({ id: `m:${nom}`, module: 'm', nom, label: nom, pluriel: nom, attributs: [], ...plus });
  const d = { empreinte: '', modules: [], noeuds: [o('A', { attributs }), o('B', { voisin: true, moduleLabel: 'Autre' })], liens: [{ id: 'l', source: 'm:A', cible: 'm:B', module: 'm', entite: 'A', nom: 'b', label: 'B', sorte: 'manyToOne' }] };
  const { noeuds, liens } = dessinDesObjets(d, true);
  expect(noeuds[0].lignes!.at(-1)).toEqual({ id: SUITE, texte: 'et 2 autres' });
  expect(noeuds[0].toutes).toHaveLength(6);
  expect(lisible(liens[0].phrase)).toBe('« A » concerne un seul élément de « B », qui peut servir à plusieurs « A » : B');
  expect(dessinDesObjets(d, false)).toMatchObject({ noeuds: [{ id: 'm:A' }], liens: [] });
});
