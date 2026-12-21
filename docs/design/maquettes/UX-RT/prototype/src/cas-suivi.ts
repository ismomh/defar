// Cas de référence du suivi des approbations et de l'historique (données fictives).
// Chaque cas répond à une situation de la section 7 de docs/design/ux-rt/conception-suivi-approbations.md.
import { AUJOURDHUI, DEMANDES, type Persona } from './donnees';
import { projeterDemande, type CircuitSuivi, type Contexte, type EtapeSuivi, type EvenementSuivi, type Suivi } from './suivi';
import { calculerSituation } from './suivi';

const p = (nom: string, role: string): Persona => ({ cle: nom.toLowerCase().replace(/[^a-z]/g, ''), nom, role, initiales: nom.split(' ').map((m) => m[0]).join('') });
export const FATOU = p('Fatou Sow', 'Demandeuse');
export const MOUSSA = p('Moussa Ndiaye', 'Chef de service');
export const MARIAM = p('Mariam Traoré', 'Contrôleuse budgétaire');
export const OUMAR = p('Oumar Fall', 'Gestionnaire des achats');
export const IBRAHIMA = p('Ibrahima Sarr', 'Direction des achats');
export const OUSMANE = p('Ousmane Ba', 'Contrôleur budgétaire (délégataire)');
export const AUDITRICE = p('Rokhaya Faye', 'Auditrice interne');

const t = (j: number, h = 10, m = 0) => { const d = new Date(AUJOURDHUI); d.setDate(d.getDate() - j); d.setHours(h, m, 0, 0); return d; };
const jour = 86400000;
const plus = (d: Date, n: number) => new Date(d.getTime() + n * jour);

const CHEF: Partial<EtapeSuivi> = { cle: 'chef', libelle: 'Chef de service', responsable: 'Chef de service du demandeur' };
const BUDGET: Partial<EtapeSuivi> = { cle: 'budget', libelle: 'Contrôle budgétaire', responsable: 'Contrôleur budgétaire du site' };
const DIRECTION: Partial<EtapeSuivi> = { cle: 'direction', libelle: 'Direction', responsable: 'Direction des achats', condition: 'Si le montant dépasse 1 000 000 FCFA' };
const e = (base: Partial<EtapeSuivi>, plusieurs: Partial<EtapeSuivi>): EtapeSuivi => ({ ...base, ...plusieurs } as EtapeSuivi);
const circuit = (c: Partial<CircuitSuivi>): CircuitSuivi => ({ cle: 'validation', libelle: 'Validation d’une demande d’achat', tour: 1, ouvertLe: t(5, 10, 5), ouvertPar: 'Fatou Sow', lineaire: true, elements: [], ...c });

let n = 0;
const ev = (quand: Date, qui: string, categorie: EvenementSuivi['categorie'], type: EvenementSuivi['type'], titre: string, plus: Partial<EvenementSuivi> = {}): EvenementSuivi => ({ id: 'ev' + ++n, quand, qui, categorie, type, titre, ...plus });
const creation = (j: number, qui = 'Fatou Sow') => ev(t(j, 9, 12), qui, 'cycle', 'creation', 'a créé la demande', { resume: 'État : Brouillon' });
const soumission = (j: number, tour = 1, qui = 'Fatou Sow') => ev(t(j, 10, 5), qui, 'cycle', 'soumission', tour > 1 ? 'a soumis de nouveau la demande' : 'a soumis la demande', { resume: `Brouillon → En attente · ouvre le tour ${tour} du circuit`, tour });
const accord = (quand: Date, qui: string, etape: string, plus: Partial<EvenementSuivi> = {}) => ev(quand, qui, 'approbation', 'approbation', `a approuvé l’étape « ${etape} »`, plus);

export interface Cas {
  cle: string;
  groupe: string;
  titre: string;
  illustre: string;              // ce que le cas vérifie
  entete: { reference: string; titre: string; etat: string; ton: string; icone: string; resume?: string[] };
  personas: Persona[];           // « Vu par »
  actions: (moi: Persona) => { libelle: string; principale?: boolean; danger?: boolean }[];
  suivi: (moi: Persona) => Suivi;
}

function avecSituation(moi: Persona, c: CircuitSuivi | null, precedents: CircuitSuivi[], journal: EvenementSuivi[], ctx: Contexte, retouche?: (s: any) => void): Suivi {
  const situation = calculerSituation(c, moi, ctx);
  if (situation && retouche) retouche(situation);
  return { situation, circuit: c, precedents, journal };
}
const demandeur = 'Fatou Sow';
const decider = (moi: Persona, attendus: string[]) => (attendus.includes(moi.nom) ? [{ libelle: 'Approuver', principale: true }, { libelle: 'Refuser…', danger: true }] : moi.nom === demandeur ? [{ libelle: 'Retirer la demande' }] : []);

export const CAS: Cas[] = [
  {
    cle: 'brouillon', groupe: 'Avant et pendant le circuit', titre: 'Brouillon, circuit pas encore démarré',
    illustre: 'La situation dit ce qui manque pour soumettre ; le circuit est prévisionnel et l’étape conditionnelle n’est pas présentée comme certaine.',
    entete: { reference: 'DEM-241', titre: 'Écrans pour la salle de formation', etat: 'Brouillon', ton: 'neutre', icone: 'brouillon', resume: ['Fatou Sow', 'Dakar', '1 380 000 FCFA', 'Besoin le 20 janvier 2027'] },
    personas: [FATOU, OUMAR],
    actions: (moi) => (moi.nom === demandeur ? [{ libelle: 'Soumettre', principale: true }, { libelle: 'Modifier' }] : []),
    suivi: (moi) => avecSituation(moi, circuit({ prevu: true, lineaire: false, elements: [e(CHEF, { statut: 'avenir' }), e(BUDGET, { statut: 'avenir' }), e(DIRECTION, { statut: 'conditionnelle' })] }), [], [creation(2), ev(t(1, 15, 30), 'Fatou Sow', 'modification', 'modification', 'a modifié 2 champs', { champs: [['Quantité (ligne 1)', '4', '6'], ['Montant total', '920 000 FCFA', '1 380 000 FCFA']], nouveau: 'Nouveau : modifications de champs, journal des mutations (DA-05)' })],
      { etatLibelle: 'Brouillon', demandeur, manquants: ['Ajoutez une justification : le montant dépasse 1 000 000 FCFA'] }),
  },
  {
    cle: 'attente-demandeur', groupe: 'Avant et pendant le circuit', titre: 'En attente, vue du demandeur',
    illustre: 'Le demandeur voit tout de suite qui doit agir et depuis quand ; une étape dont la condition n’est pas encore évaluée empêche le « n sur N ».',
    entete: { reference: 'DEM-236', titre: 'Licences de comptabilité', etat: 'En attente', ton: 'attention', icone: 'attente', resume: ['Fatou Sow', 'Abidjan', '1 140 000 FCFA', 'Besoin le 31 janvier 2027'] },
    personas: [FATOU, MARIAM, AUDITRICE],
    actions: (moi) => decider(moi, ['Mariam Traoré']),
    suivi: (moi) => {
      const j1 = accord(t(3, 11, 20), 'Moussa Ndiaye', 'Chef de service');
      const c = circuit({ lineaire: false, ouvertLe: t(4, 10, 5), elements: [e(CHEF, { statut: 'approuvee', decideur: 'Moussa Ndiaye', le: j1.quand, evenement: j1.id }), e(BUDGET, { statut: 'attente', designes: ['Mariam Traoré'], depuis: j1.quand, echeance: plus(j1.quand, 3) }), e(DIRECTION, { statut: 'conditionnelle' })] });
      return avecSituation(moi, c, [], [creation(6), soumission(4), j1], { etatLibelle: 'En attente', demandeur });
    },
  },
  {
    cle: 'attendu', groupe: 'Avant et pendant le circuit', titre: 'Décision attendue de moi',
    illustre: '« Votre décision est attendue » n’apparaît que pour une personne réellement attendue ; les actions restent celles de la fiche.',
    entete: { reference: 'DEM-236', titre: 'Licences de comptabilité', etat: 'En attente', ton: 'attention', icone: 'attente', resume: ['Fatou Sow', 'Abidjan', '1 140 000 FCFA', 'Besoin le 31 janvier 2027'] },
    personas: [MARIAM, MOUSSA],
    actions: (moi) => decider(moi, ['Mariam Traoré']),
    suivi: (moi) => CAS[1].suivi(moi),
  },
  {
    cle: 'deja-statue', groupe: 'Avant et pendant le circuit', titre: 'Valideur ayant déjà statué',
    illustre: 'Moussa a approuvé : sa situation rappelle sa décision et montre l’étape en cours, sans l’inviter à agir.',
    entete: { reference: 'DEM-236', titre: 'Licences de comptabilité', etat: 'En attente', ton: 'attention', icone: 'attente', resume: ['Fatou Sow', 'Abidjan', '1 140 000 FCFA', 'Besoin le 31 janvier 2027'] },
    personas: [MOUSSA],
    actions: () => [],
    suivi: (moi) => CAS[1].suivi(moi),
  },
  {
    cle: 'parallele', groupe: 'Circuits complexes', titre: 'Étapes parallèles, accord de tous',
    illustre: 'Les étapes actives sont montrées ensemble, avec les accords obtenus, ceux attendus, la règle et la condition de passage ; pas de séquence artificielle.',
    entete: { reference: 'DEM-219', titre: 'Progiciel de gestion du courrier', etat: 'En attente', ton: 'attention', icone: 'attente', resume: ['Fatou Sow', 'Dakar', '18 500 000 FCFA', 'Besoin le 1er mars 2027'] },
    personas: [OUMAR, p('Cheikh Diagne', 'Juriste'), FATOU],
    actions: (moi) => decider(moi, ['Cheikh Diagne', 'Koffi Mensah']),
    suivi: (moi) => {
      const ouv = t(4, 9, 0); const a1 = accord(t(2, 14, 32), 'Mariam Traoré', 'Contrôle budgétaire');
      const c = circuit({ libelle: 'Validation d’un investissement', lineaire: false, ouvertLe: ouv, elements: [
        { parallele: true, cle: 'g1', regle: 'Accord de tous requis', passage: 'Ensuite : Direction, quand les trois accords sont obtenus. Un seul refus clôt le circuit.', etapes: [
          e(BUDGET, { statut: 'approuvee', decideur: 'Mariam Traoré', le: a1.quand, evenement: a1.id }),
          e({ cle: 'juridique', libelle: 'Avis juridique', responsable: 'Service juridique' }, { statut: 'attente', designes: ['Cheikh Diagne'], depuis: ouv, echeance: plus(ouv, 5) }),
          e({ cle: 'dsi', libelle: 'Avis informatique', responsable: 'Direction des systèmes d’information' }, { statut: 'attente', designes: ['Koffi Mensah'], depuis: ouv, echeance: plus(ouv, 5) }),
        ] },
        e({ ...DIRECTION, condition: undefined }, { statut: 'avenir' }),
      ] });
      return avecSituation(moi, c, [], [creation(9), soumission(4), a1], { etatLibelle: 'En attente', demandeur });
    },
  },
  {
    cle: 'quorum', groupe: 'Circuits complexes', titre: 'Groupe, un seul accord suffit ; deux tâches pour moi',
    illustre: 'Une étape confiée à un groupe affiche sa règle (un seul accord) ; la même personne attendue sur deux étapes voit ses deux tâches dans la situation.',
    entete: { reference: 'DEM-207', titre: 'Véhicule de liaison', etat: 'En attente', ton: 'attention', icone: 'attente', resume: ['Aïssatou Ba', 'Bamako', '14 200 000 FCFA'] },
    personas: [MOUSSA, OUMAR],
    actions: (moi) => decider(moi, ['Moussa Ndiaye']),
    suivi: (moi) => {
      const ouv = t(1, 16, 10);
      const c = circuit({ libelle: 'Validation d’un véhicule', lineaire: false, ouvertLe: ouv, ouvertPar: 'Aïssatou Ba', elements: [
        { parallele: true, cle: 'g1', regle: 'Un seul accord suffit', passage: 'Le premier accord franchit le circuit ; les autres étapes deviennent « Non requise ».', etapes: [
          e({ cle: 'comite', libelle: 'Comité des achats', responsable: 'Comité des achats (3 membres)' }, { statut: 'attente', designes: ['Moussa Ndiaye', 'Oumar Fall', 'Ibrahima Sarr'], depuis: ouv, regle: 'Un seul accord suffit parmi les 3 membres', echeance: plus(ouv, 2) }),
          e({ cle: 'interim', libelle: 'Chef de service (intérim)', responsable: 'Chef de service par intérim' }, { statut: 'attente', designes: ['Moussa Ndiaye'], depuis: ouv, echeance: plus(ouv, 2) }),
        ] },
      ] });
      return avecSituation(moi, c, [], [creation(3, 'Aïssatou Ba'), { ...soumission(1, 1, 'Aïssatou Ba'), quand: ouv }], { etatLibelle: 'En attente', demandeur: 'Aïssatou Ba' });
    },
  },
  {
    cle: 'delegation', groupe: 'Circuits complexes', titre: 'Délégation et réaffectation',
    illustre: 'Le responsable initial, le délégataire et l’auteur effectif de la décision sont distingués ; la réaffectation est tracée.',
    entete: { reference: 'DEM-198', titre: 'Mobilier de l’accueil', etat: 'En attente', ton: 'attention', icone: 'attente', resume: ['Fatou Sow', 'Lomé', '2 450 000 FCFA'] },
    personas: [FATOU, p('Aïssatou Ba', 'Direction des achats (intérim)')],
    actions: (moi) => decider(moi, ['Aïssatou Ba']),
    suivi: (moi) => {
      const a1 = accord(t(6, 11, 0), 'Moussa Ndiaye', 'Chef de service');
      const d1 = ev(t(5, 17, 0), 'Fatou Ndiaye', 'delegation', 'delegation', 'a délégué ses décisions à Ousmane Ba du 15 au 19 décembre', { nouveau: 'Nouveau : délégation et intérim, chantier 20' });
      const a2 = accord(t(4, 14, 32), 'Ousmane Ba', 'Contrôle budgétaire', { parDelegationDe: 'Fatou Ndiaye' });
      const r1 = ev(t(3, 9, 10), 'Oumar Fall', 'delegation', 'reaffectation', 'a réaffecté l’étape « Direction » d’Ibrahima Sarr à Aïssatou Ba', { resume: 'Motif : congé du titulaire', nouveau: 'Nouveau : réaffectation, chantier 20' });
      const c = circuit({ ouvertLe: t(7, 10, 5), elements: [
        e(CHEF, { statut: 'approuvee', decideur: 'Moussa Ndiaye', le: a1.quand, evenement: a1.id }),
        e({ ...BUDGET, responsable: 'Contrôleur budgétaire du site (titulaire : Fatou Ndiaye)' }, { statut: 'approuvee', decideur: 'Ousmane Ba', parDelegationDe: 'Fatou Ndiaye', le: a2.quand, evenement: a2.id, nouveau: 'Nouveau : délégation, chantier 20' }),
        e({ ...DIRECTION, condition: undefined }, { statut: 'attente', designes: ['Aïssatou Ba'], reaffecteeDe: 'Ibrahima Sarr', depuis: a2.quand, echeance: plus(a2.quand, 3), evenement: r1.id, nouveau: 'Nouveau : réaffectation, chantier 20' }),
      ] });
      return avecSituation(moi, c, [], [creation(8), soumission(7), a1, d1, a2, r1], { etatLibelle: 'En attente', demandeur });
    },
  },
  {
    cle: 'retour', groupe: 'Issues du circuit', titre: 'Retour pour correction, puis nouvelle soumission',
    illustre: 'Le circuit montre le tour en cours ; le tour précédent reste consultable ; le journal garde les deux tours.',
    entete: { reference: 'DEM-004', titre: 'Maintenance des véhicules', etat: 'En attente', ton: 'attention', icone: 'attente', resume: ['Oumar Fall', 'Dakar', '475 000 FCFA'] },
    personas: [MOUSSA, OUMAR, AUDITRICE],
    actions: (moi) => decider(moi, ['Moussa Ndiaye']),
    suivi: (moi) => projeterDemande(DEMANDES[3], moi),
  },
  {
    cle: 'refus', groupe: 'Issues du circuit', titre: 'Refus définitif',
    illustre: 'Le refus définitif et son motif sont en tête ; les étapes non atteintes sont annulées, pas « à venir ».',
    entete: { reference: 'DEM-005', titre: 'Mobilier de la salle de réunion', etat: 'Refusée', ton: 'erreur', icone: 'refusee', resume: ['Awa Diop', 'Bamako', '2 100 000 FCFA'] },
    personas: [p('Awa Diop', 'Demandeuse'), AUDITRICE],
    actions: () => [{ libelle: 'Dupliquer' }],
    suivi: (moi) => {
      const a1 = accord(t(9, 11, 20), 'Moussa Ndiaye', 'Chef de service');
      const r = ev(t(8, 15, 40), 'Mariam Traoré', 'approbation', 'refus', 'a refusé la demande, étape « Contrôle budgétaire »', { resume: 'En attente → Refusée', champs: [['Motif', '', 'Budget du site épuisé pour 2026.']] });
      const c = circuit({ issue: 'refuse', closLe: r.quand, closPar: 'Mariam Traoré', ouvertLe: t(10, 10, 5), ouvertPar: 'Awa Diop', elements: [
        e(CHEF, { statut: 'approuvee', decideur: 'Moussa Ndiaye', le: a1.quand, evenement: a1.id }),
        e(BUDGET, { statut: 'refusee', decideur: 'Mariam Traoré', le: r.quand, commentaire: 'Budget du site épuisé pour 2026.', evenement: r.id }),
        e({ ...DIRECTION, condition: undefined }, { statut: 'annulee', raison: 'Circuit clos par le refus' }),
      ] });
      return avecSituation(moi, c, [], [creation(11, 'Awa Diop'), soumission(10, 1, 'Awa Diop'), a1, r], { etatLibelle: 'Refusée', demandeur: 'Awa Diop' });
    },
  },
  {
    cle: 'approuvee', groupe: 'Issues du circuit', titre: 'Approuvée, puis modifiée après approbation',
    illustre: 'Le résultat final et sa date sont en tête ; une décision qui porte sur une version antérieure le dit.',
    entete: { reference: 'DEM-002', titre: 'Fournitures de bureau', etat: 'Validée', ton: 'succes', icone: 'validee', resume: ['Moussa Ndiaye', 'Dakar', '350 000 FCFA'] },
    personas: [OUMAR, AUDITRICE],
    actions: (moi) => (moi.nom === 'Oumar Fall' ? [{ libelle: 'Commander', principale: true }] : []),
    suivi: (moi) => {
      const a1 = accord(t(12, 11, 20), 'Ibrahima Sarr', 'Chef de service');
      const a2 = accord(t(11, 9, 5), 'Mariam Traoré', 'Contrôle budgétaire');
      const fin = ev(t(11, 9, 5), 'Mariam Traoré', 'cycle', 'transition', 'a donné le dernier accord : circuit approuvé', { resume: 'En attente → Validée' });
      const m = ev(t(2, 16, 12), 'Oumar Fall', 'modification', 'modification', 'a modifié 2 champs après approbation', { champs: [['Fournisseur pressenti', 'Bureau Plus', 'Djoliba Fournitures'], ['Date du besoin', '05/01/2027', '12/01/2027']], masques: 1, resume: 'Version 3 → 4', nouveau: 'Nouveau : modifications de champs, journal des mutations (DA-05)' });
      const c = circuit({ issue: 'approuve', closLe: a2.quand, closPar: 'Mariam Traoré', ouvertLe: t(13, 10, 5), ouvertPar: 'Moussa Ndiaye', elements: [
        e(CHEF, { statut: 'approuvee', decideur: 'Ibrahima Sarr', le: a1.quand, evenement: a1.id, surVersion: 3, nouveau: 'Nouveau : version du dossier au moment de la décision (écart E9)' }),
        e(BUDGET, { statut: 'approuvee', decideur: 'Mariam Traoré', le: a2.quand, evenement: a2.id, surVersion: 3, nouveau: 'Nouveau : version du dossier au moment de la décision (écart E9)' }),
        e(DIRECTION, { statut: 'ignoree', raison: 'Non requise : montant inférieur à 1 000 000 FCFA (condition évaluée à l’ouverture)' }),
      ] });
      return avecSituation(moi, c, [], [creation(14, 'Moussa Ndiaye'), soumission(13, 1, 'Moussa Ndiaye'), a1, a2, fin, m], { etatLibelle: 'Validée', demandeur: 'Moussa Ndiaye' }, (s) => s.details.push('modifiée depuis le 16 décembre (version 4)'));
    },
  },
  {
    cle: 'auto', groupe: 'Issues du circuit', titre: 'Approbation automatique et étape ignorée',
    illustre: 'Le système est identifié comme auteur ; une étape écartée par sa condition est « Non requise », avec sa raison.',
    entete: { reference: 'DEM-231', titre: 'Cartouches d’encre', etat: 'Validée', ton: 'succes', icone: 'validee', resume: ['Fatou Sow', 'Niamey', '138 500 FCFA'] },
    personas: [FATOU],
    actions: () => [],
    suivi: (moi) => {
      const a1 = accord(t(1, 11, 0), 'Moussa Ndiaye', 'Chef de service');
      const s1 = ev(t(1, 11, 0), 'Système', 'systeme', 'auto', 'a franchi l’étape « Contrôle budgétaire »', { resume: 'Réaction à l’événement « Crédit réservé » du module Budget' });
      const s2 = ev(t(1, 11, 0), 'Système', 'systeme', 'auto', 'a passé l’étape « Direction » : non requise', { resume: 'Condition « montant supérieur à 1 000 000 FCFA » fausse' });
      const fin = ev(t(1, 11, 0), 'Système', 'cycle', 'transition', 'a clos le circuit : approuvé', { resume: 'En attente → Validée' });
      const c = circuit({ issue: 'approuve', closLe: t(1, 11, 0), closPar: 'Système', ouvertLe: t(2, 10, 5), elements: [
        e(CHEF, { statut: 'approuvee', decideur: 'Moussa Ndiaye', le: a1.quand, evenement: a1.id }),
        e(BUDGET, { statut: 'auto', le: s1.quand, raison: 'Franchie par le système : réaction à l’événement « Crédit réservé » du module Budget', evenement: s1.id }),
        e(DIRECTION, { statut: 'ignoree', raison: 'Non requise : montant inférieur à 1 000 000 FCFA', evenement: s2.id }),
      ] });
      return avecSituation(moi, c, [], [creation(3), soumission(2), a1, s1, s2, fin], { etatLibelle: 'Validée', demandeur });
    },
  },
  {
    cle: 'bloquee', groupe: 'Blocages', titre: 'Aucun responsable disponible, échéance dépassée',
    illustre: 'La nature du blocage et les actions encore autorisées sont dites ; l’escalade prévue par le modèle est visible.',
    entete: { reference: 'DEM-214', titre: 'Climatiseurs de la salle serveur', etat: 'En attente', ton: 'attention', icone: 'attente', resume: ['Fatou Sow', 'Bamako', '3 900 000 FCFA'] },
    personas: [FATOU, OUMAR],
    actions: (moi) => (moi.nom === demandeur ? [{ libelle: 'Retirer la demande' }] : []),
    suivi: (moi) => {
      const a1 = accord(t(6, 11, 20), 'Moussa Ndiaye', 'Chef de service');
      const c = circuit({ ouvertLe: t(7, 10, 5), elements: [
        e(CHEF, { statut: 'approuvee', decideur: 'Moussa Ndiaye', le: a1.quand, evenement: a1.id }),
        e(BUDGET, { statut: 'bloquee', depuis: a1.quand, echeance: plus(a1.quand, 3), enRetard: true, raison: 'Aucune personne n’a le rôle « Contrôleur budgétaire » pour le site de Bamako', regle: 'Escalade prévue après 3 jours vers la Direction financière' }),
        e({ ...DIRECTION, condition: undefined }, { statut: 'avenir' }),
      ] });
      return avecSituation(moi, c, [], [creation(9), soumission(7), a1, ev(t(3, 11, 20), 'Système', 'systeme', 'escalade', 'a escaladé l’étape « Contrôle budgétaire » vers la Direction financière', { resume: 'Aucun membre trouvé : l’étape reste bloquée', nouveau: 'Nouveau : relances et escalades non écrites à l’historique aujourd’hui (écart E7)' })],
        { etatLibelle: 'En attente', demandeur, blocage: { raison: '', actions: moi.nom === demandeur ? 'Vous pouvez retirer la demande. Le gestionnaire des achats a été prévenu.' : 'Attribuez le rôle « Contrôleur budgétaire » pour Bamako dans l’annuaire : l’étape reprendra seule.' } });
    },
  },
  {
    cle: 'annulee', groupe: 'Blocages', titre: 'Annulée pendant le circuit',
    illustre: 'Le retrait du demandeur annule le circuit ; les étapes non décidées sont neutralisées, les décisions prises restent.',
    entete: { reference: 'DEM-203', titre: 'Ordinateurs portables', etat: 'Brouillon', ton: 'neutre', icone: 'brouillon', resume: ['Fatou Sow', 'Dakar', '2 760 000 FCFA'] },
    personas: [FATOU],
    actions: () => [{ libelle: 'Soumettre', principale: true }, { libelle: 'Modifier' }],
    suivi: (moi) => {
      const a1 = accord(t(4, 11, 20), 'Moussa Ndiaye', 'Chef de service');
      const r = ev(t(3, 9, 0), 'Fatou Sow', 'cycle', 'annulation', 'a retiré la demande', { resume: 'En attente → Brouillon · circuit du tour 1 annulé' });
      const c = circuit({ issue: 'annule', closLe: r.quand, closPar: 'Fatou Sow', ouvertLe: t(5, 10, 5), elements: [
        e(CHEF, { statut: 'approuvee', decideur: 'Moussa Ndiaye', le: a1.quand, evenement: a1.id }),
        e(BUDGET, { statut: 'annulee', raison: 'Circuit annulé par le retrait de la demande' }),
        e({ ...DIRECTION, condition: undefined }, { statut: 'annulee', raison: 'Circuit annulé par le retrait de la demande' }),
      ] });
      // Revenue en brouillon : la situation est celle d'un brouillon ; le tour annulé reste consultable dans le circuit.
      const s = avecSituation(moi, null, [], [], { etatLibelle: 'Brouillon', demandeur, manquants: ['Tout est prêt : vous pouvez soumettre de nouveau'] });
      return { ...s, circuit: c, journal: [creation(6), soumission(5), a1, r] };
    },
  },
  {
    cle: 'modifie', groupe: 'Blocages', titre: 'Circuit modifié en cours d’exécution',
    illustre: 'Le circuit affiché est celui de l’instance ; l’étape ajoutée et la décision invalidée sont tracées, jamais reconstruites depuis la définition actuelle.',
    entete: { reference: 'DEM-188', titre: 'Pare-feu du siège', etat: 'En attente', ton: 'attention', icone: 'attente', resume: ['Fatou Sow', 'Dakar', '6 300 000 FCFA'] },
    personas: [FATOU, AUDITRICE],
    actions: (moi) => decider(moi, ['Koffi Mensah']),
    suivi: (moi) => {
      const a1 = accord(t(8, 11, 20), 'Moussa Ndiaye', 'Chef de service');
      const a2 = accord(t(7, 10, 0), 'Mariam Traoré', 'Contrôle budgétaire');
      const m = ev(t(3, 7, 0), 'Système', 'systeme', 'circuit', 'a appliqué la mise à jour 1.4 de l’application au circuit en cours', { resume: 'Étape « Visa sécurité » ajoutée avant « Direction » ; l’accord du contrôle budgétaire est à redonner (montant > 5 000 000 FCFA)', nouveau: 'Nouveau : modification d’un circuit ouvert, chantier 8 (migration des données)' });
      const c = circuit({ ouvertLe: t(9, 10, 5), lineaire: true, note: 'Circuit modifié le 15 décembre par la mise à jour 1.4 : une étape ajoutée, une décision à redonner.', nouveau: 'Nouveau : chantier 8', elements: [
        e(CHEF, { statut: 'approuvee', decideur: 'Moussa Ndiaye', le: a1.quand, evenement: a1.id }),
        e(BUDGET, { statut: 'approuvee', decideur: 'Mariam Traoré', le: a2.quand, evenement: a2.id, invalidee: 'Accord donné sous l’ancienne règle ; la mise à jour 1.4 demande un nouvel accord au-delà de 5 000 000 FCFA' }),
        e({ cle: 'budget2', libelle: 'Contrôle budgétaire (nouvel accord)', responsable: 'Contrôleur budgétaire du site' }, { statut: 'approuvee', decideur: 'Mariam Traoré', le: t(2, 9, 40) }),
        e({ cle: 'securite', libelle: 'Visa sécurité', responsable: 'Responsable de la sécurité des systèmes' }, { statut: 'attente', designes: ['Koffi Mensah'], depuis: t(2, 9, 40), echeance: plus(t(2, 9, 40), 3), ajoutee: 'Ajoutée le 15 décembre par la mise à jour 1.4 de l’application' }),
        e({ ...DIRECTION, condition: undefined }, { statut: 'avenir' }),
      ] });
      return avecSituation(moi, c, [], [creation(10), soumission(9), a1, a2, m, accord(t(2, 9, 40), 'Mariam Traoré', 'Contrôle budgétaire (nouvel accord)')], { etatLibelle: 'En attente', demandeur });
    },
  },
  {
    cle: 'sans-circuit', groupe: 'Sans circuit', titre: 'Objet sans circuit d’approbation',
    illustre: 'Aucun composant d’approbation vide : seulement l’état (s’il existe), les actions et l’historique.',
    entete: { reference: 'REC-042', titre: 'Réception · Onduleurs (DEM-012)', etat: 'Réceptionnée', ton: 'succes', icone: 'receptionnee', resume: ['Oumar Fall', 'Dakar', '2 275 000 FCFA'] },
    personas: [OUMAR],
    actions: () => [{ libelle: 'Clore la réception', principale: true }],
    suivi: () => ({ situation: null, circuit: null, precedents: [], journal: [
      ev(t(5, 9, 0), 'Oumar Fall', 'cycle', 'creation', 'a créé la réception', { resume: 'État : En cours' }),
      ev(t(5, 9, 5), 'Oumar Fall', 'modification', 'lignes', 'a modifié 2 lignes', { lignes: [{ op: 'modif', texte: 'Onduleur 1 500 VA · reçus 4 → 5' }, { op: 'ajout', texte: 'Batterie de rechange · reçue 1' }], nouveau: 'Nouveau : modifications de lignes, journal des mutations (DA-05)' }),
      ev(t(4, 15, 30), 'Oumar Fall', 'cycle', 'transition', 'a fait « Réceptionner »', { resume: 'En cours → Réceptionnée' }),
      ev(t(4, 15, 30), 'Système', 'systeme', 'document', 'a produit le bon de réception', { resume: 'Document définitif, code de vérification 7K2Q-9MXD-41PB' }),
    ] }),
  },
];
