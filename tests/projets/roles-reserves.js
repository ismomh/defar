// Projet d'essai des rôles réservés à une structure (for, docs/conception-cloisonnement.md, décisions 5 et 8),
// construit en mémoire depuis gestion-salles, qui reste inchangé sur le disque, et ses paramètres applicatifs
// (tests/projets/parametres.js), avec le catalogue d'exemple (rh-socle déclare l'organisation depuis 1.5.0).
//
// - la capacité organization est activée ;
// - le rôle de module reservations:gestionnaire est réservé à la structure LOG (service logistique), avec ou
//   sans ses descendants : il donne la fonctionnalité gerer-salles, la transition rejeter, l'étape
//   « Gestionnaire des salles » du circuit de validation, le droit d'écrire les paramètres, un bandeau du
//   détail d'une réservation (roles) ; fatou (A003, LOG) le tient par son rôle applicatif gestionnaire-salles ;
// - le directeur général ibrahima (A004, DG) administre l'organisation (rh-socle:administrateur, sans for) ;
// - le jeu d'essai ajoute une structure MAG (magasin), fille de LOG, et le persona lucas (A006, ETU), qui tient
//   aussi gestionnaire-salles mais rattaché au-dehors de LOG : sans lui, le jeu d'essai ne montrerait pas que le
//   rôle ne vaut que là (jeu-essai-insuffisant, docs/conception-cloisonnement.md, section 10).
const mod = (p) => p.modules.get('reservations');
const feature = (p, nom) => mod(p).features.get(nom);

/**
 * gestion-salles avec paramètres (avecParametres) et un gestionnaire réservé à `structure` ; le projet donné
 * n'est pas modifié. includeDescendants est écrit (false par défaut, comme le valide le validateur sans
 * avertissement) ; null l'omet (condition-sans-descendants, LOG ayant la fille MAG).
 */
export function avecRolesReserves(avecParametres, { structure = 'LOG', includeDescendants = false } = {}) {
  const p = avecParametres;
  p.app.activations = { ...(p.app.activations ?? {}), organization: true };
  p.app.roles.directeur.includes = [...p.app.roles.directeur.includes, 'rh-socle:administrateur'];
  const gestionnaire = mod(p).roles.roles.gestionnaire;
  gestionnaire.for = includeDescendants === null ? { structure } : { structure, includeDescendants };
  const detail = feature(p, 'reserver-salle').screens.get('reservation-detail').document;
  detail.content.push({ alert: { variant: 'info', title: 'Réservé au gestionnaire', content: 'Vérifiez la salle.', roles: ['gestionnaire'] } });
  p.trial.document.data = [...(p.trial.document.data ?? []), {
    entity: 'rh-socle:Structure', rows: [{ code: 'MAG', libelle: 'Magasin', parent: 'LOG' }],
  }, {
    entity: 'rh-socle:Agent', rows: [{ matricule: 'A006', nomComplet: 'Lucas Martin', email: 'lucas.martin@exemple.org', structure: 'ETU' }],
  }];
  p.trial.document.personas = { ...p.trial.document.personas, lucas: { label: 'Lucas Martin, agent des études, gestionnaire des salles hors de LOG', login: 'A006', roles: ['agent', 'gestionnaire-salles'] } };
  return p;
}
