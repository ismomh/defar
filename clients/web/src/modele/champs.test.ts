import { describe, expect, it } from 'vitest';
import { META } from '../tests/modele';
import { colonnesDeComposition, deduireChamp, membresDeFormulaire, saisieDe, type ContexteDeChamp } from './champs';

const COMMANDE = 'atelier:Commande';
const membre = (nom: string) => META.entities[COMMANDE]!.members[nom]!;
const modifiable: ContexteDeChamp = { creation: false, enregistrement: { _allowed: { update: true, delete: true, transitions: [] } }, valeurs: { etiquettes: [] } };
const champ = (chemin: string, contexte: Partial<ContexteDeChamp> = {}) => deduireChamp(META, COMMANDE, chemin, { ...modifiable, ...contexte });

describe('composant de saisie déduit du type', () => {
  it.each([
    ['objet', 'texte'], ['note', 'texteLong'], ['courriel', 'email'], ['quantite', 'entier'], ['taux', 'decimal'], ['budget', 'montant'],
    ['urgent', 'booleen'], ['livraison', 'date'], ['depot', 'dateHeure'], ['heure', 'heure'], ['priorite', 'enumeration'], ['piece', 'fichier'],
    ['client', 'lien'], ['etiquettes', 'liens'], ['lignes', 'composition'], ['livraisons', 'lies'],
  ])('%s → %s', (nom, saisie) => {
    expect(saisieDe(membre(nom))).toBe(saisie);
  });

  it('un membre absent du modèle est inconnu', () => {
    expect(saisieDe(null)).toBe('inconnu');
  });
});

describe("déduction d'un champ", () => {
  it('reprend libellé, aide et caractère obligatoire du modèle', () => {
    expect(champ('objet')).toMatchObject({ nom: 'objet', saisie: 'texte', libelle: 'Objet', aide: 'Ce qui est commandé', obligatoire: true, lectureSeule: false, raison: null, entite: COMMANDE });
    expect(champ('note')).toMatchObject({ obligatoire: false, aide: null });
  });

  it("laisse l'écran surcharger libellé, aide et obligation", () => {
    expect(champ('note', { libelle: 'Commentaire', aide: 'Facultatif', obligatoire: true })).toMatchObject({ libelle: 'Commentaire', aide: 'Facultatif', obligatoire: true });
    expect(champ('objet', { obligatoire: false })).toMatchObject({ obligatoire: false });
  });

  it('met en lecture seule un attribut calculé, un état, un attribut sans droit d’écriture', () => {
    expect(champ('total')).toMatchObject({ lectureSeule: true, raison: 'calcule', obligatoire: false });
    expect(champ('statut')).toMatchObject({ lectureSeule: true, raison: 'etat', etat: true });
    expect(champ('secret')).toMatchObject({ lectureSeule: true, raison: 'droit' });
  });

  it("suit ce que l'enregistrement permet maintenant", () => {
    expect(champ('objet', { enregistrement: { _allowed: { update: false, delete: false, transitions: [] } } })).toMatchObject({ lectureSeule: true, raison: 'enregistrement', obligatoire: false });
    expect(champ('objet', { enregistrement: null })).toMatchObject({ lectureSeule: true, raison: 'enregistrement' });
  });

  it('permet la saisie à la création si l’entité se crée', () => {
    expect(champ('objet', { creation: true, enregistrement: null })).toMatchObject({ lectureSeule: false });
    expect(deduireChamp(META, 'atelier:Client', 'nom', { creation: true })).toMatchObject({ lectureSeule: true, raison: 'droit' });
  });

  it("lit seulement à travers une relation, avec un libellé qui dit d'où vient la valeur", () => {
    expect(champ('client.ville')).toMatchObject({ lectureSeule: true, raison: 'chemin', nom: 'client', libelle: 'Client – Ville', entite: 'atelier:Client' });
    expect(champ('client.nom')).toMatchObject({ libelle: 'Client' });
  });

  it('traite les relations : cible servie, cible hors de vue, relation portée par l’autre entité', () => {
    expect(champ('client')).toMatchObject({ saisie: 'lien', cible: 'atelier:Client', lectureSeule: false });
    expect(champ('inconnue')).toMatchObject({ lectureSeule: true, raison: 'cible' });
    expect(champ('livraisons')).toMatchObject({ saisie: 'lies', lectureSeule: true, raison: 'liaison' });
    expect(champ('etiquettes')).toMatchObject({ saisie: 'liens', lectureSeule: false });
    expect(champ('etiquettes', { valeurs: { objet: 'x' } })).toMatchObject({ saisie: 'lies', lectureSeule: true, raison: 'liaison' });
    expect(champ('lignes')).toMatchObject({ saisie: 'composition', lectureSeule: false });
  });

  it("garde lisible un attribut absent du modèle servi", () => {
    expect(champ('dateDeCloture')).toMatchObject({ saisie: 'inconnu', lectureSeule: true, raison: 'inconnu', libelle: 'Date de cloture', membre: null });
  });

  it("respecte l'attribut disabled de l'écran", () => {
    expect(champ('objet', { desactive: true })).toMatchObject({ lectureSeule: true, raison: 'ecran' });
  });
});

describe('formulaires et compositions générés', () => {
  it('montre tout ce qui se lit, sauf les listes portées par une autre entité', () => {
    const membres = membresDeFormulaire(META, COMMANDE);
    expect(membres).toContain('objet');
    expect(membres).toContain('lignes');
    expect(membres).toContain('etiquettes');
    expect(membres).not.toContain('livraisons');
    expect(membresDeFormulaire(META, 'atelier:Absente')).toEqual([]);
  });

  it("donne les colonnes d'une composition sans le lien vers le parent", () => {
    expect(colonnesDeComposition(META, membre('lignes'))).toEqual(['designation', 'quantite', 'montant']);
    expect(colonnesDeComposition(META, membre('inconnue'))).toEqual([]);
  });
});
