// Données fictives du prototype. Les cinq premières demandes sont celles du brief, telles quelles.
import { SITES, CATEGORIES } from './modele';

export const AUJOURDHUI = new Date(2026, 11, 18, 9, 30);

export interface Persona { cle: string; nom: string; role: string; initiales: string }
export const PERSONAS: Persona[] = [
  { cle: 'fatou', nom: 'Fatou Sow', role: 'Demandeuse', initiales: 'FS' },
  { cle: 'moussa', nom: 'Moussa Ndiaye', role: 'Valideur (chef de service)', initiales: 'MN' },
  { cle: 'oumar', nom: 'Oumar Fall', role: 'Gestionnaire des achats', initiales: 'OF' },
];

export const CIRCUIT = [
  { etape: 'Chef de service', qui: 'Moussa Ndiaye' },
  { etape: 'Contrôle budgétaire', qui: 'Mariam Traoré' },
  { etape: 'Direction', qui: 'Ibrahima Sarr' },
];

const PERSONNES = ['Amina Diallo', 'Moussa Ndiaye', 'Fatou Sow', 'Oumar Fall', 'Awa Diop', 'Ibrahima Sarr', 'Aïssatou Ba', 'Cheikh Diagne', 'Mariam Traoré', 'Koffi Mensah', 'Adama Ouédraogo', 'Seydou Coulibaly', 'Rokhaya Faye', 'Yao Kouassi'];

let graine = 42;
const alea = () => { graine = (graine * 16807) % 2147483647; return (graine - 1) / 2147483646; };
const choisir = <T,>(t: T[]) => t[Math.floor(alea() * t.length)];
const jours = (n: number, base = AUJOURDHUI) => { const d = new Date(base); d.setDate(d.getDate() + n); return d; };

const OBJETS: Record<string, [string, number][]> = {
  Informatique: [['Ordinateurs portables', 650000], ['Écrans 24 pouces', 135000], ['Imprimante réseau', 420000], ['Onduleurs', 95000], ['Disques de sauvegarde', 60000]],
  Fournitures: [['Ramettes A4 80 g', 3500], ['Cartouches d’encre', 42000], ['Classeurs à levier', 2500], ['Stylos et marqueurs', 900]],
  Logiciels: [['Licences de bureautique', 120000], ['Abonnement antivirus', 25000], ['Licences de comptabilité', 310000]],
  Véhicules: [['Révision des véhicules de service', 185000], ['Pneumatiques', 78000], ['Batteries', 64000]],
  Mobilier: [['Fauteuils de bureau', 145000], ['Armoires métalliques', 210000], ['Tables de réunion', 380000]],
  'Prestations de service': [['Audit de sécurité', 1800000], ['Formation des agents', 450000], ['Nettoyage des locaux', 220000]],
  Travaux: [['Peinture des bureaux', 620000], ['Réfection de la toiture', 1450000], ['Climatisation', 540000]],
};

const PIECES = ['Devis du fournisseur.pdf', 'Bon de commande signé.pdf', 'Fiche technique.pdf', 'Photo du matériel.jpg', 'Tableau comparatif.xlsx'];

export interface Ligne { designation: string; quantite: number; prixUnitaire: number }
export interface Acte { quand: Date; qui: string; action: string; de?: string; vers?: string; motif?: string }

function lignesPour(categorie: string, cible?: number): Ligne[] {
  const n = 1 + Math.floor(alea() * 3);
  const l: Ligne[] = [];
  for (let i = 0; i < n; i++) {
    const [designation, prix] = choisir(OBJETS[categorie]);
    l.push({ designation, quantite: 1 + Math.floor(alea() * 4), prixUnitaire: prix });
  }
  if (cible) {
    // ajuster pour retrouver exactement le montant du brief
    const reste = cible - l.slice(1).reduce((s, x) => s + x.quantite * x.prixUnitaire, 0);
    if (reste > 0) { l[0].quantite = 1; l[0].prixUnitaire = reste; } else { l.splice(1); l[0].quantite = 1; l[0].prixUnitaire = cible; }
  }
  return l;
}

const ORDRE = ['brouillon', 'attente', 'validee', 'commandee', 'receptionnee'];

function historique(d: any): Acte[] {
  const h: Acte[] = [];
  const t0 = new Date(d.dateDemande); t0.setHours(9, 12);
  h.push({ quand: t0, qui: d.demandeur, action: 'Créer', vers: 'Brouillon' });
  if (d.etat === 'brouillon') return h;
  const t1 = new Date(t0); t1.setHours(10, 5);
  h.push({ quand: t1, qui: d.demandeur, action: 'Soumettre', de: 'Brouillon', vers: 'En attente' });
  const etapesFaites = d.etat === 'attente' ? d.etape : d.etat === 'refusee' ? d.etape : 3;
  for (let i = 0; i < etapesFaites; i++) {
    const t = jours(i + 1, t1); t.setHours(11 + i, 20 + i * 7);
    h.push({ quand: t, qui: CIRCUIT[i].qui, action: `Approuver · ${CIRCUIT[i].etape}` });
  }
  if (d.etat === 'refusee') {
    const t = jours(etapesFaites + 1, t1); t.setHours(15, 40);
    h.push({ quand: t, qui: CIRCUIT[d.etape].qui, action: `Refuser · ${CIRCUIT[d.etape].etape}`, de: 'En attente', vers: 'Refusée', motif: d.motif });
    return h;
  }
  if (d.etat === 'attente') return h;
  const tv = jours(4, t1); tv.setHours(16, 2);
  h.push({ quand: tv, qui: 'Ibrahima Sarr', action: 'Valider', de: 'En attente', vers: 'Validée' });
  if (ORDRE.indexOf(d.etat) >= 3) { const t = jours(7, t1); t.setHours(10, 30); h.push({ quand: t, qui: 'Oumar Fall', action: 'Commander', de: 'Validée', vers: 'Commandée' }); }
  if (d.etat === 'receptionnee') { const t = jours(18, t1); t.setHours(14, 15); h.push({ quand: t, qui: 'Oumar Fall', action: 'Réceptionner', de: 'Commandée', vers: 'Réceptionnée' }); }
  return h;
}

export const FOURNISSEURS: any[] = [];
const NOMS_F = ['Sahel Informatique', 'Bureau Plus', 'Atlantique Mobilier', 'Teranga Services', 'Garage du Plateau', 'Niger Bureautique', 'Lagune Équipements', 'Baobab Logiciels', 'Cap-Vert Travaux', 'Djoliba Fournitures', 'Savane Climatisation', 'Kora Formation', 'Mono Pneus', 'Faso Impression', 'Wassa Sécurité', 'Gorée Nettoyage', 'Ivoire Réseaux', 'Delta Énergie', 'Sine Mobilier', 'Fleuve Transports'];
NOMS_F.forEach((n, i) => {
  FOURNISSEURS.push({
    id: 'F' + (i + 1), code: 'FRN-' + String(i + 1).padStart(3, '0'), raisonSociale: n,
    categorie: CATEGORIES[i % CATEGORIES.length], ville: SITES[(i * 3) % SITES.length], contact: choisir(PERSONNES.slice(9).concat(['Binta Sall', 'Jean Agbo', 'Halima Issa'])),
    telephone: '+221 33 8' + String(20 + i).padStart(2, '0') + ' ' + String(10 + i * 3).padStart(2, '0') + ' ' + String(40 + i).padStart(2, '0'),
    actif: i % 7 !== 3, depuis: jours(-200 - i * 61), commande2026: i % 7 === 3 ? 0 : Math.round((300000 + alea() * 9000000) / 5000) * 5000,
    _historique: [{ quand: jours(-200 - i * 61), qui: 'Oumar Fall', action: 'Référencer le fournisseur' }],
  });
});

export const DEMANDES: any[] = [];
const FIXES = [
  { objet: 'Acquisition de matériel informatique', etat: 'attente', demandeur: 'Amina Diallo', site: 'Dakar', montant: 1250000, urgente: true, categorie: 'Informatique', etape: 0 },
  { objet: 'Fournitures de bureau', etat: 'validee', demandeur: 'Moussa Ndiaye', site: 'Dakar', montant: 350000, categorie: 'Fournitures' },
  { objet: 'Renouvellement de licences', etat: 'brouillon', demandeur: 'Fatou Sow', site: 'Abidjan', montant: 850000, categorie: 'Logiciels' },
  { objet: 'Maintenance des véhicules', etat: 'attente', demandeur: 'Oumar Fall', site: 'Dakar', montant: 475000, categorie: 'Véhicules', etape: 0 },
  { objet: 'Mobilier de la salle de réunion', etat: 'refusee', demandeur: 'Awa Diop', site: 'Bamako', montant: 2100000, categorie: 'Mobilier', etape: 1, motif: 'Budget épuisé' },
];
const ETATS_POIDS = ['brouillon', 'attente', 'attente', 'attente', 'validee', 'validee', 'refusee', 'commandee', 'commandee', 'receptionnee', 'receptionnee'];
const MOTIFS = ['Budget épuisé', 'Devis incomplet', 'Besoin déjà couvert par une commande en cours', 'Montant supérieur au plafond du service'];

for (let i = 0; i < 240; i++) {
  const f: any = FIXES[i] ?? {};
  const categorie = f.categorie ?? choisir(CATEGORIES);
  const lignes = lignesPour(categorie, f.montant);
  const etat = f.etat ?? choisir(ETATS_POIDS);
  const demandeur = f.demandeur ?? (i % 9 === 2 ? 'Fatou Sow' : i % 13 === 5 ? 'Moussa Ndiaye' : choisir(PERSONNES));
  // Les dossiers en attente sont récents (une à trois semaines) ; les autres s'étalent sur l'année.
  const dateDemande = etat === 'attente' && !f.objet ? jours(-2 - Math.floor(alea() * 20)) : jours(-Math.floor(i * 0.9 + alea() * 6) - (etat === 'brouillon' ? 0 : 3));
  const objetBase = OBJETS[categorie][Math.floor(alea() * OBJETS[categorie].length)][0];
  const d: any = {
    id: 'D' + (i + 1),
    reference: 'DEM-' + String(i + 1).padStart(3, '0'),
    objet: f.objet ?? objetBase + (alea() > 0.6 ? ' · ' + choisir(['direction', 'agence', 'service courrier', 'magasin', 'salle serveur']) : ''),
    etat,
    demandeur,
    site: f.site ?? choisir(SITES),
    categorie,
    dateDemande,
    dateBesoin: jours(10 + Math.floor(alea() * 60), dateDemande),
    urgente: f.urgente ?? alea() > 0.85,
    fournisseur: choisir(FOURNISSEURS.filter((x) => x.categorie === categorie).concat(FOURNISSEURS[0])).raisonSociale,
    lignes,
    montant: lignes.reduce((s, x) => s + x.quantite * x.prixUnitaire, 0),
    justification: f.objet
      ? 'Remplacement du matériel arrivé en fin de vie ; le service ne peut plus assurer ses missions dans de bonnes conditions.'
      : choisir(['Renouvellement prévu au plan d’équipement 2026.', 'Besoin exprimé lors de la revue trimestrielle du service.', 'Remplacement après panne constatée par le support.', 'Ouverture d’un nouveau bureau sur le site.']),
    pieces: PIECES.slice(0, Math.floor(alea() * 3)).map((nom, k) => ({ nom, taille: 120 + Math.floor(alea() * 1800) + (k ? 0 : 40) })),
    etape: f.etape ?? (etat === 'attente' || etat === 'refusee' ? Math.floor(alea() * 3) : undefined),
    motif: f.motif ?? (etat === 'refusee' ? choisir(MOTIFS) : undefined),
    _version: 1,
  };
  if (f.montant) d.montant = f.montant;
  d._historique = historique(d);
  DEMANDES.push(d);
}

export const personne = (cle: string) => PERSONAS.find((p) => p.cle === cle)!;

// Calcul de « à traiter par » : simulé ici, rendu par le serveur dans le runtime réel.
export function aTraiterPar(d: any): string | undefined {
  if (d.etat === 'attente') return CIRCUIT[d.etape].qui;
  if (d.etat === 'validee') return 'Oumar Fall';
  return undefined;
}

export interface Action { cle: string; libelle: string; principale?: boolean; danger?: boolean; refusee?: string; motifObligatoire?: boolean; vers?: string }

// Actions servies par le serveur pour (persona, enregistrement) : permises, ou refusées avec leur motif.
export function actionsPermises(d: any, moi: Persona): Action[] {
  const a: Action[] = [];
  const mienne = d.demandeur === moi.nom;
  if (d.etat === 'brouillon' && mienne) {
    a.push({ cle: 'soumettre', libelle: 'Soumettre', principale: true, vers: 'attente' });
    a.push({ cle: 'modifier', libelle: 'Modifier' });
    a.push({ cle: 'supprimer', libelle: 'Supprimer', danger: true });
  }
  if (d.etat === 'attente') {
    const etape = CIRCUIT[d.etape];
    if (etape.qui === moi.nom) {
      if (mienne) {
        a.push({ cle: 'approuver', libelle: 'Approuver', principale: true, refusee: 'Vous ne pouvez pas approuver votre propre demande.' });
      } else {
        a.push({ cle: 'approuver', libelle: 'Approuver', principale: true });
        a.push({ cle: 'refuser', libelle: 'Refuser', danger: true, motifObligatoire: true, vers: 'refusee' });
      }
    } else if (moi.cle === 'moussa' || moi.cle === 'oumar') {
      a.push({ cle: 'approuver', libelle: 'Approuver', principale: true, refusee: `Cette demande attend l’étape « ${etape.etape} » (${etape.qui}).` });
    }
    if (mienne) a.push({ cle: 'retirer', libelle: 'Retirer la demande', vers: 'brouillon' });
  }
  if (d.etat === 'validee' && moi.cle === 'oumar') a.push({ cle: 'commander', libelle: 'Commander', principale: true, vers: 'commandee' });
  if (d.etat === 'commandee' && moi.cle === 'oumar') a.push({ cle: 'receptionner', libelle: 'Réceptionner', principale: true, vers: 'receptionnee' });
  return a;
}

// Ce que chaque persona peut lire (filtre de lecture du serveur).
export function lisible(d: any, moi: Persona) {
  return moi.cle === 'fatou' ? d.demandeur === moi.nom : true;
}

export const ETAPES_LIBELLES = CIRCUIT;

// DEM-004 : dossier à l'historique volumineux, retourné pour correction puis soumis de nouveau, en retard à l'étape
// du chef de service (Moussa Ndiaye) : la situation reste lisible en tête de fiche quelle que soit la longueur du journal.
(() => {
  const d = DEMANDES[3];
  const h: any[] = [];
  const t = (j: number, hh: number, mm: number) => { const x = jours(-j); x.setHours(hh, mm, 0, 0); return x; };
  h.push({ quand: t(46, 8, 40), qui: d.demandeur, action: 'Créer', vers: 'Brouillon' });
  const champs: [string, string, string][][] = [
    [['Justification', '—', 'Entretien annuel du parc'], ['Site', 'Abidjan', 'Dakar']],
    [['Date du besoin', '15/01/2027', '30/01/2027']],
    [['Fournisseur pressenti', '—', 'Garage du Plateau'], ['Urgente', 'Non', 'Oui'], ['Objet', 'Maintenance', 'Maintenance des véhicules']],
    [['Justification', 'Entretien annuel du parc', 'Entretien annuel du parc (6 véhicules)']],
  ];
  for (let i = 0; i < 96; i++) {
    const j = 45 - Math.floor(i / 3);
    if (i % 11 === 4) h.push({ quand: t(j, 9 + (i % 8), (i * 7) % 60), qui: d.demandeur, action: 'Joindre · devis-' + (i + 1) + '.pdf' });
    else if (i % 7 === 2) h.push({ quand: t(j, 9 + (i % 8), (i * 7) % 60), qui: d.demandeur, action: 'Modifier', lignes: [{ op: 'modif', texte: `Vidange et filtres · ${i % 5 + 1} × 45 000 FCFA → ${i % 5 + 2} × 45 000 FCFA` }], champs: [] });
    else h.push({ quand: t(j, 9 + (i % 8), (i * 7) % 60), qui: i % 9 === 0 ? 'Aïssatou Ba' : d.demandeur, action: 'Modifier', champs: champs[i % champs.length] });
  }
  h.push({ quand: t(12, 10, 5), qui: d.demandeur, action: 'Soumettre', de: 'Brouillon', vers: 'En attente' });
  h.push({ quand: t(11, 11, 20), qui: 'Moussa Ndiaye', action: 'Approuver · Chef de service' });
  h.push({ quand: t(9, 15, 2), qui: 'Mariam Traoré', action: 'Retourner · Contrôle budgétaire', de: 'En attente', vers: 'Brouillon', motif: 'Joindre les trois devis comparatifs et ventiler le montant par véhicule.' });
  h.push({ quand: t(8, 9, 14), qui: d.demandeur, action: 'Modifier', lignes: [{ op: 'ajout', texte: 'Pneumatiques · 4 × 60 000 FCFA' }, { op: 'retrait', texte: 'Forfait divers · 1 × 35 000 FCFA' }], champs: [['Justification', 'Entretien annuel du parc (6 véhicules)', 'Entretien annuel ; ventilation par véhicule jointe']] });
  h.push({ quand: t(8, 9, 20), qui: d.demandeur, action: 'Joindre · devis-comparatifs.pdf' });
  h.push({ quand: t(6, 16, 45), qui: d.demandeur, action: 'Soumettre', de: 'Brouillon', vers: 'En attente' });
  h.push({ quand: t(3, 16, 45), qui: 'Système', action: 'Relancer · Chef de service', vers: 'Moussa Ndiaye' });
  h.push({ quand: t(0, 8, 0), qui: 'Système', action: 'Relancer · Chef de service', vers: 'Moussa Ndiaye' });
  d._historique = h;
  d.etape = 0;
})();
