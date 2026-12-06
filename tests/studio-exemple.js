// Proposition d'exemple du studio (demande de docs/studio.md, parcours « Faire évoluer ») : six lignes,
// dont une ajoutée par hypothèse et une hors périmètre. Partagée par les tests du studio et
// scripts/capturer-studio.mjs, avec le script du moteur simulé qui la prépare comme le ferait l'assistant.
export const DEMANDE = 'Quand on rejette une réservation, on doit choisir un motif : salle indisponible, capacité insuffisante ou autre.';
export const PERIMETRE = [
  { module: 'reservations', entite: 'MotifRejet' }, { module: 'reservations', entite: 'Reservation' },
  { module: 'reservations', fonctionnalite: 'reserver-salle' }, { module: 'reservations', fonctionnalite: 'valider-reservation' },
];
export const OPERATIONS = [
  { op: 'ajouterEntite', module: 'reservations', entite: 'MotifRejet', pourquoi: 'il faut une liste de motifs de rejet',
    definition: { label: { singular: 'Motif de rejet', plural: 'Motifs de rejet' }, display: 'libelle', key: 'code', referenceList: true,
      attributes: { code: { type: 'text', required: true, unique: true, maxLength: 20 }, libelle: { type: 'text', required: true, maxLength: 100 } } } },
  { op: 'ajouterRelation', module: 'reservations', entite: 'Reservation', relation: 'motifRejet', pourquoi: 'on choisit un motif quand on rejette',
    definition: { kind: 'manyToOne', target: 'MotifRejet', label: 'Motif de rejet' } },
  { op: 'ajouter', fichier: 'modules/reservations/features/reserver-salle/workflow.json', chemin: '/transitions/2/requires/-', valeur: 'motifRejet', pourquoi: 'le motif est exigé au moment du rejet' },
  { op: 'ajouter', fichier: 'modules/reservations/features/valider-reservation/screens/reservation-validation.json', chemin: '/content/1/columns/content/1/card/content/-', valeur: { field: { bind: 'motifRejet' } }, pourquoi: 'le valideur voit et choisit le motif' },
  { op: 'modifierAttribut', module: 'reservations', entite: 'Reservation', attribut: 'commentaire', changements: { help: 'Obligatoire si le motif est « autre »' }, pourquoi: 'préciser un motif « autre »', hypothese: true },
  { op: 'accorderFonctionnalite', module: 'reservations', role: 'demandeur', fonctionnalite: 'gerer-salles', pourquoi: 'pour que le demandeur puisse consulter les motifs' },
];


/** Script du moteur simulé : la demande d'exemple en une proposition (cinq premières lignes), plus une question. */
export const SCRIPT_ASSISTANT = [
  { outil: 'projet_resume', entree: {} },
  { texte: 'Je prépare la liste des motifs et le champ du valideur.' },
  { cout: 0.02 },
  { outil: 'proposer', entree: { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 5) } },
  { outil: 'scenarios_jouer', entree: (r) => ({ proposition: r.proposer.id }) },
  { questions: [{ question: 'Donnez un exemple de rejet avec le motif « autre » : que saisit le valideur ?', exemple: 'salle en travaux' }] },
  { reponse: 'Proposition préparée : liste des motifs, relation, transition et écran ; la ligne sur le commentaire est une hypothèse.' },
];
