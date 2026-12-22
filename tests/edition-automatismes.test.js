// Modifier et retirer un événement, un abonnement, un traitement planifié ou un service (maquette UX-L5) : les
// opérations du noyau et celle du type « service », leurs refus codés, et le projet qui reste valide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { ouvrirEspace, validerEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { chargerTableDesTypes } from '../src/operations-types.js';

const racine = join(fileURLToPath(new URL('..', import.meta.url)), 'examples');
const catalogue = join(racine, 'catalogue');
await chargerTableDesTypes(catalogue);
const espace = ouvrirEspace(join(racine, 'epreuve-primitives'), { catalogue });
const M = { module: 'fournitures' };
const C = { ...M, fonctionnalite: 'commander-fournitures' };
const appliquer = (...ops) => appliquerOperations(espace, ops).espace;
const refus = (code, ...ops) => assert.throws(() => appliquer(...ops), (e) => { assert.equal(e.code, code, e.message); return true; });
const erreurs = async (e) => (await validerEspace(e)).anomalies.filter((a) => a.gravite === 'erreur').map((a) => a.code);
const abonnements = (e) => e.fichiers.get('modules/fournitures/features/commander-fournitures/subscriptions.json')?.subscriptions;

test('modifier une réaction : libellé, condition, réaction entière ; mêmes contrôles qu\'à l\'ajout', async () => {
  const e = appliquer({ op: 'modifierAbonnement', ...C, abonnement: 'rappeler-acheteur', changements: { label: 'Prévenir les agents', reaction: { notify: { to: { role: 'demandeur' }, template: 'rappel-hebdomadaire' } } } });
  const a = abonnements(e).find((x) => x.id === 'rappeler-acheteur');
  assert.equal(a.label, 'Prévenir les agents');
  assert.equal(a.reaction.notify.to.role, 'demandeur');
  assert.equal(a.event, 'RappelHebdomadaire');
  assert.deepEqual(await erreurs(e), []);
  refus('abonnement-inconnu', { op: 'modifierAbonnement', ...C, abonnement: 'absent', changements: { label: 'x' } });
  refus('transition-inconnue', { op: 'modifierAbonnement', ...C, abonnement: 'remettre-a-commander', changements: { reaction: { transition: 'soumettre' } } });
  refus('parametres-invalides', { op: 'modifierAbonnement', ...C, abonnement: 'rappeler-acheteur', changements: { reaction: null } });
  refus('propriete-reservee', { op: 'modifierAbonnement', ...C, abonnement: 'rappeler-acheteur', changements: { id: 'autre' } });
});

test('retirer un rappel entier : la réaction, le traitement, puis l\'événement que rien n\'émet plus', async () => {
  refus('evenement-utilise', { op: 'supprimerEvenement', ...M, evenement: 'RappelHebdomadaire' });
  refus('notification-utilisee', { op: 'supprimerNotification', ...M, notification: 'rappel-hebdomadaire' });
  refus('evenement-utilise', { op: 'supprimerAbonnement', ...C, abonnement: 'rappeler-acheteur' }, { op: 'supprimerEvenement', ...M, evenement: 'RappelHebdomadaire' });
  const e = appliquer(
    { op: 'supprimerAbonnement', ...C, abonnement: 'rappeler-acheteur' },
    { op: 'supprimerAutomatisme', ...C, element: 'rappel' },
    { op: 'supprimerNotification', ...M, notification: 'rappel-hebdomadaire' },
    { op: 'supprimerEvenement', ...M, evenement: 'RappelHebdomadaire' },
  );
  assert.equal(e.fichiers.has('modules/fournitures/features/commander-fournitures/rappel.json'), false);
  assert.equal(e.fichiers.get('modules/fournitures/events.json').events.RappelHebdomadaire, undefined);
  assert.equal(abonnements(e).length, 4);
  // Seuls le besoin et les scénarios qui citaient le rappel ont encore à être corrigés.
  assert.deepEqual((await validerEspace(e)).anomalies.filter((a) => a.gravite === 'erreur' && !/(scenarios|requirements)\.json$/.test(a.fichier)), []);
});

test('le dernier abonnement et le dernier événement emportent leur fichier', () => {
  const e = appliquer({ op: 'supprimerAbonnement', ...M, fonctionnalite: 'demander-fournitures', abonnement: 'classer-demande-perimee' });
  assert.equal(e.fichiers.has('modules/fournitures/features/demander-fournitures/subscriptions.json'), false);
});

test('un service appelé ne se retire pas ; sans appel, son contrat et ses réponses d\'essai partent avec lui', () => {
  assert.throws(() => appliquer({ op: 'supprimerAutomatisme', ...C, element: 'fournisseur' }), (e) => {
    assert.equal(e.code, 'service-utilise');
    assert.match(e.message, /Passer la commande au fournisseur/);
    return true;
  });
  const e = appliquer({ op: 'supprimerAbonnement', ...C, abonnement: 'passer-commande' }, { op: 'supprimerAutomatisme', ...C, element: 'fournisseur' });
  assert.equal(e.fichiers.has('modules/fournitures/contracts/fournisseur.openapi.json'), false);
  assert.equal(e.fichiers.get('trial.json').services, undefined);
  refus('element-inconnu', { op: 'supprimerAutomatisme', ...M, fonctionnalite: 'demander-fournitures', element: 'workflow' });
});

test('régler un service : attente et tentatives, retour au défaut, bornes du type', () => {
  const op = (changements) => ({ op: 'service.modifierService', ...M, element: 'fournisseur', changements });
  const lire = (e) => e.fichiers.get('modules/fournitures/features/commander-fournitures/fournisseur.json');
  const e = appliquer(op({ delai: 'PT20S', tentatives: 2, label: 'Fournisseur' }));
  assert.deepEqual([lire(e).timeout, lire(e).retries, lire(e).label], ['PT20S', 2, 'Fournisseur']);
  assert.equal(lire(appliquer(op({ tentatives: null }))).retries, undefined);
  refus('resultat-de-type-invalide', op({ delai: 'PT5M' }));
});

test('modifier un message : son texte, jamais ce dont il parle', () => {
  const op = (changements) => ({ op: 'modifierNotification', ...M, notification: 'rappel-hebdomadaire', changements });
  assert.equal(appliquer(op({ subject: 'À commander' })).fichiers.get('modules/fournitures/notifications.json').notifications['rappel-hebdomadaire'].subject, 'À commander');
  refus('propriete-reservee', op({ event: 'Autre' }));
  refus('parametres-invalides', op({ subject: null }));
});

test('modifier un événement : libellé et charge contrôlée, jamais son entité', () => {
  const e = appliquer({ op: 'modifierEvenement', ...M, evenement: 'DemandePerimee', changements: { label: 'Brouillon périmé', payload: { service: { type: 'text', from: 'service' } }, version: 2 } });
  assert.equal(e.fichiers.get('modules/fournitures/events.json').events.DemandePerimee.version, 2);
  refus('charge-invalide', { op: 'modifierEvenement', ...M, evenement: 'DemandePerimee', changements: { payload: { x: { type: 'text', from: 'absent' } } } });
  refus('propriete-reservee', { op: 'modifierEvenement', ...M, evenement: 'DemandePerimee', changements: { entity: 'Autre' } });
  refus('evenement-inconnu', { op: 'modifierEvenement', ...M, evenement: 'Absent', changements: { label: 'x' } });
});
