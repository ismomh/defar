package defar.socle.modele;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;

/** Modèles résolus des tests (ressources {@code defar/<projet>/modele.json}). */
public final class Modeles {

    private Modeles() {
    }

    /** Modèle de l'application d'exemple, produit par {@code outils/modeles-de-test.sh}. */
    public static Modele gestionSalles() {
        return charger("gestion-salles");
    }

    /** Modèle de la seconde application d'exemple, produit par {@code outils/modeles-de-test.sh}. */
    public static Modele suiviAchats() {
        return charger("suivi-achats");
    }

    /** Modèle de la troisième application d'exemple (tableau de bord agrégé), produit par {@code outils/modeles-de-test.sh}. */
    public static Modele conges() {
        return charger("conges");
    }

    /** Modèle de l'application d'épreuve des primitives (defar-modele/2), produit par {@code outils/modeles-de-test.sh}. */
    public static Modele epreuvePrimitives() {
        return charger("epreuve-primitives");
    }

    /** Modèle du projet d'épreuve du cloisonnement (organization/1, rôles réservés), produit par {@code outils/modeles-de-test.sh}. */
    public static Modele epreuveCloisonnement() {
        return charger("epreuve-cloisonnement");
    }

    /** Modèle du projet d'épreuve des documents (documents/1, sequences/1), produit par {@code outils/modeles-de-test.sh}. */
    public static Modele epreuveDocuments() {
        return charger("epreuve-documents");
    }

    /** Modèle du projet d'épreuve de la reprise de données (import/1), produit par {@code outils/modeles-de-test.sh}. */
    public static Modele epreuveReprise() {
        return charger("epreuve-reprise");
    }

    /** Règles qui lisent d'autres enregistrements (capacité {@code expressions/2}). */
    public static Modele epreuveRegles() {
        return charger("epreuve-regles");
    }

    /** epreuve-documents sans l'action assign de « soumettre » : numéro attribué à la création ({@code outils/modeles-numerotation.mjs}). */
    public static Modele numerotationCreation() {
        return charger("numerotation-creation");
    }

    /** epreuve-cloisonnement dont la ligne d'une demande de matériel porte un code numéroté ({@code outils/modeles-numerotation.mjs}). */
    public static Modele numerotationComposition() {
        return charger("numerotation-composition");
    }

    /**
     * gestion-salles et neuf paramètres applicatifs (defar-modele/2, capacité settings/1), produit par
     * {@code outils/modeles-de-test.sh} ({@code outils/modele-parametres.mjs}).
     */
    public static Modele parametres() {
        return charger("parametres");
    }

    /** Modèle des cas de {@code tests/vecteurs/filtres.json} (README des vecteurs), plus quelques règles nommées. */
    public static Modele vecteurs() {
        return charger("vecteurs");
    }

    private static Modele charger(String projet) {
        String ressource = "/defar/" + projet + "/modele.json";
        try (InputStream flux = Modeles.class.getResourceAsStream(ressource)) {
            if (flux == null) {
                throw new IllegalStateException("ressource de test introuvable : " + ressource);
            }
            return ChargeurModele.charger(flux);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
