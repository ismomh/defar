// Suivi d'un dossier : trois projections d'une même réalité, sans donnée persistée en plus.
//   Situation  (WorkflowSummary)  : où en est le dossier, qui doit agir, depuis quand ; calculée pour la personne connectée.
//   Circuit    (ApprovalFlow)     : étapes passées, présentes et à venir du circuit applicable ; tours précédents.
//   Journal    (ActivityTimeline) : ce qui s'est réellement passé, jamais une étape à venir.
// Dans le runtime, le circuit courant vient de `_approval`, les tours clos et le journal de `_history` ;
// voir docs/design/ux-rt/conception-suivi-approbations.md (sections 4 et 7).
import { AUJOURDHUI, CIRCUIT, type Persona } from './donnees';
import * as f from './format';

export type StatutEtape =
  | 'approuvee' | 'attente' | 'avenir' | 'refusee' | 'retour' | 'ignoree'
  | 'annulee' | 'bloquee' | 'auto' | 'conditionnelle';

export interface EtapeSuivi {
  cle: string;
  libelle: string;
  statut: StatutEtape;
  responsable: string;          // rôle, groupe ou règle, en clair
  designes?: string[];          // personnes attendues (étape en attente)
  decideur?: string;            // auteur effectif de la décision
  parDelegationDe?: string;     // responsable initial quand un délégataire a décidé
  reaffecteeDe?: string;        // responsable initial quand l'étape a été réaffectée
  le?: Date;                    // date de la décision
  depuis?: Date;                // début de l'attente
  echeance?: Date;
  enRetard?: boolean;
  commentaire?: string;         // motif ou commentaire de décision
  condition?: string;           // condition d'applicabilité, en phrase
  raison?: string;              // pourquoi ignorée, annulée, bloquée, automatique
  regle?: string;               // règle de décision propre à l'étape (groupe)
  surVersion?: number;          // la décision porte sur une version antérieure du dossier
  ajoutee?: string;             // étape ajoutée en cours de circuit
  invalidee?: string;           // décision invalidée par une modification du circuit
  evenement?: string;           // entrée correspondante du journal
  nouveau?: string;             // repère « nouveau » : le runtime ne le sait pas encore
}

export interface GroupeParallele {
  parallele: true;
  cle: string;
  regle: string;                // « Accord de tous », « Un seul accord suffit »
  passage: string;              // condition de passage à la suite
  etapes: EtapeSuivi[];
}
export type ElementCircuit = EtapeSuivi | GroupeParallele;
export const estGroupe = (e: ElementCircuit): e is GroupeParallele => (e as any).parallele === true;

export interface CircuitSuivi {
  cle: string;
  libelle: string;
  tour: number;
  ouvertLe: Date;
  ouvertPar?: string;
  issue?: 'approuve' | 'refuse' | 'retour' | 'annule';
  closLe?: Date;
  closPar?: string;
  elements: ElementCircuit[];
  lineaire: boolean;            // une progression « n sur N » n'a de sens que si le circuit est une séquence sans condition en suspens
  prevu?: boolean;              // circuit pas encore démarré : aperçu prévisionnel
  note?: string;                // remarque (circuit modifié en cours…)
  nouveau?: string;
}

export type Categorie = 'cycle' | 'approbation' | 'modification' | 'systeme' | 'delegation' | 'commentaire';
export type TypeEvenement =
  | 'creation' | 'soumission' | 'approbation' | 'refus' | 'retour' | 'transition' | 'modification' | 'lignes'
  | 'annulation' | 'delegation' | 'reaffectation' | 'circuit' | 'auto' | 'relance' | 'escalade' | 'piece' | 'commentaire' | 'document';

export interface EvenementSuivi {
  id: string;
  quand: Date;
  qui: string;                  // auteur effectif ; « Système » pour un traitement automatique
  parDelegationDe?: string;
  categorie: Categorie;
  type: TypeEvenement;
  titre: string;                // phrase sans l'auteur : « a approuvé l'étape « Chef de service » »
  resume?: string;
  champs?: [string, string, string][];                         // champ, ancienne valeur, nouvelle valeur
  lignes?: { op: 'ajout' | 'retrait' | 'modif'; texte: string }[];
  masques?: number;             // valeurs que la personne n'a pas le droit de lire (omises, comptées)
  tour?: number;
  reconstitue?: boolean;        // entrée reconstituée par une migration (source « reconstitue »)
  nouveau?: string;
}

export type Ton = 'attendu' | 'info' | 'succes' | 'erreur' | 'retour' | 'bloque' | 'neutre' | 'brouillon';
export interface Situation {
  ton: Ton;
  titre: string;
  details: string[];            // éléments secondaires, séparés par « · »
  motif?: { libelle: string; texte: string; par?: string };
  aFaire?: string[];
  attente?: { depuis: Date; echeance?: Date; enRetard?: boolean };
  progression?: { faites: number; total: number };
  taches?: string[];            // plusieurs tâches actives pour la personne
  actionsAutorisees?: string;   // en cas de blocage
}

export interface Suivi {
  situation: Situation | null;
  circuit: CircuitSuivi | null;
  precedents: CircuitSuivi[];   // tours clos, du plus récent au plus ancien
  journal: EvenementSuivi[];    // du plus ancien au plus récent (ordre d'écriture), affiché à l'envers
  sansCycleDeVie?: boolean;
}

// ---------------------------------------------------------------- outils

export const etapesDe = (c: CircuitSuivi): EtapeSuivi[] => c.elements.flatMap((e) => (estGroupe(e) ? e.etapes : [e]));
const jour = 86400000;
export function duree(depuis: Date, a: Date = AUJOURDHUI) {
  const ms = a.getTime() - depuis.getTime();
  if (ms < 3600000) return `${Math.max(1, Math.round(ms / 60000))} min`;
  if (ms < jour) return f.pluriel(Math.round(ms / 3600000), ['heure', 'heures']);
  return f.pluriel(Math.floor(ms / jour), ['jour', 'jours']);
}
export const dateCourte = (d: Date) => {
  const j = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  return d.getFullYear() !== 2026 ? `${j} ${d.getFullYear()}` : j;
};
export const de = (nom: string) => (/^[aeiouyàâäéèêëîïôöûüœæh]/i.test(nom) ? `d’${nom}` : `de ${nom}`);
const listeNoms = (n: string[]) => (n.length <= 1 ? n[0] ?? '' : `${n.slice(0, -1).join(', ')} et ${n[n.length - 1]}`);

// ---------------------------------------------------------------- Situation, calculée pour la personne connectée

export interface Contexte {
  etatLibelle: string;
  demandeur: string;
  manquants?: string[];         // brouillon : ce qui manque pour soumettre
  blocage?: { raison: string; actions: string };
}

export function calculerSituation(circuit: CircuitSuivi | null, moi: Persona, ctx: Contexte): Situation | null {
  const mienne = ctx.demandeur === moi.nom;
  if (!circuit || circuit.prevu) {
    if (ctx.etatLibelle !== 'Brouillon') return null;
    const suite = circuit ? etapesDe(circuit).filter((e) => e.statut !== 'ignoree').map((e) => e.libelle) : [];
    return {
      ton: 'brouillon',
      titre: mienne ? 'Brouillon : pas encore soumise' : `Brouillon de ${ctx.demandeur}`,
      details: suite.length ? [`Après soumission : ${suite.join(', puis ')}`] : [],
      aFaire: mienne && ctx.manquants?.length ? ctx.manquants : undefined,
    };
  }
  const etapes = etapesDe(circuit);
  const decide = (e: EtapeSuivi) => ['approuvee', 'auto', 'ignoree'].includes(e.statut) && !e.invalidee;
  const progression = circuit.lineaire ? { faites: etapes.filter(decide).length, total: etapes.length } : undefined;
  if (circuit.issue === 'approuve') {
    const derniere = [...etapes].reverse().find((e) => e.decideur);
    return { ton: 'succes', titre: `Approuvée le ${dateCourte(circuit.closLe!)}`, details: [derniere ? `Dernier accord : ${derniere.decideur}, « ${derniere.libelle} »` : 'Toutes les étapes sont franchies', `état : ${ctx.etatLibelle}`] };
  }
  if (circuit.issue === 'refuse' || circuit.issue === 'retour') {
    const e = etapes.find((x) => x.statut === 'refusee' || x.statut === 'retour');
    const retour = circuit.issue === 'retour';
    return {
      ton: retour ? 'retour' : 'erreur',
      titre: retour ? `Retournée pour correction le ${dateCourte(circuit.closLe!)}` : `Refusée le ${dateCourte(circuit.closLe!)}`,
      details: [e ? `par ${e.decideur}, étape « ${e.libelle} »` : `par ${circuit.closPar}`, retour ? 'le circuit reprendra à la nouvelle soumission' : 'décision définitive'],
      motif: e?.commentaire ? { libelle: retour ? 'Corrections demandées' : 'Motif du refus', texte: e.commentaire, par: e.decideur } : undefined,
      aFaire: retour && mienne ? ['Corrigez la demande', 'Soumettez-la de nouveau'] : undefined,
    };
  }
  if (circuit.issue === 'annule') {
    return { ton: 'neutre', titre: `Circuit annulé le ${dateCourte(circuit.closLe!)}`, details: [`par ${circuit.closPar}`, `état : ${ctx.etatLibelle}`] };
  }
  const actives = etapes.filter((e) => e.statut === 'attente' || e.statut === 'bloquee');
  const miennes = actives.filter((e) => e.statut === 'attente' && e.designes?.includes(moi.nom));
  const plusAncienne = actives.map((e) => e.depuis).filter(Boolean).sort((a, b) => +a! - +b!)[0];
  const echeance = actives.map((e) => e.echeance).filter(Boolean).sort((a, b) => +a! - +b!)[0];
  const enRetard = actives.some((e) => e.enRetard);
  const attente = plusAncienne ? { depuis: plusAncienne, echeance, enRetard } : undefined;
  if (miennes.length) {
    const depuis = miennes[0].depuis;
    return {
      ton: 'attendu',
      titre: miennes.length > 1 ? `Votre décision est attendue sur ${miennes.length} étapes` : 'Votre décision est attendue',
      details: [miennes.length > 1 ? miennes.map((e) => `« ${e.libelle} »`).join(' et ') : `Étape « ${miennes[0].libelle} »`, `demandée par ${ctx.demandeur}`],
      attente: depuis ? { depuis, echeance: miennes[0].echeance, enRetard: miennes[0].enRetard } : undefined,
      progression,
      taches: miennes.length > 1 ? miennes.map((e) => e.libelle) : undefined,
    };
  }
  const bloquee = actives.find((e) => e.statut === 'bloquee');
  if (bloquee) {
    return {
      ton: 'bloque',
      titre: `Bloquée à l'étape « ${bloquee.libelle} »`,
      details: [bloquee.raison ?? ctx.blocage?.raison ?? 'aucun responsable ne peut décider'],
      attente, progression,
      actionsAutorisees: ctx.blocage?.actions,
    };
  }
  const deja = etapes.find((e) => e.decideur === moi.nom && e.statut === 'approuvee');
  const qui = [...new Set(actives.flatMap((e) => e.designes ?? []))];
  const groupe = circuit.elements.find((e) => estGroupe(e) && e.etapes.some((x) => x.statut === 'attente')) as GroupeParallele | undefined;
  const titre = groupe
    ? `En attente de ${f.pluriel(actives.length, ['décision', 'décisions'])} en parallèle`
    : qui.length === 1 ? `En attente ${de(qui[0])}` : qui.length > 1 ? `En attente de l'un de : ${listeNoms(qui)}` : 'En attente de décision';
  const details = [
    groupe ? `${listeNoms(actives.map((e) => `« ${e.libelle} »`))} · ${groupe.regle.toLowerCase()}` : `Étape « ${actives[0]?.libelle} »${actives[0]?.responsable && qui.length !== 1 ? `, ${actives[0].responsable}` : ''}`,
  ];
  if (deja) details.unshift(`Vous avez approuvé le ${dateCourte(deja.le!)}`);
  return { ton: 'info', titre, details, attente, progression };
}

// ---------------------------------------------------------------- projection des demandes de la maquette

const ECHEANCE_JOURS = 3; // délai de chaque étape du circuit de démonstration (timeout P3D)

export function projeterDemande(d: any, moi: Persona): Suivi {
  const journal: EvenementSuivi[] = [];
  const tours: CircuitSuivi[] = [];
  let courant: CircuitSuivi | null = null;
  let rang = 0;
  const nouveauTour = (quand: Date, qui: string) => {
    rang += 1;
    courant = {
      cle: 'validation', libelle: 'Validation d’une demande d’achat', tour: rang, ouvertLe: quand, ouvertPar: qui, lineaire: true,
      elements: CIRCUIT.map((c, i) => ({ cle: 'e' + i, libelle: c.etape, responsable: i === 0 ? 'Chef de service du demandeur' : i === 1 ? 'Contrôleur budgétaire' : 'Direction des achats', designes: i === 0 ? [c.qui] : undefined, statut: i === 0 ? 'attente' : 'avenir', depuis: i === 0 ? quand : undefined } as EtapeSuivi)),
    };
    tours.push(courant);
  };
  const etapeCourante = (): EtapeSuivi | undefined => (courant ? etapesDe(courant).find((e) => e.statut === 'attente') : undefined);
  const clore = (issue: CircuitSuivi['issue'], quand: Date, qui: string) => {
    if (!courant) return;
    courant.issue = issue; courant.closLe = quand; courant.closPar = qui;
    for (const e of etapesDe(courant)) if (e.statut === 'attente' || e.statut === 'avenir') e.statut = issue === 'approuve' ? 'ignoree' : 'annulee';
    courant = null;
  };
  d._historique.forEach((h: any, i: number) => {
    const id = `${d.id}-h${i}`;
    const [verbe, complement] = h.action.split(' · ');
    const base = { id, quand: h.quand, qui: h.qui, tour: rang || undefined } as EvenementSuivi;
    if (verbe === 'Créer') journal.push({ ...base, categorie: 'cycle', type: 'creation', titre: 'a créé la demande', resume: 'État : Brouillon' });
    else if (verbe === 'Soumettre') {
      nouveauTour(h.quand, h.qui);
      journal.push({ ...base, tour: rang, categorie: 'cycle', type: 'soumission', titre: rang > 1 ? 'a soumis de nouveau la demande' : 'a soumis la demande', resume: `${h.de} → ${h.vers} · ouvre le tour ${rang} du circuit` });
    } else if (verbe === 'Approuver') {
      const e = etapeCourante();
      if (e) {
        Object.assign(e, { statut: 'approuvee', decideur: h.qui, le: h.quand, evenement: id });
        const suivante = etapesDe(courant!).find((x) => x.statut === 'avenir');
        if (suivante) Object.assign(suivante, { statut: 'attente', depuis: h.quand, designes: [CIRCUIT[Number(suivante.cle.slice(1))].qui] });
      }
      journal.push({ ...base, categorie: 'approbation', type: 'approbation', titre: `a approuvé l’étape « ${complement ?? e?.libelle} »` });
    } else if (verbe === 'Refuser') {
      const e = etapeCourante();
      if (e) Object.assign(e, { statut: 'refusee', decideur: h.qui, le: h.quand, commentaire: h.motif, evenement: id });
      journal.push({ ...base, categorie: 'approbation', type: 'refus', titre: `a refusé la demande, étape « ${complement ?? e?.libelle} »`, resume: `${h.de} → ${h.vers}`, champs: h.motif ? [['Motif', '', h.motif]] : undefined });
      clore('refuse', h.quand, h.qui);
    } else if (verbe === 'Retourner') {
      const e = etapeCourante();
      if (e) Object.assign(e, { statut: 'retour', decideur: h.qui, le: h.quand, commentaire: h.motif, evenement: id });
      journal.push({ ...base, categorie: 'approbation', type: 'retour', titre: `a retourné la demande pour correction, étape « ${complement ?? e?.libelle} »`, resume: `${h.de} → ${h.vers}`, champs: h.motif ? [['Corrections demandées', '', h.motif]] : undefined });
      clore('retour', h.quand, h.qui);
    } else if (verbe === 'Relancer') {
      journal.push({ ...base, categorie: 'systeme', type: 'relance', titre: `a relancé ${h.vers ?? 'le responsable'} : échéance de l’étape « ${complement} » dépassée`, nouveau: 'Nouveau : les relances et escalades ne sont pas écrites à l’historique aujourd’hui (écart E7)' });
    } else if (verbe === 'Joindre') {
      journal.push({ ...base, categorie: 'modification', type: 'piece', titre: `a joint « ${complement} »`, nouveau: 'Nouveau : le journal des modifications vient du journal probant des mutations (DA-05)' });
    } else if (verbe === 'Valider') {
      clore('approuve', h.quand, h.qui);
      journal.push({ ...base, categorie: 'cycle', type: 'transition', titre: 'a donné le dernier accord : circuit approuvé', resume: `${h.de} → ${h.vers}` });
    } else if (verbe === 'Retirer') {
      clore('annule', h.quand, h.qui);
      journal.push({ ...base, categorie: 'cycle', type: 'annulation', titre: 'a retiré la demande', resume: `${h.de} → ${h.vers} · circuit du tour ${rang} annulé` });
    } else if (verbe === 'Modifier') {
      const n = h.champs?.length ?? 0; const nl = h.lignes?.length ?? 0;
      const parties = [n ? f.pluriel(n, ['champ', 'champs']) : '', nl ? f.pluriel(nl, ['ligne', 'lignes']) : ''].filter(Boolean);
      journal.push({ ...base, categorie: 'modification', type: !n && nl ? 'lignes' : 'modification', titre: parties.length ? `a modifié ${parties.join(' et ')}` : 'a modifié la demande', resume: complement, champs: h.champs, lignes: h.lignes, nouveau: 'Nouveau : le journal des modifications de champs vient du journal probant des mutations (DA-05), pas encore réalisé' });
    } else journal.push({ ...base, categorie: 'cycle', type: 'transition', titre: `a fait « ${verbe} »`, resume: h.de ? `${h.de} → ${h.vers}` : undefined });
  });
  // Échéances de l'étape en attente (délai du modèle, servi aujourd'hui aux seules tâches : écart E3).
  const ouvert = tours.find((t) => !t.issue);
  if (ouvert) for (const e of etapesDe(ouvert)) if (e.statut === 'attente' && e.depuis) {
    e.echeance = new Date(e.depuis.getTime() + ECHEANCE_JOURS * jour);
    e.enRetard = AUJOURDHUI > e.echeance;
  }
  const circuit = d.etat === 'brouillon' ? null : tours[tours.length - 1] ?? null;
  const precedents = tours.filter((t) => t !== circuit).reverse();
  const prevu: CircuitSuivi | null = d.etat === 'brouillon' ? {
    cle: 'validation', libelle: 'Validation d’une demande d’achat', tour: rang + 1, ouvertLe: AUJOURDHUI, lineaire: true, prevu: true,
    elements: CIRCUIT.map((c, i) => ({ cle: 'e' + i, libelle: c.etape, responsable: i === 0 ? 'Chef de service du demandeur' : i === 1 ? 'Contrôleur budgétaire' : 'Direction des achats', statut: 'avenir' } as EtapeSuivi)),
  } : null;
  const manquants = d.etat === 'brouillon' ? [!d.dateBesoin && 'la date du besoin', !(d.lignes?.length) && 'au moins une ligne', d.montant > 1000000 && !d.justification && 'une justification (montant supérieur à 1 000 000 FCFA)'].filter(Boolean) as string[] : [];
  const etats: Record<string, string> = { brouillon: 'Brouillon', attente: 'En attente', validee: 'Validée', refusee: 'Refusée', commandee: 'Commandée', receptionnee: 'Réceptionnée' };
  return {
    situation: calculerSituation(circuit ?? prevu, moi, { etatLibelle: etats[d.etat], demandeur: d.demandeur, manquants: manquants.length ? manquants.map((m) => `Ajoutez ${m}`) : ['Tout est prêt : vous pouvez soumettre'] }),
    circuit: circuit ?? prevu,
    precedents,
    journal,
  };
}

// Entité sans cycle de vie (fournisseur) : aucun composant d'approbation, seulement le journal s'il existe.
export function projeterSimple(r: any): Suivi {
  return {
    situation: null, circuit: null, precedents: [], sansCycleDeVie: true,
    journal: (r._historique ?? []).map((h: any, i: number) => ({ id: `${r.id}-h${i}`, quand: h.quand, qui: h.qui, categorie: h.champs ? 'modification' : 'cycle', type: h.champs ? 'modification' : 'creation', titre: h.champs ? `a modifié ${f.pluriel(h.champs.length, ['champ', 'champs'])}` : h.action.toLowerCase().startsWith('référencer') ? 'a référencé le fournisseur' : `a fait « ${h.action} »`, champs: h.champs, nouveau: 'Nouveau : une entité sans cycle de vie n’a pas d’historique dans le runtime ; il viendrait du journal des mutations (DA-05)' })),
  };
}

// Différence de champs, pour l'entrée synthétique « a modifié n champs ».
export function difference(avant: any, apres: any, libelles: Record<string, string>, rendre: (cle: string, v: any) => string): [string, string, string][] {
  return Object.keys(libelles).flatMap((cle) => {
    const a = rendre(cle, avant[cle]); const b = rendre(cle, apres[cle]);
    return a === b ? [] : [[libelles[cle], a || '—', b || '—'] as [string, string, string]];
  });
}

// Changements d'une modification enregistrée : champs (avant, après) et lignes, pour une entrée synthétique du journal.
const LIBELLES_DEMANDE: Record<string, string> = { objet: 'Objet', categorie: 'Catégorie', site: 'Site', dateBesoin: 'Date du besoin', urgente: 'Urgente', fournisseur: 'Fournisseur pressenti', justification: 'Justification' };
const rendreValeur = (_c: string, v: any) => (v === undefined || v === null || v === '' ? '' : v instanceof Date || (v && typeof v.toDate === 'function') ? f.date(v instanceof Date ? v : v.toDate()) : typeof v === 'boolean' ? (v ? 'Oui' : 'Non') : String(v));
export function changementsDe(avant: any, apres: any) {
  const champs = difference(avant, apres, LIBELLES_DEMANDE, rendreValeur);
  const a: any[] = avant.lignes ?? []; const b: any[] = apres.lignes ?? [];
  const texte = (l: any) => `${l.designation || 'sans désignation'} · ${f.nombre(l.quantite ?? 0)} × ${f.montant(l.prixUnitaire ?? 0)}`;
  const lignes: { op: 'ajout' | 'retrait' | 'modif'; texte: string }[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (!a[i]) lignes.push({ op: 'ajout', texte: texte(b[i]) });
    else if (!b[i]) lignes.push({ op: 'retrait', texte: texte(a[i]) });
    else if (texte(a[i]) !== texte(b[i])) lignes.push({ op: 'modif', texte: `${texte(a[i])} → ${texte(b[i])}` });
  }
  const totalAvant = a.reduce((t, l) => t + (l.quantite || 0) * (l.prixUnitaire || 0), 0);
  const totalApres = b.reduce((t, l) => t + (l.quantite || 0) * (l.prixUnitaire || 0), 0);
  if (totalAvant !== totalApres) champs.push(['Montant total', f.montant(totalAvant), f.montant(totalApres)]);
  return { champs, lignes: lignes.length ? lignes : undefined };
}
