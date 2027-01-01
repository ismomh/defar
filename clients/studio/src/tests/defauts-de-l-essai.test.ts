// Défauts de l'essai du studio par un analyste (1er janvier 2027), côté calcul de la page.
import { describe, expect, it } from 'vitest';
import { creerTraitement, REACTION_VIDE } from '../metier/automatismes';
import { sansSoi } from '../metier/composeur/Composeur';
import { dessinDuCycle, modifiablesDe } from '../metier/cycles';
import { ajouterEnReference, cleAChoisir, destiner, reconnaissables } from '../metier/essai';

describe('défauts de l\'essai', () => {
  it('sans rien dire, l\'état de départ se montre modifiable', () => {
    const f = (d: object): any => ({ sorte: 'cycle', definition: { initial: 'B', transitions: [], ...d }, etats: [{ code: 'B', label: 'Brouillon' }, { code: 'V', label: 'Validée' }] });
    expect(modifiablesDe(f({}))).toEqual(['B']);
    expect(modifiablesDe(f({ editableStates: [] }))).toEqual([]);
    expect(dessinDuCycle(f({ editableStates: ['B', 'V'] })).noeuds[1]!.detail).toBe('Modifiable');
  });
  it('le message d\'un traitement porte sur son événement, qui emporte les champs cités', () => {
    const v = { ...REACTION_VIDE, nom: 'Rappeler', fonctionnalite: 'f', objet: 'Mission', condition: 'enRetard', a: { role: 'chef' }, objetMessage: 'Mission {{ objet }}', texteMessage: 'Retour le {{Date de retour}}' };
    const c: any = { module: 'm', pris: { elements: [], reactions: [], evenements: [], messages: [] }, objets: [{ nom: 'Mission', champs: [['objet', 'text', 'Objet'], ['retour', 'date', 'Date de retour'], ['note', 'text', 'Note']].map(([nom, type, label]) => ({ nom, type, label, chemin: nom })) }] };
    const ops = creerTraitement(c, v, 'message').operations as any[];
    expect(ops[0]).toMatchObject({ op: 'ajouterEvenement', entite: 'Mission', charge: { objet: { type: 'text', from: 'objet' }, retour: { type: 'date', from: 'retour' } } });
    expect(Object.keys(ops[0].charge)).toEqual(['objet', 'retour']);
    const message = ops.find((o) => o.op === 'ajouterNotification').definition;
    expect(message.event).toBe(ops[0].evenement);
    expect(message.entity).toBeUndefined();
    expect(message.body).toBe('Retour le {{retour}}');
  });
  it('ni le calcul en cours ni la règle en cours ne se proposent', () => {
    const voc: any = { objet: 'm:A', objets: { 'm:A': { champs: [{ nom: 'a' }, { nom: 'b' }] } }, regles: [{ ref: 'r1' }, { ref: 'r2' }] };
    expect(sansSoi(voc, 'a').objets['m:A']!.champs.map((c) => c.nom)).toEqual(['b']);
    expect(sansSoi(voc, undefined, 'r1').regles.map((r) => r.ref)).toEqual(['r2']);
  });
  it('une première donnée de référence pose la clé, une fois', () => {
    const f: any = { module: 'm', nom: 'Pays', label: 'Pays', nommant: 'nom', cleMetier: null, jeux: { sample: 'pays', seed: 'pays-reference' }, enregistrements: [], champs: [{ nom: 'nom', type: 'text', label: 'Nom' }, { nom: 'note', type: 'text', long: true, label: 'Note' }, { nom: 'zone', type: 'enum', label: 'Zone' }] };
    expect(reconnaissables(f).map((c) => c.nom)).toEqual(['nom']);
    expect([cleAChoisir(f, 'seed'), cleAChoisir(f, 'sample'), cleAChoisir({ ...f, cleMetier: 'nom' }, 'seed')]).toEqual([true, false, false]);
    expect((ajouterEnReference(f, { nom: 'Sénégal' }, 'nom') as any).operations).toEqual([
      { op: 'modifierEntite', module: 'm', entite: 'Pays', changements: { key: 'nom' } },
      { op: 'ajouterEnregistrement', module: 'm', jeu: 'pays-reference', entite: 'Pays', sorte: 'seed', valeurs: { nom: 'Sénégal' } },
    ]);
    // Un enregistrement déjà saisi change d'usage sans se ressaisir, et garde le nom par lequel d'autres le citent.
    const e: any = { origine: 'module', jeu: 'pays', sorte: 'sample', position: 2, valeurs: { _ref: 'senegal', nom: 'Sénégal' } };
    expect((destiner(f, e, 'seed', 'nom') as any).operations.map((o: any) => [o.op, o.jeu, o.valeurs?._ref])).toEqual([['modifierEntite', undefined, undefined], ['supprimerEnregistrement', 'pays', undefined], ['ajouterEnregistrement', 'pays-reference', 'senegal']]);
    expect((destiner({ ...f, cleMetier: 'nom' }, { ...e, jeu: 'pays-reference', sorte: 'seed' }, 'sample') as any).operations).toHaveLength(2);
  });
});
