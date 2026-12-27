// Bascule de la refonte du studio (docs/refonte-studio-defar.md, lot S10) : le client React (clients/studio) est servi à
// l'adresse du studio ou du projet ; l'ancien reste joignable en un clic, à la même adresse avec « ?ancien ». Module ES
// sans dépendance, que les deux clients et les deux serveurs lisent ; il disparaît avec l'ancien client.

/** Dossier des fichiers du client, sous l'adresse du studio ou du projet ; sa page y a répondu pendant la refonte. */
export const DOSSIER_NOUVEAU = 'nouveau/';
/** Paramètre d'adresse qui demande l'ancien studio. */
export const ANCIEN = 'ancien';
