import { describe, expect, it } from 'vitest';
import { META_DE_GALERIE as meta } from '../galerie/donnees';
import { avanceDepuisLAdresse, avanceVersLAdresse, CONDITIONS_AU_PLUS, expressionAvancee, relireAvance, sansIncomplets, type FiltreAvance } from './filtreAvance';
import { cheminsDeFiltres } from './filtres';

const ENTITE = 'atelier:Commande';
const chemins = cheminsDeFiltres(meta, ENTITE, Object.keys(meta.entities[ENTITE]!.members));
const contexte = { fuseau: 'Africa/Dakar', aujourdhui: '2026-12-22' };
const texte = chemins.find((c) => meta.entities[ENTITE]!.members[c]?.type === 'text')!;
const A: FiltreAvance = { lien: 'ou', termes: [{ chemin: 'statut', operateur: 'parmi', valeur: ['SOUMISE', 'BROUILLON'] }, { lien: 'et', termes: [{ chemin: 'budget', operateur: 'entre', valeur: [1, null] }] }] };

describe('filtre avancé', () => {
  it("s'écrit dans l'adresse et s'y relit", () => {
    const ecrit = avanceVersLAdresse(meta, ENTITE, A)!;
    expect(avanceDepuisLAdresse(meta, ENTITE, chemins, ecrit)).toEqual(A);
    expect(expressionAvancee(meta, ENTITE, A, contexte)).toEqual({ or: [{ in: [{ var: 'statut' }, ['SOUMISE', 'BROUILLON']] }, { '>=': [{ var: 'budget' }, 1] }] });
  });
  it("ne met jamais une saisie libre dans l'adresse, et ne l'y lit pas", () => {
    expect(avanceVersLAdresse(meta, ENTITE, { ...A, termes: [...A.termes, { chemin: texte, operateur: 'contient', valeur: 'secret' }] })).toBeNull();
    expect(avanceDepuisLAdresse(meta, ENTITE, chemins, JSON.stringify(['et', `${texte}=contient:secret`]))).toBeNull();
  });
  it('retire ce que le modèle ne connaît pas et ce qui reste à remplir', () => {
    expect(relireAvance(meta, ENTITE, chemins, { lien: 'et', termes: [{ chemin: 'disparu', operateur: 'est', valeur: 1 }, { chemin: 'statut', operateur: 'est', valeur: 'INCONNU' }, { chemin: 'statut', operateur: 'est', valeur: 'SOUMISE' }] }))
      .toEqual({ lien: 'et', termes: [{ chemin: 'statut', operateur: 'est', valeur: 'SOUMISE' }] });
    expect(sansIncomplets({ lien: 'et', termes: [{ chemin: 'statut', operateur: 'est' }, { lien: 'ou', termes: [] }] })).toBeNull();
    for (const brut of ['{', '3', '["xor","statut=est:SOUMISE"]', '[]', '["et",3,null,["ou",["et"]]]', JSON.stringify(['et', ...Array(CONDITIONS_AU_PLUS + 1).fill('statut=est:SOUMISE')])]) expect(avanceDepuisLAdresse(meta, ENTITE, chemins, brut)).toBeNull();
  });
});
