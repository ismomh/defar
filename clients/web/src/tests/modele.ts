// Petit modèle servi, inventé pour les tests : rien d'une application réelle.
import type { MetaApplication } from '../api/types';

export const META = {
  format: 'defar/1',
  app: { name: 'essai-unitaire', label: 'Essai unitaire', locale: { language: 'fr', timezone: 'Africa/Dakar', currency: 'XOF' } },
  modules: { atelier: { label: 'Atelier' } },
  menu: [],
  features: {},
  screens: {},
  enums: {
    'atelier:Statut': { values: [{ code: 'BROUILLON', label: 'Brouillon' }, { code: 'VALIDEE', label: 'Validée' }, { code: 'CLOSE', label: 'Close' }] },
    'atelier:Priorite': { values: [{ code: 'BASSE', label: 'Basse' }, { code: 'HAUTE', label: 'Haute' }] },
  },
  workflows: [],
  entities: {
    'atelier:Commande': {
      module: 'atelier', name: 'Commande', label: { singular: 'Commande', plural: 'Commandes' }, display: 'objet',
      access: 'write', create: true, update: true, delete: true,
      members: {
        objet: { kind: 'attribute', type: 'text', name: 'objet', label: 'Objet', required: true, maxLength: 80, access: 'write', help: "Ce qui est commandé" },
        note: { kind: 'attribute', type: 'text', name: 'note', label: 'Note', multiline: true, access: 'write' },
        courriel: { kind: 'attribute', type: 'email', name: 'courriel', label: 'Courriel', access: 'write' },
        quantite: { kind: 'attribute', type: 'integer', name: 'quantite', label: 'Quantité', access: 'write' },
        taux: { kind: 'attribute', type: 'decimal', name: 'taux', label: 'Taux', scale: 2, access: 'write' },
        total: { kind: 'attribute', type: 'amount', name: 'total', label: 'Total', currency: 'XOF', computed: true, access: 'read' },
        budget: { kind: 'attribute', type: 'amount', name: 'budget', label: 'Budget', currency: 'EUR', access: 'write' },
        urgent: { kind: 'attribute', type: 'boolean', name: 'urgent', label: 'Urgent', access: 'write' },
        livraison: { kind: 'attribute', type: 'date', name: 'livraison', label: 'Livraison', access: 'write' },
        depot: { kind: 'attribute', type: 'datetime', name: 'depot', label: 'Dépôt', access: 'write' },
        heure: { kind: 'attribute', type: 'time', name: 'heure', label: 'Heure', access: 'write' },
        priorite: { kind: 'attribute', type: 'enum', name: 'priorite', label: 'Priorité', enum: 'atelier:Priorite', access: 'write' },
        statut: { kind: 'attribute', type: 'enum', name: 'statut', label: 'Statut', enum: 'atelier:Statut', state: true, access: 'read' },
        piece: { kind: 'attribute', type: 'file', name: 'piece', label: 'Pièce jointe', access: 'write' },
        secret: { kind: 'attribute', type: 'text', name: 'secret', label: 'Secret', access: 'read' },
        client: { kind: 'relation', relation: 'manyToOne', target: 'atelier:Client', name: 'client', label: 'Client', required: true, access: 'write' },
        etiquettes: { kind: 'relation', relation: 'manyToMany', target: 'atelier:Client', name: 'etiquettes', label: 'Étiquettes', access: 'write' },
        lignes: { kind: 'relation', relation: 'oneToMany', target: 'atelier:Ligne', name: 'lignes', label: 'Lignes', composition: true, inverse: '_Commande_lignes', access: 'write' },
        livraisons: { kind: 'relation', relation: 'oneToMany', target: 'atelier:Client', name: 'livraisons', label: 'Livraisons', inverse: 'commande', access: 'write' },
        inconnue: { kind: 'relation', relation: 'manyToOne', target: 'ailleurs:Cache', name: 'inconnue', label: 'Hors de vue', access: 'write' },
      },
    },
    'atelier:Client': {
      module: 'atelier', name: 'Client', label: { singular: 'Client', plural: 'Clients' }, display: 'nom',
      access: 'read', create: false, update: false, delete: false,
      members: {
        nom: { kind: 'attribute', type: 'text', name: 'nom', label: 'Nom', access: 'read' },
        ville: { kind: 'attribute', type: 'text', name: 'ville', label: 'Ville', access: 'read' },
      },
    },
    'atelier:Ligne': {
      module: 'atelier', name: 'Ligne', label: { singular: 'Ligne', plural: 'Lignes' }, display: 'designation',
      access: 'write', create: true, update: true, delete: true,
      members: {
        designation: { kind: 'attribute', type: 'text', name: 'designation', label: 'Désignation', required: true, access: 'write' },
        quantite: { kind: 'attribute', type: 'integer', name: 'quantite', label: 'Quantité', access: 'write' },
        montant: { kind: 'attribute', type: 'amount', name: 'montant', label: 'Montant', computed: true, access: 'read' },
        _Commande_lignes: { kind: 'relation', relation: 'manyToOne', target: 'atelier:Commande', name: '_Commande_lignes', label: 'Commande', access: 'read' },
      },
    },
  },
} as unknown as MetaApplication;

export const REGION = { langue: 'fr', fuseau: 'Africa/Dakar', devise: 'XOF' };

/** Remplace les espaces insécables (étroites ou non) par des espaces : les formats de nombres en posent. */
export const espaces = (texte: string): string => texte.replace(/[  ]/g, ' ');
