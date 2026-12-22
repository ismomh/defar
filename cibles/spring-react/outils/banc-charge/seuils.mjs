// Cible et seuils du banc de charge (docs/tenue-en-charge.md), fixés le 22 décembre 2026 AVANT la première
// exécution (PERF-05). On ne relève pas un seuil pour faire passer une mesure : c'est une décision au registre.

/** Cible donnée par Ismaël le 22 décembre 2026 : par application. */
export const CIBLE = { personnes: 10, demandesParAn: 100_000 };

/**
 * Durées en millisecondes, mesurées au client pendant que les dix personnes agissent en même temps sans aucun
 * temps de réflexion (bien plus dur que l'usage réel). `p95` : 95 % des appels ; `max` : le plus lent.
 */
export const SEUILS = {
  lecture: { p95: 500, max: 3_000 },
  ecriture: { p95: 1_000, max: 3_000 },
};

/** Aucune réponse en erreur, démarrage sur la base pleine, un passage de la reprise périodique (toutes les minutes). */
export const SEUILS_GENERAUX = { erreurs: 0, demarrageMs: 60_000 };
