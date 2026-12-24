import { describe, expect, it } from 'vitest';
import type { EntreeDeModification } from '../api/types';
import { META, REGION } from '../tests/modele';
import { enQualiteDe, personneEtQualite, phraseDeModification, texteDuJournal } from './Modifications';
import { decrireUneSortie } from './Sorties';

const COMMANDE = 'atelier:Commande';
const base: EntreeDeModification = { kind: 'updated', entity: COMMANDE, record: { id: 'c1', key: null, label: 'Commande 1' }, at: '2027-01-04T08:00:00Z', by: { login: 'A001', label: 'Zoé Exemple' }, source: 'user' };
const lue = (e: Partial<EntreeDeModification>) => { const { qui, suite } = phraseDeModification({ ...base, ...e }, COMMANDE); return qui + suite; };
const deux = [{ name: 'a', label: 'A', before: 1, after: 2 }, { name: 'b', label: 'B', concealed: true as const }];

describe('journal des modifications', () => {
  it('dit qui a fait quoi, sur la fiche ou sur une de ses lignes', () => {
    expect(lue({ values: deux })).toBe('Zoé Exemple a modifié 2 valeurs');
    expect(lue({ values: [deux[0]!] })).toBe('Zoé Exemple a modifié 1 valeur');
    expect(lue({ values: [] })).toBe('Zoé Exemple a modifié des valeurs que vous ne pouvez pas lire');
    expect(lue({ kind: 'created' })).toBe('Zoé Exemple a créé la fiche');
    expect(lue({ kind: 'deleted' })).toBe('Zoé Exemple a supprimé la fiche');
    const ligne = { entity: 'atelier:Ligne', record: { id: 'l1', key: null, label: 'Siège' } };
    expect(lue({ ...ligne, kind: 'created' })).toBe('Zoé Exemple a ajouté la ligne « Siège »');
    expect(lue({ ...ligne, kind: 'deleted' })).toBe('Zoé Exemple a retiré la ligne « Siège »');
    expect(lue({ ...ligne, values: deux })).toBe('Zoé Exemple a modifié 2 valeurs de la ligne « Siège »');
  });

  it("dit d'où vient l'écriture : une transition, une reprise, une réaction, un remplacement", () => {
    expect(lue({ values: deux, transition: 'expedier', transitionLabel: 'Expédier' })).toBe('Zoé Exemple, par « Expédier »');
    expect(lue({ values: deux, source: 'import', import: 'atelier:r', importLabel: 'Ancien registre' })).toBe('Reprise « Ancien registre », lancée par Zoé Exemple');
    expect(lue({ kind: 'created', source: 'import', importLabel: 'Ancien registre' })).toBe('Reprise « Ancien registre », lancée par Zoé Exemple : elle a créé la fiche');
    expect(lue({ values: deux, source: 'reaction' })).toBe('Zoé Exemple a modifié 2 valeurs, en réaction automatique à un événement');
    expect(lue({ values: deux, onBehalfOf: { login: 'A002', label: 'Yann Absent' } })).toBe('Zoé Exemple, en remplacement de Yann Absent, a modifié 2 valeurs');
  });

  it('nomme la qualité, telle que figée', () => {
    expect(enQualiteDe(undefined)).toBe('');
    expect(enQualiteDe([{ label: 'Gestionnaire' }, { label: 'Contrôleur' }])).toBe('en qualité de Gestionnaire et de Contrôleur');
    expect(personneEtQualite({ by: base.by, onBehalfOf: { login: null, label: 'Yann Absent' }, roles: [{ label: 'Gestionnaire' }] })).toBe('Zoé Exemple, en remplacement de Yann Absent, en qualité de Gestionnaire');
  });

  it('lit un lien par son libellé figé, un fichier par son nom, une valeur vide', () => {
    expect(texteDuJournal(META, COMMANDE, 'x', { id: '1', label: 'Site Nord' }, REGION)).toBe('Site Nord');
    expect(texteDuJournal(META, COMMANDE, 'x', { name: 'echelle.png', sha256: 'ab' }, REGION)).toBe('echelle.png');
    expect(texteDuJournal(META, COMMANDE, 'x', [{ id: '1', label: 'Un' }, { id: '2', label: 'Deux' }], REGION)).toBe('Un, Deux');
    expect(texteDuJournal(META, COMMANDE, 'x', null, REGION)).toBe('Non renseigné');
    expect(texteDuJournal(META, COMMANDE, 'x', false, REGION)).toBe('Non');
  });

  it('décrit une suppression et un export', () => {
    expect(decrireUneSortie(META, { ...base, kind: 'deleted', values: [{ name: 'x', label: 'Site', before: { id: '1', label: 'Nord' } }, { name: 'y', label: 'Motif', concealed: true }] }, REGION))
      .toEqual({ sorte: 'Suppression', quoi: 'Commande 1', detail: 'Site : Nord' });
    const sortie = { ...base, kind: 'exported' as const, record: undefined, screenLabel: 'Commandes', format: 'xlsx', lines: 214 };
    expect(decrireUneSortie(META, { ...sortie, filters: [{ name: 'statut', label: 'Statut' }], search: true }, REGION)).toEqual({ sorte: 'Export Excel', quoi: 'Commandes', detail: '214 lignes ; filtré par Statut, avec une recherche' });
    expect(decrireUneSortie(META, { ...sortie, format: 'csv', lines: 1, filters: [], search: false }, REGION)).toEqual({ sorte: 'Export CSV', quoi: 'Commandes', detail: '1 ligne, sans filtre' });
  });
});
