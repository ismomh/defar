package defar.socle.courriels;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.function.Function;

/**
 * Envoi des courriels, réglé par l'exploitant (docs/conception-courriels.md, C7) : variables {@code DEFAR_COURRIEL_…},
 * lues au démarrage. Sans {@code DEFAR_COURRIEL_SERVEUR}, aucun envoi ; avec lui, l'application refuse de démarrer sur
 * un réglage manquant ou faux, en nommant la variable, jamais sa valeur.
 *
 * @param chiffrement     {@code starttls} (exigé), {@code tls} ou {@code aucun}
 * @param utilisateur     compte d'envoi, ou {@code null}
 * @param expediteur      adresse d'envoi
 * @param debit           messages par minute et par instance
 * @param detournerVers   seule adresse à laquelle tout est envoyé (recette), ou {@code null}
 * @param adressePublique adresse de l'application, base des liens
 */
public record ReglagesCourriel(String serveur, int port, String chiffrement, String utilisateur, String motDePasse, String expediteur, int debit,
        String detournerVers, String adressePublique) {

    public static final String SERVEUR = "DEFAR_COURRIEL_SERVEUR";
    private static final String PORT = "DEFAR_COURRIEL_PORT";
    private static final String CHIFFREMENT = "DEFAR_COURRIEL_CHIFFREMENT";
    private static final String UTILISATEUR = "DEFAR_COURRIEL_UTILISATEUR";
    private static final String MOT_DE_PASSE = "DEFAR_COURRIEL_MOT_DE_PASSE";
    private static final String EXPEDITEUR = "DEFAR_COURRIEL_EXPEDITEUR";
    private static final String DEBIT = "DEFAR_COURRIEL_DEBIT";
    private static final String DETOURNER_VERS = "DEFAR_COURRIEL_DETOURNER_VERS";
    private static final List<String> VARIABLES = List.of(SERVEUR, PORT, CHIFFREMENT, UTILISATEUR, MOT_DE_PASSE, EXPEDITEUR, DEBIT, DETOURNER_VERS);

    /** À l'essai, aucun courriel ne part : l'application refuse de démarrer si un serveur est donné (C9). */
    public static void refuserALEssai(Function<String, String> configuration) {
        if (valeur(configuration, SERVEUR) != null) {
            throw new IllegalStateException(SERVEUR + " donne un serveur de courriel : à l'essai, aucun courriel ne part, retirez-la");
        }
    }

    /**
     * Réglages de la production ; {@code null} sans serveur. Lève {@link IllegalStateException} sur un réglage fautif.
     *
     * @param adressePublique {@code DEFAR_ADRESSE_PUBLIQUE} : jamais déduite d'une requête, un appelant pourrait la choisir
     */
    public static ReglagesCourriel lire(Function<String, String> configuration, String adressePublique) {
        String serveur = valeur(configuration, SERVEUR);
        if (serveur == null) {
            return null;
        }
        List<String> fautes = new ArrayList<>();
        for (String nom : VARIABLES) {
            String valeur = configuration.apply(nom);
            if (valeur != null && valeur.chars().anyMatch(c -> c < 0x20 || c == 0x7F)) {
                fautes.add(nom + " contient un caractère de contrôle (fin de ligne d'un fichier .env ?)");
            }
        }
        int port = entier(configuration, PORT, 587, 65_535, fautes);
        int debit = entier(configuration, DEBIT, 30, 6_000, fautes);
        String chiffrement = valeur(configuration, CHIFFREMENT);
        chiffrement = chiffrement == null ? "starttls" : chiffrement;
        if (!Set.of("starttls", "tls", "aucun").contains(chiffrement)) {
            fautes.add(CHIFFREMENT + " : starttls, tls ou aucun");
        }
        String utilisateur = valeur(configuration, UTILISATEUR);
        String motDePasse = valeur(configuration, MOT_DE_PASSE);
        if ((utilisateur == null) != (motDePasse == null)) {
            fautes.add(UTILISATEUR + " et " + MOT_DE_PASSE + " vont ensemble : l'une des deux manque");
        }
        if (chiffrement.equals("aucun") && motDePasse != null) {
            fautes.add(CHIFFREMENT + "=aucun enverrait " + MOT_DE_PASSE + " en clair : starttls ou tls");
        }
        String expediteur = valeur(configuration, EXPEDITEUR);
        if (!Message.adresseValable(expediteur)) {
            fautes.add(EXPEDITEUR + (expediteur == null ? " manque (adresse d'envoi)" : " n'est pas une adresse électronique seule"));
        }
        String detournerVers = valeur(configuration, DETOURNER_VERS);
        if (detournerVers != null && !Message.adresseValable(detournerVers)) {
            fautes.add(DETOURNER_VERS + " n'est pas une adresse électronique seule");
        }
        if (!adresseWeb(adressePublique)) {
            fautes.add("DEFAR_ADRESSE_PUBLIQUE " + (adressePublique == null || adressePublique.isBlank() ? "manque" : "n'est pas une adresse web")
                    + " (les courriels portent un lien vers l'application)");
        }
        if (!fautes.isEmpty()) {
            throw new IllegalStateException("configuration des courriels : " + String.join(" ; ", fautes));
        }
        return new ReglagesCourriel(serveur, port, chiffrement, utilisateur, motDePasse, expediteur, debit, detournerVers, adressePublique.trim());
    }

    private static String valeur(Function<String, String> configuration, String nom) {
        String valeur = configuration.apply(nom);
        return valeur == null || valeur.isBlank() ? null : valeur;
    }

    private static int entier(Function<String, String> configuration, String nom, int defaut, int maximum, List<String> fautes) {
        String valeur = valeur(configuration, nom);
        if (valeur == null) {
            return defaut;
        }
        if (!valeur.matches("[0-9]{1,5}") || Integer.parseInt(valeur) < 1 || Integer.parseInt(valeur) > maximum) {
            fautes.add(nom + " : un entier de 1 à " + maximum);
            return defaut;
        }
        return Integer.parseInt(valeur);
    }

    private static boolean adresseWeb(String adresse) {
        try {
            URI uri = adresse == null ? null : URI.create(adresse.trim());
            return uri != null && uri.getHost() != null && uri.getQuery() == null && uri.getFragment() == null
                    && ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    /** Jamais le mot de passe. */
    @Override
    public String toString() {
        return serveur + ":" + port + " (" + chiffrement + ")";
    }
}
