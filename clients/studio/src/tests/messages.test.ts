// Messages : les champs par leur nom, et la personne concernée (docs/conception-delais-et-destinataires.md, D5 à D8).
import { describe, expect, it } from 'vitest';
import { ajouterReaction, changerTexte, REACTION_VIDE } from '../metier/automatismes';
import { ecrireSuite, retirerSuite, suitesDeLaTransition } from '../metier/cycles';
import { champInconnu, citablesDeLEvenement, citablesDeLaFiche, destinataireLu, enLibelles, enMots, versDeLEvenement } from '../metier/messages';

const champs = [['objet', 'text', 'Objet', 'objet'], ['retour', 'date', 'Date de retour', 'retour'], ['paysNom', 'text', 'Pays', 'pays.nom']].map(([nom, type, label, chemin]) => ({ nom: nom!, type: type!, label: label!, chemin: chemin! }));
const pris = { elements: [], reactions: [], evenements: [], messages: [] };

describe('messages', () => {
  it('un champ se lit par son libellé et s\'écrit par son nom', () => {
    const c = citablesDeLaFiche(champs);
    expect(enMots('Le {{date de retour}}, {{ Pays }} et {{objet}}', c)).toBe('Le {{retour}}, {{pays.nom}} et {{objet}}');
    expect(enLibelles('{{pays.nom}} {{autre}}', c)).toBe('{{Pays}} {{autre}}');
    expect(champInconnu('{{Retour prévu}}', c)).toMatch(/Retour prévu/);
    expect(champInconnu('{{Objet', c)).toMatch(/entre/);
    expect(champInconnu('Bonjour', c)).toBeNull();
    expect(citablesDeLaFiche([champs[0]!, { ...champs[1]!, label: 'Objet' }]).map((x) => x.label)).toEqual(['Objet', 'Objet (retour)']);
  });
  it('l\'événement emporte la personne et les champs qu\'il ne portait pas', () => {
    const charge = { sujet: { type: 'text', from: 'objet' } };
    expect(citablesDeLEvenement(champs, charge)[0]).toEqual({ mot: 'sujet', label: 'Objet' });
    expect(versDeLEvenement({ personne: 'agent' }, { qui: { type: 'reference', from: 'agent' } })).toEqual({ to: { var: 'qui' }, ajouts: {} });
    const ops = ajouterReaction({ module: 'm', fonctionnalite: 'f', evenement: 'E', titre: 'Rappeler', pris, sorte: 'message', source: { champs, charge } }, { ...REACTION_VIDE, a: { personne: 'agent' }, objetMessage: '{{Objet}} pour {{Pays}}' }) as any[];
    expect(ops[0]).toEqual({ op: 'modifierEvenement', module: 'm', evenement: 'E', changements: { payload: { ...charge, agent: { type: 'reference', from: 'agent' }, paysNom: { type: 'text', from: 'pays.nom' } } } });
    expect(ops[1].definition.subject).toBe('{{sujet}} pour {{paysNom}}');
    expect(ops[2].reaction.notify.to).toEqual({ var: 'agent' });
    expect(destinataireLu({ var: 'qui' }, { qui: { type: 'reference', from: 'agent' } })).toEqual({ personne: 'agent' });
    const f: any = { module: 'm', message: { nom: 'x' }, champs, emporte: { evenement: 'E', charge } };
    expect(changerTexte(f, 'body', '{{Inconnu}}')).toHaveProperty('erreur');
    expect((changerTexte(f, 'body', 'Le {{Date de retour}}') as any).operations.map((o: any) => o.op)).toEqual(['modifierNotification', 'modifierEvenement']);
  });
  it('une transition prévient, se change et se tait, sans toucher au reste de ce qui la suit', () => {
    const f = (onComplete: any[], messages = {}): any => ({ module: 'm', fonctionnalite: 'f', nom: 'workflow', entite: 'Demande', definition: { transitions: [{ id: 'refuser', label: 'Refuser', onComplete }] }, champsDeMessage: champs, personnes: [{ nom: 'agent', label: 'Agent' }], rolesModule: [], messages, messagesPris: [], ecrans: [{ nom: 'fiche', transitions: [] }] });
    const v = { a: { personne: 'agent' }, objetMessage: '{{Objet}} est refusé', texteMessage: '' };
    const [suite, message] = (ecrireSuite(f([{ emit: 'Refusee' }]), 'refuser', v) as any).operations;
    expect(suite.changements.onComplete).toEqual([{ emit: 'Refusee' }, { notify: { to: { var: 'agent' }, template: message.notification } }]);
    expect(message.definition).toMatchObject({ entity: 'Demande', subject: '{{objet}} est refusé', screen: 'fiche' });
    const avec = f(suite.changements.onComplete, { [message.notification]: { objet: 'x', texte: '', partage: false } });
    expect(suitesDeLaTransition(avec, 'refuser')).toMatchObject([{ place: 1, qui: 'Agent' }]);
    expect((ecrireSuite(avec, 'refuser', v, 1) as any).operations[1]).toMatchObject({ op: 'modifierNotification', changements: { body: null } });
    expect(retirerSuite(avec, 'refuser', 1).operations.map((o) => o.op)).toEqual(['modifierTransition', 'supprimerNotification']);
    expect((retirerSuite(avec, 'refuser', 1).operations[0] as any).changements.onComplete).toEqual([{ emit: 'Refusee' }]);
  });
});
