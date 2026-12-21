// Description d'entités telle que le client générique la reçoit de /api/meta/app (forme simplifiée).
// Les composants du prototype ne connaissent QUE cette description : rien n'est propre à l'achat.

export type TypeAttribut = 'texte' | 'reference' | 'montant' | 'nombre' | 'date' | 'liste' | 'etat' | 'personne' | 'relation' | 'booleen';

export interface Attribut {
  cle: string;
  libelle: string;
  type: TypeAttribut;
  valeurs?: string[];          // liste de valeurs, états, relations
  filtrable?: boolean;         // déclaré par l'analyste
  colonne?: boolean;           // visible par défaut dans la liste
  largeur?: number;
  propriete?: boolean;         // montré dans les propriétés de la fiche
}

export interface Etat { cle: string; libelle: string; ton: 'neutre' | 'attention' | 'succes' | 'erreur' | 'info'; icone: string }

export interface Vue { cle: string; libelle: string; filtre: (r: any, moi: string) => boolean; pour?: string[] }

export interface Entite {
  cle: string;
  libelle: string;           // « Demande d'achat »
  pluriel: string;           // « Demandes d'achat »
  unite: [string, string];   // « demande », « demandes »
  feminin: boolean;
  reference?: string;        // attribut montré comme référence
  titre: string;             // attribut titre
  attributs: Attribut[];
  etats?: Etat[];            // présent si l'entité a un cycle de vie
  vues: Vue[];
  sections: string[];        // onglets de la fiche
  creer?: string;            // libellé de l'action de création
  // En-tête de la fiche, déclaré par l'analyste (proposition, conception-theme-bceao.md) : rien n'y est codé en dur.
  entete?: {
    sousTitre?: string[];      // attributs lus en une phrase sous le titre
    valeurs?: string[];        // valeurs prioritaires, la première mise en avant
    marques?: string[];        // booléens montrés en étiquette quand ils sont vrais
  };
}

export const ETATS_DEMANDE: Etat[] = [
  { cle: 'brouillon', libelle: 'Brouillon', ton: 'neutre', icone: 'brouillon' },
  { cle: 'attente', libelle: 'En attente', ton: 'attention', icone: 'attente' },
  { cle: 'validee', libelle: 'Validée', ton: 'succes', icone: 'validee' },
  { cle: 'refusee', libelle: 'Refusée', ton: 'erreur', icone: 'refusee' },
  { cle: 'commandee', libelle: 'Commandée', ton: 'info', icone: 'commandee' },
  { cle: 'receptionnee', libelle: 'Réceptionnée', ton: 'succes', icone: 'receptionnee' },
];

export const SITES = ['Dakar', 'Abidjan', 'Bamako', 'Ouagadougou', 'Lomé', 'Niamey', 'Cotonou'];
export const CATEGORIES = ['Informatique', 'Fournitures', 'Logiciels', 'Véhicules', 'Mobilier', 'Prestations de service', 'Travaux'];

export const DEMANDE: Entite = {
  cle: 'demande',
  libelle: "Demande d'achat",
  pluriel: "Demandes d'achat",
  unite: ['demande', 'demandes'],
  feminin: true,
  reference: 'reference',
  titre: 'objet',
  creer: 'Nouvelle demande',
  entete: { sousTitre: ['demandeur', 'site', 'categorie'], valeurs: ['montant', 'dateBesoin', 'fournisseur'], marques: ['urgente'] },
  attributs: [
    { cle: 'reference', libelle: 'Référence', type: 'reference', filtrable: false },
    { cle: 'objet', libelle: 'Objet', type: 'texte', filtrable: true, colonne: true, largeur: undefined },
    { cle: 'etat', libelle: 'État', type: 'etat', filtrable: true, colonne: true, largeur: 132, propriete: true },
    { cle: 'demandeur', libelle: 'Demandeur', type: 'personne', filtrable: true, colonne: true, largeur: 170, propriete: true },
    { cle: 'site', libelle: 'Site', type: 'liste', valeurs: SITES, filtrable: true, colonne: true, largeur: 104, propriete: true },
    { cle: 'categorie', libelle: 'Catégorie', type: 'liste', valeurs: CATEGORIES, filtrable: true, colonne: false, largeur: 160, propriete: true },
    { cle: 'dateDemande', libelle: 'Date de la demande', type: 'date', filtrable: true, colonne: true, largeur: 140, propriete: true },
    { cle: 'dateBesoin', libelle: 'Date du besoin', type: 'date', filtrable: true, colonne: true, largeur: 140, propriete: true },
    { cle: 'urgente', libelle: 'Urgente', type: 'booleen', filtrable: true, colonne: false, propriete: true },
    { cle: 'fournisseur', libelle: 'Fournisseur pressenti', type: 'relation', filtrable: true, colonne: false, largeur: 180, propriete: true },
    { cle: 'montant', libelle: 'Montant total', type: 'montant', filtrable: true, colonne: true, largeur: 140, propriete: true },
    { cle: 'justification', libelle: 'Justification', type: 'texte', filtrable: false },
  ],
  etats: ETATS_DEMANDE,
  vues: [
    { cle: 'toutes', libelle: 'Toutes', filtre: () => true, pour: ['moussa', 'oumar'] },
    { cle: 'miennes', libelle: 'Mes demandes', filtre: (r, moi) => r.demandeur === moi },
    { cle: 'atraiter', libelle: 'À traiter', filtre: (r, moi) => r._aTraiterPar === moi && r.demandeur !== moi, pour: ['moussa', 'oumar'] },
    { cle: 'brouillons', libelle: 'Brouillons', filtre: (r) => r.etat === 'brouillon', pour: ['fatou'] },
    { cle: 'refusees', libelle: 'Refusées', filtre: (r) => r.etat === 'refusee' },
  ],
  sections: ['Détails', 'Lignes', 'Pièces jointes', 'Historique'],
};

export const FOURNISSEUR: Entite = {
  cle: 'fournisseur',
  libelle: 'Fournisseur',
  pluriel: 'Fournisseurs',
  unite: ['fournisseur', 'fournisseurs'],
  feminin: false,
  reference: 'code',
  titre: 'raisonSociale',
  creer: 'Nouveau fournisseur',
  entete: { sousTitre: ['categorie', 'ville'], valeurs: ['commande2026', 'contact', 'depuis'] },
  attributs: [
    { cle: 'code', libelle: 'Code', type: 'reference' },
    { cle: 'raisonSociale', libelle: 'Raison sociale', type: 'texte', filtrable: true, colonne: true, largeur: 300 },
    { cle: 'categorie', libelle: 'Catégorie', type: 'liste', valeurs: CATEGORIES, filtrable: true, colonne: true, largeur: 170, propriete: true },
    { cle: 'ville', libelle: 'Ville', type: 'liste', valeurs: SITES, filtrable: true, colonne: true, largeur: 120, propriete: true },
    { cle: 'contact', libelle: 'Contact', type: 'personne', filtrable: false, colonne: true, largeur: 180, propriete: true },
    { cle: 'telephone', libelle: 'Téléphone', type: 'texte', filtrable: false, colonne: false, propriete: true },
    { cle: 'actif', libelle: 'Actif', type: 'booleen', filtrable: true, colonne: true, largeur: 90, propriete: true },
    { cle: 'depuis', libelle: 'Référencé depuis', type: 'date', filtrable: true, colonne: true, largeur: 140, propriete: true },
    { cle: 'commande2026', libelle: 'Commandé en 2026', type: 'montant', filtrable: true, colonne: true, largeur: 170, propriete: true },
  ],
  vues: [
    { cle: 'tous', libelle: 'Tous', filtre: () => true },
    { cle: 'actifs', libelle: 'Actifs', filtre: (r) => r.actif },
    { cle: 'inactifs', libelle: 'Inactifs', filtre: (r) => !r.actif },
  ],
  sections: ['Détails', 'Historique'],
};
