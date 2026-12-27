import { describe, expect, it } from 'vitest';
import { attributsVises, reglagesDAttributs, reglerAttributs, reglerRoles, rolesVises } from '../metier/plusieurs';

const objet: any = {
  sorte: 'entite', module: 'achats', nom: 'Demande', label: 'Demande',
  attributs: [{ nom: 'motif', label: 'Motif' }, { nom: 'montant', label: 'Montant' }, { nom: 'total', label: 'Total' }, { nom: 'numero', label: 'Numéro' }],
  relations: [{ nom: 'agent', label: 'Agent' }, { nom: 'lignes', label: 'Lignes' }],
  definition: { attributes: { motif: { type: 'text' }, montant: { type: 'decimal', required: true, historyValues: false }, total: { type: 'decimal', computed: {} }, numero: { type: 'text', sequence: {} } }, relations: { agent: { kind: 'manyToOne' }, lignes: { kind: 'oneToMany', composition: true } } },
};
const droits: any = {
  sorte: 'droits', module: 'achats',
  fonctionnalites: { colonnes: [{ nom: 'demander', label: 'Demander' }], lignes: [{ role: 'demandeur', label: 'Demandeur', cases: [{ apres: true }] }, { role: 'chef', label: 'Chef', cases: [{ apres: false }] }, { role: 'gestion', label: 'Gestion', cases: [{}] }] },
  entites: [{ entite: 'Demande', label: 'Demande', lignes: [{ role: 'demandeur', apres: { acces: 'Écriture' } }, { role: 'chef', apres: { acces: 'Lecture' } }, { role: 'gestion' }] }],
};

describe('un réglage pour plusieurs attributs', () => {
  it('ne propose que ceux qu\'il change, et dit pourquoi les autres restent', () => {
    expect(attributsVises(objet, 'obligatoire').map((c) => [c.cle, c.empeche])).toEqual([['motif', undefined], ['montant', 'déjà obligatoire'], ['total', 'calculé'], ['numero', 'numéroté'], ['agent', undefined]]);
  });
  it('une opération par attribut ou relation, jamais pour ceux de côté', () => {
    const p = reglerAttributs(objet, 'obligatoire', ['motif', 'montant', 'agent']);
    expect(p.demande).toBe('Rendre obligatoire « Motif » et « Agent » de « Demande »');
    expect(p.operations).toEqual([
      { op: 'modifierAttribut', attribut: 'motif', module: 'achats', entite: 'Demande', changements: { required: true } },
      { op: 'modifierRelation', relation: 'agent', module: 'achats', entite: 'Demande', changements: { required: true } },
    ]);
  });
  it('le journal ne se règle que sur un objet suivi ; retirer un réglage l\'efface', () => {
    expect(reglagesDAttributs(objet)).toHaveLength(4);
    expect(reglagesDAttributs({ ...objet, suivi: { suivie: true } })).toHaveLength(6);
    expect(attributsVises(objet, 'garder').filter((c) => !c.empeche).map((c) => c.cle)).toEqual(['montant']);
    expect(reglerAttributs(objet, 'facultatif', ['montant']).operations[0]!.changements).toEqual({ required: null });
  });
});

describe('un droit pour plusieurs rôles', () => {
  it('chacun avec ce qu\'il a aujourd\'hui', () => {
    expect(rolesVises(droits, { quoi: 'acces', objet: 'Demande', acces: 'read' }).map((c) => [c.cle, c.detail, Boolean(c.empeche)])).toEqual([['demandeur', 'consulte et modifie', false], ['chef', 'consulte', true], ['gestion', 'aucun droit déclaré', false]]);
    expect(rolesVises(droits, { quoi: 'acces', objet: 'Demande', acces: 'none' }).filter((c) => !c.empeche).map((c) => c.cle)).toEqual(['demandeur', 'chef']);
  });
  it('chaque rôle touché est au périmètre', () => {
    const p = reglerRoles(droits, { quoi: 'fonctionnalite', fonctionnalite: 'demander', ouvre: true }, ['chef', 'gestion', 'demandeur']);
    expect(p.demande).toBe('Ouvrir « Demander » à « Chef » et « Gestion »');
    expect(p.perimetre).toEqual([{ module: 'achats', role: 'chef' }, { module: 'achats', role: 'gestion' }]);
    expect(p.operations.map((o) => [o.op, o.role])).toEqual([['accorderFonctionnalite', 'chef'], ['accorderFonctionnalite', 'gestion']]);
  });
});
