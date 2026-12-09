// Projets d'essai des paramètres applicatifs (docs/conception-parametres.md), construits en mémoire depuis
// gestion-salles, qui reste inchangé sur le disque.
//
// - avecParametres : cinq paramètres écrits par le gestionnaire (fatou) : un seuil lu par une condition
//   d'affichage, un plafond lu par la garde d'une transition (à travers la règle capaciteMax) et par une
//   validation, un minimum lu par le filtre d'une liste d'écran, un booléen et une énumération que rien ne
//   lit. Utilisé par tests/fabrication-parametres.test.js.
// - avecParametresDuSocle : les mêmes, plus quatre : le seuil de préparation lu par la condition `when` de
//   l'abonnement preparer-salle (défaut 20, la valeur écrite en dur dans gestion-salles), une date bornée
//   lue par le filtre de la liste du planning (traduit en SQL, valeur liée), un montant lu par une
//   condition d'affichage (calcul décimal) et une énumération qu'aucun membre ne cite (servie dans enums
//   de /api/meta/app, étape 5). Résolu par cibles/spring-react/outils/modele-parametres.mjs en
//   modèle de test du socle spring-react ; les deux derniers gardent les branches date et montant du
//   contrôle des valeurs et de leur lecture.

const mod = (p) => p.modules.get('reservations');
const feature = (p, nom) => mod(p).features.get(nom);

/** gestion-salles (projet chargé par chargerProjet) et ses cinq paramètres ; le projet donné n'est pas modifié. */
export function avecParametres(salles) {
  const p = structuredClone(salles);
  const m = mod(p);
  m.settings = {
    settings: {
      seuilGrandeReunion: { label: 'Participants au-delà desquels une réunion est grande', type: 'integer', default: 50, min: 1, max: 500, unit: 'participants' },
      plafondParticipants: { label: 'Participants au plus par réservation', type: 'integer', default: 200, min: 1, max: 1000 },
      participantsMinPlanning: { label: 'Participants au moins pour figurer au planning', type: 'integer', default: 0, min: 0, max: 100 },
      validationRenforcee: { label: 'Validation renforcée', type: 'boolean', default: false },
      statutMisEnAvant: { label: 'Statut mis en avant', type: 'enum', enum: 'StatutReservation', default: 'SOUMISE' },
    },
  };
  m.parametresPresents = true;
  m.fichiers.settings = 'modules/reservations/settings.json';
  m.roles.roles.gestionnaire.settings = Object.fromEntries(Object.keys(m.settings.settings).map((n) => [n, 'write']));
  const regles = feature(p, 'reserver-salle').rules.document.rules;
  regles.capaciteMax.expr = { and: [regles.capaciteMax.expr, { '<=': [{ var: 'participants' }, { setting: 'plafondParticipants' }] }] };
  regles.grandeReunion = { label: 'Grande réunion', usage: 'condition', entity: 'Reservation', expr: { '>': [{ var: 'participants' }, { setting: 'seuilGrandeReunion' }] } };
  regles.plafondRespecte = {
    label: 'Plafond de participants respecté', usage: 'validation', entity: 'Reservation', message: 'Trop de participants',
    expr: { if: [{ var: 'participants' }, { '<=': [{ var: 'participants' }, { setting: 'plafondParticipants' }] }, true] },
  };
  const detail = feature(p, 'reserver-salle').screens.get('reservation-detail').document;
  detail.content.push({ alert: { variant: 'info', title: 'Grande réunion', content: 'Prévenez la logistique.', when: 'grandeReunion' } });
  const planifiees = feature(p, 'valider-reservation').rules.document.rules.reservationsPlanifiees;
  planifiees.expr = { and: [planifiees.expr, { '>=': [{ var: 'participants' }, { setting: 'participantsMinPlanning' }] }] };
  return p;
}

/**
 * Les cinq paramètres de avecParametres, plus le seuil de préparation lu par l'abonnement preparer-salle,
 * l'ouverture du planning (date bornée, filtre de liste), le tarif par participant (montant, condition) et
 * le niveau d'alerte (énumération propre, que rien ne lit ni ne cite).
 */
export function avecParametresDuSocle(salles) {
  const p = avecParametres(salles);
  const m = mod(p);
  m.settings.settings.seuilPreparation = {
    label: 'Participants au-delà desquels la salle est préparée', type: 'integer', default: 20, min: 0, max: 500, unit: 'participants',
  };
  m.roles.roles.gestionnaire.settings.seuilPreparation = 'write';
  const abonnement = feature(p, 'gerer-salles').subscriptions.document.subscriptions.find((s) => s.id === 'preparer-salle');
  abonnement.when = { '>': [{ var: 'participants' }, { setting: 'seuilPreparation' }] };
  // Date bornée : le planning n'affiche rien avant son ouverture (aujourd'hui de l'essai : 2027-01-04).
  m.settings.settings.ouverturePlanning = { label: 'Ouverture du planning', type: 'date', default: '2026-09-01', min: '2026-01-01', max: '2027-12-31' };
  const planifiees = feature(p, 'valider-reservation').rules.document.rules.reservationsPlanifiees;
  planifiees.expr = { and: [...planifiees.expr.and, { '<=': [{ setting: 'ouverturePlanning' }, { today: [] }] }] };
  // Montant : une réunion coûteuse au-delà de 500 (participants × tarif), annoncée sur le détail.
  m.settings.settings.tarifParticipant = { label: 'Tarif par participant', type: 'amount', default: 12.5, min: 0, max: 500 };
  const regles = feature(p, 'reserver-salle').rules.document.rules;
  regles.reunionCouteuse = { label: 'Réunion coûteuse', usage: 'condition', entity: 'Reservation', expr: { '>': [{ '*': [{ var: 'participants' }, { setting: 'tarifParticipant' }] }, 500] } };
  const detail = feature(p, 'reserver-salle').screens.get('reservation-detail').document;
  detail.content.push({ alert: { variant: 'warning', title: 'Réunion coûteuse', content: 'Le budget dépasse 500.', when: 'reunionCouteuse' } });
  for (const nom of ['ouverturePlanning', 'tarifParticipant']) m.roles.roles.gestionnaire.settings[nom] = 'write';
  // Énumération qu'aucun membre ne cite : /api/meta/app la sert pour la page /parametres du client.
  m.domain.enums.NiveauDAlerte = { label: 'Niveau d\'alerte', values: [{ code: 'BAS', label: 'Bas' }, { code: 'HAUT', label: 'Haut' }] };
  m.settings.settings.niveauDAlerte = { label: 'Niveau d\'alerte de la logistique', type: 'enum', enum: 'NiveauDAlerte', default: 'BAS' };
  m.roles.roles.gestionnaire.settings.niveauDAlerte = 'write';
  return p;
}
