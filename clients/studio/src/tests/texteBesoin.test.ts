import { describe, expect, it } from 'vitest';
import type { Exigence } from '../metier/besoin';
import { etatDePhrase, exigencesParPhrase, ligneDeMatrice, morceauxDuTexte, motDeCase } from '../metier/texteBesoin';

const phrases = (t: string) => morceauxDuTexte(t).filter((m) => m.phrase !== null).map((m) => m.texte);
const exigence = (e: Partial<Exigence>): Exigence => ({ id: 'E1', texte: '', note: null, elements: [], scenarios: [], verdict: 'couverte', ...e });

describe('le texte du besoin en face des exigences', () => {
  it('découpe sans rien perdre, titres et puces hors des phrases', () => {
    const t = 'Demandes :\n- un agent saisit une demande (type ; dates) ; son chef la valide\n\nLe solde ne devient pas négatif.  Il se lit.\n';
    expect(morceauxDuTexte(t).map((m) => m.texte).join('')).toBe(t);
    expect(phrases(t)).toEqual(['un agent saisit une demande (type ; dates) ;', 'son chef la valide', 'Le solde ne devient pas négatif.', 'Il se lit.']);
  });
  it('une exigence va à la phrase qui la dit, un mot partout présent ne suffit pas', () => {
    const l = [{ id: 'E1', texte: 'Un agent saisit une demande' }, { id: 'E2', texte: 'Le chef de service valide la demande' }, { id: 'E3', texte: 'Chaque nuit, une demande oubliée est classée' }];
    expect(exigencesParPhrase(['L\'agent saisit sa demande.', 'Le chef de service la valide.', 'La demande est archivée au bout d\'un an.'], l)).toEqual([['E1'], ['E2'], []]);
  });
  it('l\'état d\'une phrase est celui de sa moins bonne exigence', () => {
    expect([[], ['couverte'], ['couverte', 'non jouée'], ['non jouée', 'en échec']].map((l) => etatDePhrase(l.map((verdict) => ({ verdict }) as Exigence)))).toEqual(['oubliee', 'tenue', 'non-jouee', 'a-revoir']);
  });
});

describe('la matrice', () => {
  it('compte les scénarios de chaque fonctionnalité et ce qui est partagé', () => {
    const s = (id: string, fonctionnalite: string, ok: boolean | null) => ({ id, label: id, fonctionnalite, holdout: false, existe: true, ok });
    const { cases, communs } = ligneDeMatrice(exigence({ elements: [{ reference: 'm:entities.A', libelle: '', element: { sorte: 'entite', module: 'm', nom: 'A' } }, { reference: 'm:screens.x', libelle: '', element: { sorte: 'ecran', module: 'm', fonctionnalite: 'f', nom: 'x' } }], scenarios: [s('m:a', 'g', true), s('m:b', 'g', false), s('m:c', 'h', null)] }));
    expect(communs).toBe(1);
    expect(['m/f', 'm/g', 'm/h', 'm/z'].map((c) => motDeCase(cases.get(c)).mot)).toEqual(['Fait, sans preuve', '1 rouge sur 2', '1 scénario', '']);
  });
});
