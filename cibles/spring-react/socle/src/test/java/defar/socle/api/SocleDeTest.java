package defar.socle.api;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.JeuDEssai;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.moteur.Moteur;
import defar.socle.processus.MoteurDeProcessus;

/**
 * Socle complet de l'exemple gestion-salles en mode essai, sur la base des tests ({@code DEFAR_TEST_JDBC_URL})
 * et dans un schéma à lui, supprimé à la fin : magasin, moteur, routeur de l'API.
 */
final class SocleDeTest implements AutoCloseable {

    private final JdbcTemplate administration;
    private final String schema;
    private final String projet;
    final Moteur moteur;
    final Routeur routeur;

    private SocleDeTest(JdbcTemplate administration, String schema, String projet, Moteur moteur) {
        this.administration = administration;
        this.schema = schema;
        this.projet = projet;
        this.moteur = moteur;
        this.routeur = new Routeur(moteur, Map.of("mode", "oidc"));
    }

    /** Socle de gestion-salles, données d'essai chargées ; ignore les tests si la base n'est pas configurée. */
    static SocleDeTest gestionSalles(Ilots ilots) {
        return de("gestion-salles", Modeles.gestionSalles(), ilots);
    }

    /** Socle de suivi-achats, données d'essai chargées (parties à implémenter absentes : comportement par défaut du mode essai). */
    static SocleDeTest suiviAchats(Ilots ilots) {
        return de("suivi-achats", Modeles.suiviAchats(), ilots);
    }

    /** Socle d'un projet dont le modèle a été retouché (même jeu d'essai). */
    static SocleDeTest de(String projet, Modele modele, Ilots ilots) {
        String adresse = BaseDeTest.adresseOuIgnorer();
        String schema = BaseDeTest.nouveauSchema();
        JdbcTemplate administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        Moteur moteur = moteur(projet, modele, ilots, schema);
        moteur.magasin().recreerSchema();
        moteur.chargement().reinitialiser(null, List.of());
        return new SocleDeTest(administration, schema, projet, moteur);
    }

    private static Moteur moteur(String projet, Modele modele, Ilots ilots, String schema) {
        String adresse = BaseDeTest.adresseOuIgnorer();
        DriverManagerDataSource donnees = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
        Magasin magasin = new Magasin(new JdbcTemplate(donnees), new DataSourceTransactionManager(donnees), modele);
        return new Moteur(modele, magasin, ilots, MoteurDeProcessus::new, jeuDEssai(projet));
    }

    /**
     * Seconde instance du socle sur la même base (même schéma, même modèle) : un autre moteur, un autre magasin,
     * un autre routeur ; rien n'est recréé ni rechargé. Rend son routeur.
     */
    Routeur autreInstance(Ilots ilots) {
        return new Routeur(moteur(projet, moteur.modele(), ilots, schema), Map.of("mode", "oidc"));
    }

    private static JeuDEssai jeuDEssai(String projet) {
        try (InputStream flux = SocleDeTest.class.getResourceAsStream("/defar/" + projet + "/essai.json")) {
            return JeuDEssai.charger(flux);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Schéma PostgreSQL du socle (pour une connexion directe, hors du moteur : une autre instance, une écriture en cours). */
    String schema() {
        return schema;
    }

    Reponse appeler(String methode, String chemin, String persona, Object corps, Map<String, String> requete) {
        return routeur.traiter(new Routeur.Appel(methode, chemin, requete, corps, persona));
    }

    Reponse appeler(String methode, String chemin, String persona, Object corps) {
        return appeler(methode, chemin, persona, corps, Map.of());
    }

    Reponse lire(String chemin, String persona, Map<String, String> requete) {
        return appeler("GET", chemin, persona, null, requete);
    }

    Reponse lire(String chemin, String persona) {
        return lire(chemin, persona, Map.of());
    }

    /** Identifiant d'un enregistrement désigné par sa clé métier. */
    String id(String entite, Object cle) {
        return (String) ((Map<?, ?>) appeler("POST", "/api/essai/resoudre", null, Map.of("entity", entite, "key", cle)).corps()).get("id");
    }

    // ---------------------------------------------------------------- lecture des réponses

    @SuppressWarnings("unchecked")
    static Object valeur(Object racine, String chemin) {
        Object v = racine;
        for (String segment : chemin.split("\\.")) {
            v = v instanceof List<?> liste ? liste.get(Integer.parseInt(segment)) : ((Map<String, Object>) v).get(segment);
        }
        return v;
    }

    static Object valeur(Reponse reponse, String chemin) {
        return valeur(reponse.corps(), chemin);
    }

    static List<?> items(Reponse reponse) {
        return (List<?>) valeur(reponse, "items");
    }

    static void refus(Reponse reponse, int statut, String code, String detail) {
        assertEquals(statut, reponse.statut(), () -> Json.ecrire(reponse.corps()));
        assertEquals(Reponse.PROBLEME, reponse.type());
        assertEquals(code, valeur(reponse, "code"));
        assertEquals("https://fabrique.local/problems/" + code, valeur(reponse, "type"));
        if (detail != null) {
            assertEquals(detail, valeur(reponse, "detail"));
        }
    }

    @Override
    public void close() {
        administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
    }
}
