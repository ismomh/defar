package defar.socle.expressions;

import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.function.Consumer;

/**
 * Contexte d'évaluation d'une expression.
 *
 * @param donnees     enregistrement courant, ou charge utile d'un événement : ce que lit « var »
 * @param params      paramètres de la règle ; un paramètre masque un attribut de même nom
 * @param horloge     instant courant, figé pour toute l'évaluation
 * @param fuseau      fuseau de l'application
 * @param utilisateur utilisateur connecté, ou {@code null} si personne ne l'est
 * @param regles      registre des règles nommées, ou {@code null} (l'opérateur « rule » échoue alors)
 * @param journal     destinataire des valeurs de l'opérateur « log », ou {@code null}
 */
public record Contexte(Object donnees, Map<String, Object> params, Instant horloge, ZoneId fuseau,
        Utilisateur utilisateur, Regles regles, Consumer<Object> journal) {

    public Contexte {
        params = params == null ? Map.of() : params;
        horloge = horloge == null ? Instant.now() : horloge;
        fuseau = fuseau == null ? ZoneOffset.UTC : fuseau;
    }

    /** Contexte par défaut : horloge du système, fuseau UTC, personne de connecté, pas de règles. */
    public static Contexte de(Object donnees) {
        return new Contexte(donnees, null, null, null, null, null, null);
    }

    public Contexte avecDonnees(Object autresDonnees) {
        return new Contexte(autresDonnees, params, horloge, fuseau, utilisateur, regles, journal);
    }

    public Contexte avecParams(Map<String, Object> autresParams) {
        return new Contexte(donnees, autresParams, horloge, fuseau, utilisateur, regles, journal);
    }

    public Contexte avecHorloge(Instant autreHorloge) {
        return new Contexte(donnees, params, autreHorloge, fuseau, utilisateur, regles, journal);
    }

    public Contexte avecFuseau(ZoneId autreFuseau) {
        return new Contexte(donnees, params, horloge, autreFuseau, utilisateur, regles, journal);
    }

    public Contexte avecUtilisateur(Utilisateur autreUtilisateur) {
        return new Contexte(donnees, params, horloge, fuseau, autreUtilisateur, regles, journal);
    }

    public Contexte avecRegles(Regles autresRegles) {
        return new Contexte(donnees, params, horloge, fuseau, utilisateur, autresRegles, journal);
    }

    public Contexte avecJournal(Consumer<Object> autreJournal) {
        return new Contexte(donnees, params, horloge, fuseau, utilisateur, regles, autreJournal);
    }
}
