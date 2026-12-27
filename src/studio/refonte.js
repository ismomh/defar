// Passage d'un studio à l'autre pendant la refonte (docs/refonte-studio-defar.md, décision R8 et section 8) : les pages
// déjà refaites dans le nouveau client (clients/studio), que les deux clients lisent. Une page absente de cette liste
// s'ouvre en entier dans l'ancien, à la même adresse. Module ES sans dépendance ; il disparaît avec l'ancien client.

/** Vues refaites, par leur nom dans la route du studio (#/modele/<vue>, #/besoin…). */
export const PAGES_REFAITES = ['objets', 'cycles', 'ecrans', 'regles', 'droits', 'structures', 'parametres', 'application', 'automatismes', 'documents', 'reprises', 'besoin', 'scenarios', 'essai', 'anomalies', 'assistant', 'propositions', 'revue', 'nouvelle', 'brouillon', 'relecture', 'publier', 'versions', 'accueil', 'bon', 'livrees', 'effet', 'membres'];

/** Clé du navigateur où une personne garde son choix : « oui » quand elle a pris le nouveau studio. */
export const CLE_NOUVEAU = 'defar-nouveau-studio';
/** Dossier du nouveau client, sous l'adresse du studio ou du projet. */
export const DOSSIER_NOUVEAU = 'nouveau/';
/** Clé de l'onglet : élément visé par « Demander à l'assistant », tant que la page Assistant est celle de l'ancien client. */
export const CLE_CIBLE_ASSISTANT = 'defar-cible-assistant';
