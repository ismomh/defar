import { describe, expect, it } from 'vitest';
import { META } from '../tests/modele';
import { conjonction, enCsv, expressionDeFiltre, initiales } from '../rendu/Tableau';
import { membresACreer, repartirErreurs } from './formulaire';

const definition = META.entities['atelier:Commande']!;
const membres = definition.members;

describe("erreurs de validation d'une écriture", () => {
  const erreurs = [
    { path: 'objet', code: 'required', message: '« Objet » est obligatoire' },
    { path: 'objet', code: 'maxLength', message: 'Trop long' },
    { path: 'lignes.1.quantite', code: 'greaterThan', message: 'La quantité doit être positive' },
    { path: 'client', code: 'required', message: '« Client » est obligatoire' },
    { path: 'livraison', code: 'notInPast', message: 'ne peut pas être dans le passé' },
    { path: '', code: 'rule', message: 'La commande dépasse le budget' },
  ];

  it('accroche chaque erreur à son champ affiché, par chemin', () => {
    const r = repartirErreurs(erreurs, definition, new Set(['objet', 'lignes']));
    expect(r.erreurs).toEqual({ objet: ['« Objet » est obligatoire', 'Trop long'], 'lignes.1.quantite': ['La quantité doit être positive'] });
  });

  it("remonte en alerte les erreurs sans champ à l'écran, en nommant le champ si le message ne le fait pas", () => {
    const r = repartirErreurs(erreurs, definition, new Set(['objet', 'lignes']));
    expect(r.alertes).toEqual(['« Client » est obligatoire', 'Livraison : ne peut pas être dans le passé', 'La commande dépasse le budget']);
  });

  it("remonte en alerte l'erreur d'un champ de l'écran que l'utilisateur ne peut pas lire : il n'y est pas dessiné", () => {
    const r = repartirErreurs([{ path: 'salaire', code: 'required', message: 'est obligatoire' }], definition, new Set(['objet', 'salaire']));
    expect(r).toEqual({ erreurs: {}, alertes: ['Salaire : est obligatoire'] });
  });

  it("nomme lisiblement un champ absent du modèle", () => {
    expect(repartirErreurs([{ path: 'dateLimite', code: 'x', message: 'invalide' }], undefined, new Set()).alertes).toEqual(['Date limite : invalide']);
  });
});

describe('membres envoyés à la création', () => {
  it("envoie ce qui porte une valeur ou a été saisi, jamais le calculé, l'état ni le non inscriptible", () => {
    const valeurs = { objet: 'Papier', statut: 'BROUILLON', total: 12, secret: 'x', priorite: 'BASSE', note: '', livraisons: [{ id: 'a' }], lignes: [{ designation: 'A' }] };
    expect(membresACreer(definition, valeurs, { objet: 'Papier', note: '' })).toEqual(['objet', 'note', 'priorite', 'lignes']);
  });
});

describe("filtres d'un tableau", () => {
  it("écrit un critère en JSON Logic d'après le type de l'attribut", () => {
    expect(expressionDeFiltre('priorite', membres.priorite!, 'HAUTE', 'UTC')).toEqual({ '==': [{ var: 'priorite' }, 'HAUTE'] });
    expect(expressionDeFiltre('client', membres.client!, { id: 'c1', _display: 'Teranga' }, 'UTC')).toEqual({ '==': [{ var: 'client' }, 'c1'] });
    expect(expressionDeFiltre('objet', membres.objet!, 'pap', 'UTC')).toEqual({ in: ['pap', { var: 'objet' }] });
    expect(expressionDeFiltre('urgent', membres.urgent!, false, 'UTC')).toEqual({ '==': [{ var: 'urgent' }, false] });
    expect(expressionDeFiltre('priorite', membres.priorite!, '', 'UTC')).toBeNull();
    expect(expressionDeFiltre('priorite', membres.priorite!, null, 'UTC')).toBeNull();
  });

  it('borne une période, journées entières dans le fuseau de l’application pour un instant', () => {
    expect(expressionDeFiltre('livraison', membres.livraison!, ['2027-01-04', '2027-01-08'], 'Europe/Paris')).toEqual({ and: [{ '>=': [{ var: 'livraison' }, '2027-01-04'] }, { '<=': [{ var: 'livraison' }, '2027-01-08'] }] });
    expect(expressionDeFiltre('depot', membres.depot!, ['2027-01-04', '2027-01-04'], 'Europe/Paris')).toEqual({ and: [{ '>=': [{ var: 'depot' }, '2027-01-03T23:00:00Z'] }, { '<=': [{ var: 'depot' }, '2027-01-04T22:59:59Z'] }] });
    expect(expressionDeFiltre('livraison', membres.livraison!, ['2027-01-04', null], 'UTC')).toEqual({ '>=': [{ var: 'livraison' }, '2027-01-04'] });
    expect(expressionDeFiltre('livraison', membres.livraison!, [null, null], 'UTC')).toBeNull();
  });

  it('réunit les critères présents', () => {
    expect(conjonction([null, undefined])).toBeUndefined();
    expect(conjonction([null, { rule: 'm:r' }])).toEqual({ rule: 'm:r' });
    expect(conjonction([{ rule: 'm:r' }, { '==': [{ var: 'a' }, 1] }])).toEqual({ and: [{ rule: 'm:r' }, { '==': [{ var: 'a' }, 1] }] });
  });
});

describe('export et initiales', () => {
  it('écrit un CSV lisible par un tableur français', () => {
    expect(enCsv([['Objet', 'Total'], ['Papier ; "A4"', '12 500'], ['Deux\nlignes', '']])).toBe('﻿Objet;Total\r\n"Papier ; ""A4""";12 500\r\n"Deux\nlignes";\r\n');
  });

  it('neutralise les formules dans le CSV exporté, sans toucher aux nombres', () => {
    const csv = enCsv([['=HYPERLINK("http://x";"clic")', '+1+1', '-2+3', '@SOMME(A1)', '\tcmd', '\r=1', '-12 500,5', '+33 6 12', 'a=b']]);
    expect(csv).toBe('﻿"\'=HYPERLINK(""http://x"";""clic"")";\'+1+1;\'-2+3;\'@SOMME(A1);\'\tcmd;"\'\r=1";-12 500,5;+33 6 12;a=b\r\n');
  });

  it('tire les initiales d’un nom', () => {
    expect(initiales('Awa Diop')).toBe('AD');
    expect(initiales('Ibrahima')).toBe('IB');
    expect(initiales('  Marie Anne  Sarr ')).toBe('MS');
    expect(initiales('')).toBe('?');
  });
});
