import { describe, expect, it } from 'vitest';
import { ajouterReaction, changerMoment, creerNumero, creerTraitement, dessinDeLaChaine, ecrireHoraire, lireHoraire, REACTION_VIDE, reactionsDe, suitesDe, supprimerTraitement, declencheursDe, type Chaine, textePourUnNumero } from '../metier/automatismes';

describe('automatismes', () => {
  it('un horaire se lit et se réécrit sans rien perdre', () => {
    for (const h of [{ daily: '02:00' }, { weekly: { day: 'monday', at: '08:00' } }, { monthly: { day: 'last', at: '06:30' } }, { every: 'PT15M' }]) expect(ecrireHoraire(lireHoraire(h))).toEqual(h);
  });
  it('un traitement supprimé emporte ses réactions, sauf si un autre déclenche le même événement', () => {
    const f: any = { sorte: 'automatisme', module: 'm', fonctionnalite: 'f', nom: 'rappel', traitement: { evenement: 'Rappel', evenementPartage: false, reactions: [{ module: 'm', fonctionnalite: 'f', id: 'prevenir' }], messages: ['rappel'] } };
    const { operations } = supprimerTraitement(f) as any;
    expect(operations[0].op).toBeDefined();
    expect(operations.map((o: any) => o.op)).toContain('supprimerAbonnement');
    const partage = supprimerTraitement({ ...f, traitement: { ...f.traitement, evenementPartage: true } }) as any;
    expect(JSON.stringify(partage)).not.toContain('supprimerAbonnement');
  });
  it('le numéro de l\'objet se reconnaît, jamais celui d\'un autre', () => {
    const objet = (label: string) => ({ label: 'Demande de mission', textes: [{ nom: 'n', label, oter: ['required'] }] });
    for (const l of ['Numéro', 'N° de demande', 'Référence', 'Numéro de la demande de mission']) expect(textePourUnNumero(objet(l))).toBe('n');
    for (const l of ['Numéro de commande', 'Référence du fournisseur', 'Nom']) expect(textePourUnNumero(objet(l))).toBeNull();
    const c: any = { module: 'm', objets: [{ nom: 'Demande', membres: ['n'], ...objet('Numéro') }] };
    const { operations } = creerNumero(c, { nom: '', objet: 'Demande', format: 'N-{n:4}', attribut: 'n' });
    expect(operations).toEqual([
      { op: 'modifierAttribut', module: 'm', entite: 'Demande', attribut: 'n', changements: { required: null } },
      { op: 'definirReferenceSequentielle', module: 'm', entite: 'Demande', attribut: 'n', format: 'N-{n:4}' },
    ]);
  });
  it('un nom déjà pris n\'est jamais réemployé', () => {
    const pris = { elements: ['prevenir'], reactions: ['prevenir'], evenements: ['Prevenir'], messages: ['prevenir'] };
    const ops = ajouterReaction({ module: 'm', fonctionnalite: 'f', evenement: 'E', titre: 'Prévenir', pris, sorte: 'message' }, { ...REACTION_VIDE, a: { role: 'chef' }, objetMessage: 'Bonjour' });
    expect(JSON.stringify(ops)).toContain('prevenir-2');
    const c: any = { module: 'm', fonctionnalites: [{ nom: 'f' }], pris, objets: [], roles: [{ nom: 'chef' }] };
    expect(creerTraitement(c, { ...REACTION_VIDE, nom: 'Prévenir', fonctionnalite: 'f', objet: null, condition: null, a: { role: 'chef' }, objetMessage: 'x' }, 'message').element.nom).toBe('prevenir-2');
  });
  it('la chaîne : ce qui déclenche un événement, ce qui y réagit, et rien qui ne pende', () => {
    const c: Chaine = {
      empreinte: 'x',
      noeuds: [{ id: 't', sorte: 'transition', module: 'm', nom: 'soumettre', label: 'Soumettre', fonctionnalite: 'f', cycle: 'c' }, { id: 'e', sorte: 'evenement', module: 'm', nom: 'E', label: 'Demande soumise' }, { id: 'r', sorte: 'reaction', module: 'm', nom: 'r', label: 'Prévenir', fonctionnalite: 'f', fait: 'notify' }],
      liens: [{ id: '1', source: 't', cible: 'e', sorte: 'declenche' }, { id: '2', source: 'e', cible: 'r', sorte: 'reagit' }],
    };
    expect(declencheursDe(c, 'e').map((d) => d.label)).toEqual(['Soumettre']);
    expect(reactionsDe(c, 'e').map((n) => n.id)).toEqual(['r']);
    const d = dessinDeLaChaine(c);
    for (const l of d.liens) expect(d.noeuds.map((n) => n.id)).toEqual(expect.arrayContaining([l.source, l.cible]));
  });
  it('un service muet réessaie, un service qui refuse non', () => {
    const x = { reussite: [], echec: [], recoit: [] };
    const s = { tentatives: 2, durees: ['', '1 minute', '6 minutes'], delai: 10 };
    expect(suitesDe('refusee', x, s)[0]).toMatch(/Aucun nouvel essai/);
    expect(suitesDe('muette', x, s)[0]).toMatch(/réessaie 2 fois/);
  });
  it('un numéro passe de la création à une transition', () => {
    const n: any = { module: 'm', entite: 'E', nom: 'numero', attributions: [], transitions: [] };
    expect(changerMoment(n, 'creation')).toHaveProperty('erreur');
  });
});
