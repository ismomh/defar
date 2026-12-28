import { describe, expect, it } from 'vitest';
import type { Fiche } from '../api/types';
import { champsAAjouter, sortesDAjout } from '../metier/ecrans';
import { definirRegle, phraseGuidee, regleVide } from '../metier/regles';
import { manquesDe } from '../vues/regles/Fonctionnalite';

const composant = (rang: number, propriete: Record<string, unknown>) => ({ pointeur: `/content/${rang}`, attendu: { field: propriete } }) as any;
const ecran = (chemins: string[], montres: string[]): Fiche => ({ sorte: 'ecran', module: 'm', nom: 'e', chemins: chemins.map((chemin) => ({ chemin, label: chemin })), composants: montres.map((bind, i) => composant(i, { bind })) });

describe('ajouter à un écran', () => {
  it('le seul champ qui manque est choisi d\'office, ceux déjà montrés viennent après', () => {
    const { options, seul } = champsAAjouter(ecran(['objet', 'motif', 'salle', 'salle.nom'], ['objet', 'salle']));
    expect(seul).toBe('motif');
    expect(options.map((x) => x.valeur)).toEqual(['motif', 'salle.nom', 'objet', 'salle']);
    expect(options.at(-1)!.detail).toBe('Déjà à l\'écran');
  });
  it('rien n\'est choisi quand il en manque plusieurs', () => expect(champsAAjouter(ecran(['a', 'b'], [])).seul).toBeNull());
  it('un premier onglet, pas de tableau sans lignes', () => expect(sortesDAjout(ecran(['a'], [])).map((x) => x.valeur)).toEqual(['champ', 'section', 'onglet', 'message', 'chiffre', 'graphique', 'repartition', 'liste']));
});

describe('règles par phrase', () => {
  it('une phrase écrite se relit', () => {
    const { nom, definition } = definirRegle({ ...regleVide('condition', 'Demande'), label: 'Montant élevé', membre: 'montant', comparaison: '!=', valeur: 100 } as any, '@simple' as any, [], ['montantEleve']);
    expect(nom).not.toBe('montantEleve');
    expect(definition).toBeTruthy();
    if ((definition as any).expr) expect(phraseGuidee((definition as any).expr)).toMatchObject({ membre: 'montant', valeur: 100 });
  });
});

describe('ce qui manque à une fonctionnalité', () => {
  it('sans écran, ni menu ni scénario ne sont réclamés', () => expect(manquesDe({ sorte: 'fonctionnalite' }).map((x) => x.cle)).toEqual(['ecran', 'role']));
  it('complète, rien ne manque', () => expect(manquesDe({ sorte: 'fonctionnalite', ecrans: [{ nom: 'e' }], menu: [{ groupes: ['G'] }], scenarios: [{ nom: 's' }], utilisePar: [{ sorte: 'role' }] })).toEqual([]));
});
