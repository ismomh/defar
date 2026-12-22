package defar.socle.api;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.TreeMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;
import java.util.stream.Stream;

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
import defar.socle.modele.Ressources;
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
    /** Requêtes préparées par tous les socles de test, pour vérifier qu'une page n'en demande pas plus quand elle est plus longue. */
    static final List<String> REQUETES = new CopyOnWriteArrayList<>();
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
        return de(projet, modele, ilots, essai -> {
        });
    }

    /**
     * Socle d'un projet dont le modèle et le jeu d'essai ont été retouchés : {@code retoucheDeLEssai} reçoit le JSON du
     * jeu d'essai ({@code defar/<projet>/essai.json}) avant qu'il soit chargé.
     */
    static SocleDeTest de(String projet, Modele modele, Ilots ilots, Consumer<Map<String, Object>> retoucheDeLEssai) {
        String adresse = BaseDeTest.adresseOuIgnorer();
        String schema = BaseDeTest.nouveauSchema();
        JdbcTemplate administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        Moteur moteur = moteur(modele, ilots, schema, jeuDEssai(projet, retoucheDeLEssai));
        moteur.magasin().recreerSchema();
        moteur.chargement().reinitialiser(null, List.of());
        return new SocleDeTest(administration, schema, projet, moteur);
    }

    private static Moteur moteur(Modele modele, Ilots ilots, String schema, JeuDEssai essai) {
        String adresse = BaseDeTest.adresseOuIgnorer();
        DriverManagerDataSource donnees = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema) {
            @Override
            protected Connection getConnectionFromDriver(Properties proprietes) throws SQLException {
                return compter(super.getConnectionFromDriver(proprietes));
            }
        };
        Magasin magasin = new Magasin(new JdbcTemplate(donnees), new DataSourceTransactionManager(donnees), modele);
        return new Moteur(modele, magasin, ilots, MoteurDeProcessus::new, essai);
    }

    /** Connexion qui compte les requêtes qu'elle prépare ({@link #REQUETES}). */
    private static Connection compter(Connection connexion) {
        return (Connection) Proxy.newProxyInstance(SocleDeTest.class.getClassLoader(), new Class<?>[] { Connection.class }, (mandataire, methode, arguments) -> {
            if ("prepareStatement".equals(methode.getName())) {
                REQUETES.add((String) arguments[0]);
            }
            try {
                return methode.invoke(connexion, arguments);
            } catch (InvocationTargetException e) {
                throw e.getCause();
            }
        });
    }

    /**
     * Seconde instance du socle sur la même base (même schéma, même modèle) : un autre moteur, un autre magasin,
     * un autre routeur ; rien n'est recréé ni rechargé. Rend son routeur.
     */
    Routeur autreInstance(Ilots ilots) {
        return new Routeur(moteur(moteur.modele(), ilots, schema, moteur.essai()), Map.of("mode", "oidc"));
    }

    /**
     * Moteur du même socle (même schéma, même modèle), mais hors du mode essai : sans jeu d'essai, comme en
     * production (fenêtre de la reprise de données lue de la configuration, par exemple).
     */
    Moteur moteurHorsEssai(Ilots ilots) {
        return moteur(moteur.modele(), ilots, schema, null);
    }

    /**
     * Jeu d'essai du projet, retouché, avec les ressources transportées que {@code outils/modeles-de-test.sh} range à
     * côté ({@code defar/<projet>/ressources/} : gabarits des documents, fichiers d'essai), s'il y en a.
     */
    private static JeuDEssai jeuDEssai(String projet, Consumer<Map<String, Object>> retouche) {
        try (InputStream flux = SocleDeTest.class.getResourceAsStream("/defar/" + projet + "/essai.json")) {
            @SuppressWarnings("unchecked")
            Map<String, Object> essai = (Map<String, Object>) modifiable(Json.lire(new String(flux.readAllBytes(), StandardCharsets.UTF_8)));
            retouche.accept(essai);
            return JeuDEssai.charger(new ByteArrayInputStream(Json.ecrire(essai).getBytes(StandardCharsets.UTF_8)), ressources(projet));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Ressources transportées du projet ({@code defar/<projet>/ressources/}), vérifiées ; aucune s'il n'y en a pas. */
    static Ressources ressources(String projet) {
        URL dossier = SocleDeTest.class.getResource("/defar/" + projet + "/ressources");
        if (dossier == null) {
            return Ressources.AUCUNE;
        }
        try (Stream<Path> fichiers = Files.list(Path.of(dossier.toURI()))) {
            Map<String, byte[]> octets = new TreeMap<>();
            for (Path f : fichiers.toList()) {
                octets.put(f.getFileName().toString(), Files.readAllBytes(f));
            }
            return Ressources.verifier(octets);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        } catch (URISyntaxException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Copie profonde et modifiable d'une valeur JSON lue (tables et listes). */
    static Object modifiable(Object valeur) {
        if (valeur instanceof Map<?, ?> objet) {
            Map<String, Object> c = new java.util.LinkedHashMap<>();
            objet.forEach((k, v) -> c.put((String) k, modifiable(v)));
            return c;
        }
        if (valeur instanceof List<?> liste) {
            List<Object> c = new java.util.ArrayList<>();
            liste.forEach(v -> c.add(modifiable(v)));
            return c;
        }
        return valeur;
    }

    /** Nombre de lignes d'une table du socle (tables du système comprises). */
    long lignes(String table) {
        Long n = administration.queryForObject("SELECT count(*) FROM " + Nommage.citer(schema) + "." + Nommage.citer(table), Long.class);
        return n == null ? 0 : n;
    }

    /** Lecture directe dans le schéma du socle, hors du moteur : « %s » désigne le schéma, cité. */
    <T> List<T> lireEnBase(String sql, Class<T> type, Object... parametres) {
        return administration.queryForList(String.format(sql, Nommage.citer(schema)), type, parametres);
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
