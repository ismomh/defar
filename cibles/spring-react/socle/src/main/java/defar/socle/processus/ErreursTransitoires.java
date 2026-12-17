package defar.socle.processus;

import java.sql.SQLException;
import java.util.Set;

/**
 * Erreurs transitoires de la base (docs/execution.md, « Événements ») : liste fermée, la même sur toutes les
 * cibles — SQLSTATE {@code 40001} (échec de sérialisation), {@code 40P01} (interblocage), toute la classe
 * {@code 08} (connexion), {@code 57P01} (arrêt de l'administrateur). Une telle erreur annule la transaction en
 * cours (livraison, minuteur, issue d'un appel) et le travail est repris tel quel plus tard ; toute autre
 * erreur est un échec consigné.
 */
public final class ErreursTransitoires {

    private static final Set<String> ETATS = Set.of("40001", "40P01", "57P01");

    private ErreursTransitoires() {
    }

    /** L'erreur (ou l'une de ses causes) est-elle une erreur transitoire de la base ? */
    public static boolean est(Throwable erreur) {
        for (Throwable t = erreur; t != null; t = t.getCause() == t ? null : t.getCause()) {
            if (t instanceof SQLException sql) {
                for (SQLException s = sql; s != null; s = s.getNextException()) {
                    String etat = s.getSQLState();
                    if (etat != null && (ETATS.contains(etat) || etat.startsWith("08"))) {
                        return true;
                    }
                }
            }
        }
        return false;
    }
}
