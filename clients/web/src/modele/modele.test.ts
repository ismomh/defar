import { describe, expect, it } from 'vitest';
import type { Ecran, Workflow } from '../api/types';
import { normaliserContenu } from '../rendu/noeuds';
import { META, REGION, espaces } from '../tests/modele';
import {
  colonnesLiees, designation, libelleDEnumeration, libelleDeChemin, libelleParDefaut, membresLies, reglesDAffichage, resoudreChemin,
  tableauAExporter, tableauPrincipal, tableauxDe, tonDEtat, valeurAuChemin,
} from './modele';
import { corpsDEcriture, estVide, texteDeValeur, valeursEgales, versEcriture } from './valeurs';

const COMMANDE = 'atelier:Commande';
const membres = META.entities[COMMANDE]!.members;

describe('chemins', () => {
  it('suit un chemin à travers une relation', () => {
    const r = resoudreChemin(META, COMMANDE, 'client.ville');
    expect(r.aTravers).toBe(true);
    expect(r.entite).toBe('atelier:Client');
    expect(r.membre?.label).toBe('Ville');
    expect(r.etapes.map((e) => e.nom)).toEqual(['client', 'ville']);
  });

  it('laisse sans modèle la suite d’une étape inconnue', () => {
    const r = resoudreChemin(META, COMMANDE, 'inconnue.nom');
    expect(r.membre).toBeNull();
    expect(r.entite).toBeNull();
    expect(resoudreChemin(META, null, 'objet').membre).toBeNull();
  });

  it('nomme un chemin', () => {
    expect(libelleDeChemin(META, resoudreChemin(META, COMMANDE, 'objet'))).toBe('Objet');
    expect(libelleDeChemin(META, resoudreChemin(META, COMMANDE, 'client.nom'))).toBe('Client');
    expect(libelleDeChemin(META, resoudreChemin(META, COMMANDE, 'client.ville'))).toBe('Client – Ville');
    expect(libelleParDefaut('prixUnitaire')).toBe('Prix unitaire');
  });

  it("lit la valeur d'un chemin, y compris servie par fields dans l'objet de la relation", () => {
    const enregistrement = { objet: 'Papier', client: { id: 'c1', _display: 'Teranga', ville: 'Dakar', 'pays.code': 'SN' }, vide: null };
    expect(valeurAuChemin(enregistrement, 'objet')).toBe('Papier');
    expect(valeurAuChemin(enregistrement, 'client.ville')).toBe('Dakar');
    expect(valeurAuChemin(enregistrement, 'client.pays.code')).toBe('SN');
    expect(valeurAuChemin(enregistrement, 'client.absent')).toBeUndefined();
    expect(valeurAuChemin(enregistrement, 'vide.nom')).toBeNull();
    expect(valeurAuChemin(null, 'objet')).toBeUndefined();
  });
});

describe("tableaux d'un écran", () => {
  const ecran = {
    module: 'atelier', feature: 'atelier:commander', id: 'pilotage', title: 'Pilotage', template: 'dashboard', entity: COMMANDE,
    content: [
      { kpi: { label: 'En cours', entity: 'atelier:Commande', filter: 'atelier:enCours' } },
      { card: { content: [{ list: { entity: 'atelier:Client', bind: ['nom'] } }] } },
      { table: { relation: 'livraisons', bind: ['nom'] } },
      { table: { bind: ['objet', 'client.nom'], filter: 'atelier:enCours', when: 'atelier:estChef' } },
      { table: { bind: ['objet'], filter: 'atelier:enRetard' } },
      { table: { columns: 'A|B', content: [['1', '2']] } },
      { alert: { when: 'atelier:estChef', content: 'x' } },
      { field: { bind: 'client.ville' } },
      { field: { bind: 'objet' } },
    ],
  } as unknown as Ecran;

  it('reconnaît un tableau lié à sa liste de colonnes', () => {
    const [premier] = normaliserContenu({ table: { bind: ['a', '', 'b'] } });
    const [statique] = normaliserContenu({ table: { columns: 'A|B' } });
    const [champ] = normaliserContenu({ field: { bind: 'a' } });
    expect(colonnesLiees(premier as never)).toEqual(['a', 'b']);
    expect(colonnesLiees(statique as never)).toBeNull();
    expect(colonnesLiees(champ as never)).toBeNull();
  });

  it("recense les tableaux et listes liés, avec l'entité qu'ils affichent", () => {
    expect(tableauxDe(ecran).map((t) => [t.composant.nom, t.entite, t.colonnes])).toEqual([
      ['list', 'atelier:Client', ['nom']],
      ['table', COMMANDE, ['nom']],
      ['table', COMMANDE, ['objet', 'client.nom']],
      ['table', COMMANDE, ['objet']],
    ]);
  });

  it('désigne le tableau principal comme le serveur : le premier qui affiche l’entité, hors relation', () => {
    expect(tableauPrincipal(ecran, COMMANDE)?.attributs.filter).toBe('atelier:enCours');
    expect(tableauPrincipal(ecran, 'atelier:Client')?.nom).toBe('list');
    expect(tableauPrincipal(ecran, 'atelier:Ligne')).toBeNull();
  });

  it("choisit le tableau d'un export comme le serveur : première liste, sinon première synthèse, ou celui de target", () => {
    const synthese = { table: { id: 'par-client', entity: 'atelier:Commande', group: 'client', measure: ['count'] } };
    const contenu = normaliserContenu([synthese, { card: { content: [{ table: { bind: ['nom'], relation: 'livraisons' } }] } }, { table: { id: 'liste', bind: ['objet'] } }]);
    expect(tableauAExporter(contenu)?.attributs.id).toBe('liste');
    expect(tableauAExporter(contenu, 'par-client')?.attributs.id).toBe('par-client');
    expect(tableauAExporter(contenu, 'inconnu')).toBeNull();
    expect(tableauAExporter(normaliserContenu([synthese]))?.attributs.id).toBe('par-client');
    expect(tableauAExporter(normaliserContenu([{ table: { bind: ['nom'], relation: 'livraisons' } }]))).toBeNull();
  });

  it('relève les règles when et les membres liés', () => {
    const contenu = normaliserContenu(ecran.content);
    expect(reglesDAffichage(contenu)).toEqual(['atelier:estChef']);
    expect([...membresLies(contenu)]).toEqual(['livraisons', 'client', 'objet']);
    // Les lignes d'une composition montrées par un tableau lié comptent : leurs erreurs restent sur place.
    expect([...membresLies(normaliserContenu([{ tab: { label: 'Lignes', content: [{ table: { bind: ['designation'], relation: 'lignes' } }] } }]))]).toEqual(['lignes']);
  });
});

describe('workflow', () => {
  const workflow: Workflow = {
    id: 'atelier:commande', entity: COMMANDE, stateField: 'statut', initial: 'BROUILLON', final: ['CLOSE', 'REFUSEE', 'ANNULEE'], editableStates: ['BROUILLON'],
    transitions: [
      { id: 'soumettre', label: 'Soumettre', from: ['BROUILLON'], to: 'SOUMISE' },
      { id: 'valider', label: 'Valider', from: ['SOUMISE'], to: 'VALIDEE', approval: 'circuit' },
      { id: 'refuser', label: 'Refuser', from: ['SOUMISE'], to: 'REFUSEE', reject: true },
      { id: 'livrer', label: 'Livrer', from: ['VALIDEE'], to: 'LIVREE' },
      { id: 'clore', label: 'Clore', from: ['LIVREE'], to: 'CLOSE' },
      { id: 'annuler', label: 'Annuler', from: ['BROUILLON', 'SOUMISE'], to: 'ANNULEE' },
    ],
  };

  it("déduit le ton d'un état de son rôle dans le workflow", () => {
    expect(tonDEtat(workflow, 'BROUILLON')).toBe('neutre');
    expect(tonDEtat(workflow, 'SOUMISE')).toBe('attente');
    expect(tonDEtat(workflow, 'VALIDEE')).toBe('succes');
    expect(tonDEtat(workflow, 'REFUSEE')).toBe('refus');
    expect(tonDEtat(workflow, 'LIVREE')).toBe('cours');
    expect(tonDEtat(workflow, 'ANNULEE')).toBe('clos');
  });
});

describe('valeurs affichées', () => {
  const ecrit = (nom: string | null, valeur: unknown) => espaces(texteDeValeur(META, nom ? membres[nom]! : null, valeur, REGION));

  it("formate d'après le type de l'attribut", () => {
    expect(ecrit('objet', 'Papier')).toBe('Papier');
    expect(ecrit('quantite', 1200)).toBe('1 200');
    // L'échelle d'un décimal est un maximum : pas de zéros imposés (comme dans la saisie).
    expect(ecrit('taux', 2.5)).toBe('2,5');
    expect(ecrit('total', 229500)).toBe('229 500 F CFA');
    expect(ecrit('budget', 1500)).toBe('1 500,00 €');
    expect(ecrit('urgent', true)).toBe('Oui');
    expect(ecrit('urgent', false)).toBe('Non');
    expect(ecrit('livraison', '2027-01-20')).toBe('20/01/2027');
    expect(ecrit('depot', '2027-01-04T08:00:00Z')).toBe('04/01/2027 08:00');
    expect(ecrit('heure', '09:30:00')).toBe('09:30');
    expect(ecrit('priorite', 'HAUTE')).toBe('Haute');
    expect(ecrit('priorite', 'INCONNUE')).toBe('INCONNUE');
    expect(ecrit('client', { id: 'c1', _display: 'Teranga Conseil' })).toBe('Teranga Conseil');
    expect(ecrit('etiquettes', [{ id: 'a', _display: 'Un' }, { id: 'b', _display: 'Deux' }])).toBe('Un, Deux');
    expect(ecrit('piece', { id: 'f1', name: 'devis.pdf', size: 3, contentType: 'application/pdf' })).toBe('devis.pdf');
    expect(ecrit('objet', null)).toBe('');
  });

  it('sans modèle, reconnaît une date ou un instant à sa forme', () => {
    expect(ecrit(null, '2027-01-04T08:00:00Z')).toBe('04/01/2027 08:00');
    expect(ecrit(null, '2027-01-04')).toBe('04/01/2027');
    expect(ecrit(null, 'texte libre')).toBe('texte libre');
    expect(ecrit(null, 3500)).toBe('3 500');
  });

  it('nomme une énumération et un enregistrement', () => {
    expect(libelleDEnumeration(META, 'atelier:Statut', 'VALIDEE')).toBe('Validée');
    expect(libelleDEnumeration(META, undefined, 'X')).toBe('X');
    expect(libelleDEnumeration(META, 'atelier:Statut', 3)).toBe('');
    expect(designation(META.entities[COMMANDE], { id: '1', _display: 'Servi' })).toBe('Servi');
    expect(designation(META.entities[COMMANDE], { id: '1', objet: 'Papier' })).toBe('Papier');
    expect(designation(undefined, { id: '1' })).toBe('');
    expect(estVide([])).toBe(true);
    expect(estVide(0)).toBe(false);
    expect(estVide(false)).toBe(false);
  });
});

describe("valeurs envoyées à l'API", () => {
  it('compare la saisie à ce qui est servi : un lien compte par son identifiant', () => {
    expect(valeursEgales({ id: 'c1', _display: 'Teranga' }, { id: 'c1', _display: 'Autre libellé' })).toBe(true);
    expect(valeursEgales({ id: 'c1' }, { id: 'c2' })).toBe(false);
    expect(valeursEgales('', null)).toBe(true);
    expect(valeursEgales(undefined, null)).toBe(true);
    expect(valeursEgales(0, null)).toBe(false);
    expect(valeursEgales([{ id: 'l1', quantite: 2 }], [{ id: 'l1', quantite: 3 }])).toBe(false);
    expect(valeursEgales([{ id: 'l1', quantite: 2, _display: 'x' }], [{ quantite: 2, id: 'l1' }])).toBe(true);
  });

  it('écrit un lien par son identifiant et vide un texte blanc', () => {
    expect(versEcriture(META, membres.client, { id: 'c1', _display: 'Teranga' })).toEqual({ id: 'c1' });
    expect(versEcriture(META, membres.client, null)).toBeNull();
    expect(versEcriture(META, membres.etiquettes, [{ id: 'a', _display: 'Un' }])).toEqual([{ id: 'a' }]);
    expect(versEcriture(META, membres.etiquettes, null)).toEqual([]);
    expect(versEcriture(META, membres.objet, '   ')).toBeNull();
    expect(versEcriture(META, membres.objet, ' Papier ')).toBe(' Papier ');
    expect(versEcriture(META, membres.quantite, 0)).toBe(0);
    expect(versEcriture(META, membres.urgent, false)).toBe(false);
    expect(versEcriture(META, null, '')).toBeNull();
  });

  it("écrit les lignes d'une composition sans les attributs calculés ni les clés du client", () => {
    const lignes = [
      { id: 'l1', _display: 'Ramette', designation: 'Ramette', quantite: 50, montant: 157500, _Commande_lignes: { id: 'x' } },
      { _cle: 'nouvelle-1', designation: 'Stylo', quantite: 10 },
    ];
    expect(versEcriture(META, membres.lignes, lignes)).toEqual([{ id: 'l1', designation: 'Ramette', quantite: 50 }, { designation: 'Stylo', quantite: 10 }]);
  });

  it('limite le corps aux membres demandés', () => {
    expect(corpsDEcriture(META, membres, { objet: 'Papier', note: '', quantite: 3 }, ['objet', 'note'])).toEqual({ objet: 'Papier', note: null });
  });
});
