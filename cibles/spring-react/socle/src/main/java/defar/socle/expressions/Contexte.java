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
 * @param parametresApplicatifs valeurs courantes des paramètres applicatifs ({@code "module:nom"} → valeur),
 *                    lues par l'opérateur « setting » ; {@code null} si le modèle n'en déclare pas (un nom
 *                    absent est alors une erreur)
 * @param enregistrements enregistrements que parcourt l'opérateur « measure », ou {@code null} (l'opérateur échoue alors)
 * @param soi         enregistrement où la mesure en cours est écrite, que lit « self » ; {@code null} hors d'une mesure
 * @param action      action en cours : la fiche de départ, que lit « self » même dans une mesure, et les fiches trouvées, que lit
 *                    « found » ; {@code null} hors d'une action (docs/expressions.md, « Dans une action »)
 */
public record Contexte(Object donnees, Map<String, Object> params, Instant horloge, ZoneId fuseau,
        Utilisateur utilisateur, Regles regles, Consumer<Object> journal, Map<String, Object> parametresApplicatifs,
        Enregistrements enregistrements, Soi soi, ActionEnCours action) {

    /** Données que lit « self » (elles peuvent être vides : l'absence de mesure en cours se dit par un {@code Soi} nul). */
    public record Soi(Object donnees) {
    }

    /** Fiches que lit une action : celle dont elle part ({@code null} si elle a disparu) et celles qu'elle a trouvées, par leur nom. */
    public record ActionEnCours(Object depart, Map<String, Object> trouvees) {
    }

    /** Contexte sans enregistrements à mesurer. */
    public Contexte(Object donnees, Map<String, Object> params, Instant horloge, ZoneId fuseau, Utilisateur utilisateur, Regles regles,
            Consumer<Object> journal, Map<String, Object> parametresApplicatifs) {
        this(donnees, params, horloge, fuseau, utilisateur, regles, journal, parametresApplicatifs, null, null, null);
    }

    /** Contexte sans paramètre applicatif. */
    public Contexte(Object donnees, Map<String, Object> params, Instant horloge, ZoneId fuseau, Utilisateur utilisateur, Regles regles,
            Consumer<Object> journal) {
        this(donnees, params, horloge, fuseau, utilisateur, regles, journal, null);
    }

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
        return new Contexte(autresDonnees, params, horloge, fuseau, utilisateur, regles, journal, parametresApplicatifs, enregistrements, soi, action);
    }

    public Contexte avecParams(Map<String, Object> autresParams) {
        return new Contexte(donnees, autresParams, horloge, fuseau, utilisateur, regles, journal, parametresApplicatifs, enregistrements, soi, action);
    }

    public Contexte avecHorloge(Instant autreHorloge) {
        return new Contexte(donnees, params, autreHorloge, fuseau, utilisateur, regles, journal, parametresApplicatifs, enregistrements, soi, action);
    }

    public Contexte avecFuseau(ZoneId autreFuseau) {
        return new Contexte(donnees, params, horloge, autreFuseau, utilisateur, regles, journal, parametresApplicatifs, enregistrements, soi, action);
    }

    public Contexte avecUtilisateur(Utilisateur autreUtilisateur) {
        return new Contexte(donnees, params, horloge, fuseau, autreUtilisateur, regles, journal, parametresApplicatifs, enregistrements, soi, action);
    }

    public Contexte avecRegles(Regles autresRegles) {
        return new Contexte(donnees, params, horloge, fuseau, utilisateur, autresRegles, journal, parametresApplicatifs, enregistrements, soi, action);
    }

    public Contexte avecJournal(Consumer<Object> autreJournal) {
        return new Contexte(donnees, params, horloge, fuseau, utilisateur, regles, autreJournal, parametresApplicatifs, enregistrements, soi, action);
    }

    public Contexte avecParametresApplicatifs(Map<String, Object> valeurs) {
        return new Contexte(donnees, params, horloge, fuseau, utilisateur, regles, journal, valeurs, enregistrements, soi, action);
    }

    public Contexte avecEnregistrements(Enregistrements source) {
        return new Contexte(donnees, params, horloge, fuseau, utilisateur, regles, journal, parametresApplicatifs, source, soi, action);
    }

    /** Contexte de la condition d'une mesure écrite sur ces données. */
    public Contexte pourLaMesureDe(Object mesurant) {
        return new Contexte(donnees, params, horloge, fuseau, utilisateur, regles, journal, parametresApplicatifs, enregistrements, new Soi(mesurant), action);
    }

    /** Contexte d'une expression écrite dans une action. */
    public Contexte avecAction(ActionEnCours enCours) {
        return new Contexte(donnees, params, horloge, fuseau, utilisateur, regles, journal, parametresApplicatifs, enregistrements, soi, enCours);
    }
}
