// Données de la galerie : un projet fictif, et un serveur de substitution qui répond aux saisies sans rien écrire.
import { clientRequetes, CLES } from '../../api/requetes';
import type { Element, Fiche, Index, Projet } from '../../api/types';
import type { LienSchema, NoeudSchema } from '../../schema';

export const DEMANDE: Element = { sorte: 'entite', module: 'achats', nom: 'Demande' };
export const ATTRIBUTS = [
  { nom: 'objet', label: 'Objet', type: 'Texte', obligatoire: true },
  { nom: 'montant', label: 'Montant estimé', type: 'Montant', obligatoire: true },
  { nom: 'besoinPour', label: 'Besoin pour le', type: 'Date', obligatoire: false },
  { nom: 'motif', label: 'Motif du refus', type: 'Texte long', obligatoire: false },
];
const module = (nom: string, label: string, entites: [string, string][]) => ({ nom, label, entites: entites.map(([n, l]) => ({ nom: n, label: l })), roles: [], fonctionnalites: [{ nom: 'demander', label: 'Demander un achat', ecrans: [], cycles: [], reactions: [{ nom: 'prevenir', label: 'Prévenir le service achats' }] }] });
export const INDEX = { empreinte: 'g1', rolesApplicatifs: [], modules: [module('achats', 'Achats', [['Demande', 'Demande d\'achat'], ['Ligne', 'Ligne de demande'], ['Fournisseur', 'Fournisseur']]), module('budget', 'Budget', [['Enveloppe', 'Enveloppe'], ['Engagement', 'Engagement']])] } as unknown as Index;
const PROJET = { cible: 'brouillon', brouillon: { id: 'b4', nom: 'Seuils d\'approbation', etapes: 3 }, app: { nom: 'suivi-achats', label: 'Suivi des achats', version: '1.2.0' }, empreinte: 'g1', validation: { valide: false, erreurs: 2, avertissements: 1 }, vues: {}, besoin: { aConfirmer: 1 } } as unknown as Projet;

export const NOEUDS: NoeudSchema[] = [
  { id: 'Demande', titre: 'Demande d\'achat', sorte: 'Objet', detail: 'suit un cycle de vie', lignes: ATTRIBUTS.map((a) => ({ id: a.nom, texte: a.label, detail: a.type })) },
  { id: 'Ligne', titre: 'Ligne de demande', sorte: 'Objet', marque: 'ajoute', lignes: [{ id: 'designation', texte: 'Désignation', detail: 'Texte' }, { id: 'quantite', texte: 'Quantité', detail: 'Nombre' }] },
  { id: 'Fournisseur', titre: 'Fournisseur', sorte: 'Objet', lignes: [{ id: 'nom', texte: 'Nom', detail: 'Texte' }] },
  { id: 'rh:Agent', titre: 'Agent', sorte: 'Objet', detail: 'module Personnel', estompe: true },
];
export const LIENS: LienSchema[] = [
  { id: 'lignes', source: 'Demande', cible: 'Ligne', libelle: 'contient', phrase: 'Une demande contient des lignes', double: true, marque: 'ajoute' },
  { id: 'fournisseur', source: 'Demande', cible: 'Fournisseur', libelle: 'fournisseur', phrase: 'Une demande concerne un fournisseur' },
  { id: 'demandeur', source: 'Demande', cible: 'rh:Agent', libelle: 'demandeur', phrase: 'Une demande concerne un agent', pointille: true },
];
export const ETATS: NoeudSchema[] = [
  { id: 'BROUILLON', titre: 'Brouillon', sorte: 'État de départ', forme: 'depart' }, { id: 'SOUMISE', titre: 'Soumise', sorte: 'État', forme: 'etat', detail: 'relance à 3 jours' },
  { id: 'VALIDEE', titre: 'Validée', sorte: 'État final', forme: 'fin' }, { id: 'REFUSEE', titre: 'Refusée', sorte: 'État', forme: 'etat', marque: 'modifie' },
];
export const TRANSITIONS: LienSchema[] = [
  { id: 'soumettre', source: 'BROUILLON', cible: 'SOUMISE', libelle: 'Soumettre', phrase: 'Soumettre : de Brouillon à Soumise' },
  { id: 'valider', source: 'SOUMISE', cible: 'VALIDEE', libelle: 'Valider', phrase: 'Valider : de Soumise à Validée' },
  { id: 'refuser', source: 'SOUMISE', cible: 'REFUSEE', libelle: 'Refuser', phrase: 'Refuser : de Soumise à Refusée' },
  { id: 'reprendre', source: 'REFUSEE', cible: 'BROUILLON', libelle: 'Reprendre', phrase: 'Reprendre : de Refusée à Brouillon', pointille: true, marque: 'ajoute' },
];

let fiche: Fiche = { sorte: 'entite', module: 'achats', nom: 'Demande', label: 'Demande d\'achat', empreinte: 'f1', empreinteElement: 'e1', description: 'Une demande d\'achat, depuis sa saisie par un agent jusqu\'à la commande.', affichage: 'objet', audit: true };
export const ficheGalerie = () => fiche;

/** Pose les données et remplace le réseau : une saisie contenant « refus » est refusée, les autres sont gardées. */
export function installer() {
  const poser = () => {
    clientRequetes.setQueryData(CLES.projet, PROJET);
    clientRequetes.setQueryData(CLES.index, INDEX);
    clientRequetes.setQueryData(CLES.propositions, [{ id: 'p3', statut: 'en attente' }]);
    clientRequetes.setQueryData(CLES.conversation, { conversation: null });
    clientRequetes.setQueryData(CLES.fiche(DEMANDE), fiche);
  };
  poser();
  const repondre = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } });
  window.fetch = async (adresse, options) => {
    const chemin = String(adresse).replace(/^.*(?=\/api\/)/, '').split('?')[0];
    const corps = options?.body ? JSON.parse(String(options.body)) : null;
    await new Promise((ok) => { setTimeout(ok, 120); });
    if (chemin === '/api/saisies' && corps) {
      if (corps.aBlanc) return repondre({ valide: true, utilisePar: { texte: 'Utilisé par 4 écrans et 2 règles' }, introduites: [{ gravite: 'erreur', message: 'x' }], resumes: ['L\'objet est retiré des droits de 3 rôles'] });
      if (JSON.stringify(corps).includes('refus')) return repondre({ erreur: 'ce libellé est déjà celui d\'un autre objet', code: 'libelle-pris' }, 400);
      fiche = { ...fiche, ...corps.operation.changements, empreinteElement: `e${Date.now()}` };
      return repondre({ ecrit: true, resumes: ['ok'], fiche, touches: { modules: [] }, projet: PROJET, introduites: [], corrigees: [] });
    }
    if (chemin === '/api/saisies') return repondre({ brouillon: 'b4', lignes: [], annuler: { numero: 1, libelle: 'Libellé de Demande d\'achat' }, refaire: null });
    if (chemin.startsWith('/api/saisies/')) return repondre({ ecrit: true, touches: { modules: [] }, projet: PROJET });
    if (chemin === '/api/modele/recherche') return repondre({ total: 1, groupes: [{ sorte: 'entite', libelle: 'Objets' }], resultats: [{ ...DEMANDE, label: 'Demande d\'achat' }] });
    if (chemin === '/api/modele/index') return repondre({ ...INDEX, ordre: INDEX.modules.map((m) => m.nom) });
    if (chemin === '/api/modele/element') return repondre(fiche);
    if (chemin === '/api/projet') return repondre(PROJET);
    if (chemin === '/api/propositions') return repondre({ propositions: [{ id: 'p3', statut: 'en attente' }] });
    return repondre({ conversation: null });
  };
}
