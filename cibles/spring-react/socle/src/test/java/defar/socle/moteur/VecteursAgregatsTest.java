package defar.socle.moteur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;
import defar.socle.processus.MoteurDeProcessus;
import defar.socle.vecteurs.Vecteurs;

/**
 * Conformité des agrégats : chaque vecteur de {@code tests/vecteurs/agregats.json} est chargé dans une vraie
 * base PostgreSQL (modèle des vecteurs, fuseau du vecteur), puis calculé par les deux chemins du socle :
 * en SQL ({@code GROUP BY}) et en mémoire (repli quand un attribut calculé est cité). Les deux doivent
 * rendre les rangées, le total et l'indicateur de troncature attendus. Un test par vecteur, aucun n'est écarté.
 *
 * <p>Les identifiants des vecteurs (« l1 », « s1 ») ne sont pas des UUID : chacun est remplacé par un UUID
 * qui l'écrit en hexadécimal, ce qui garde leur ordre (deux services de même affichage se rangent par
 * identifiant).
 */
class VecteursAgregatsTest {

    private static final Path FICHIER = Path.of("..", "..", "..", "tests", "vecteurs", "agregats.json");

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> agregatsEnBaseEtEnMemoire() {
        Map<String, Object> doc = (Map<String, Object>) Json.lire(FICHIER);
        List<Map<String, Object>> vecteurs = (List<Map<String, Object>>) doc.get("vecteurs");
        assertTrue(vecteurs.size() >= 20, "vecteurs d'agrégats introuvables ou incomplets");
        return vecteurs.stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> rejouer(v)));
    }

    @SuppressWarnings("unchecked")
    private static void rejouer(Map<String, Object> vecteur) {
        String fuseau = (String) vecteur.getOrDefault("fuseau", "UTC");
        Modele modele = modele(fuseau);
        String adresse = BaseDeTest.adresseOuIgnorer();
        String schema = BaseDeTest.nouveauSchema();
        JdbcTemplate administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        try {
            DriverManagerDataSource donnees = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
            Magasin magasin = new Magasin(new JdbcTemplate(donnees), new DataSourceTransactionManager(donnees), modele);
            Moteur moteur = new Moteur(modele, magasin, new Ilots(List.of()), MoteurDeProcessus::new, null);
            magasin.recreerSchema();
            Map<String, Object> donneesDuVecteur = (Map<String, Object>) avecDesUuid(vecteur.get("donnees"));
            moteur.transaction(() -> {
                for (String entite : List.of("Service", "Ligne")) {
                    for (Object ligne : (List<Object>) donneesDuVecteur.getOrDefault(entite, List.of())) {
                        Map<String, Object> enr = new LinkedHashMap<>((Map<String, Object>) ligne);
                        enr.put(Magasin.VERSION, 1);
                        magasin.inserer(modele.entite("vecteurs:" + entite), enr);
                    }
                }
                return null;
            });
            Map<String, Object> requete = (Map<String, Object>) vecteur.get("requete");
            Agregation.Parametres params = new Agregation.Parametres((String) requete.get("source"), liste(requete.get("group")), liste(requete.get("measure")), liste(requete.get("sort")),
                    requete.get("limit") == null ? null : Moteur.texte(requete.get("limit")), null);
            Object attendues = avecDesUuid(vecteur.get("rangees"));
            for (boolean enMemoire : List.of(false, true)) {
                String chemin = enMemoire ? "en mémoire" : "en SQL";
                Map<String, Object> r = moteur.agregation().agreger(Session.SYSTEME, "vecteurs:Ligne", params, enMemoire);
                assertTrue(egal(attendues, r.get("rows")), () -> chemin + " : rangées attendues " + Json.ecrire(attendues) + ", obtenues " + Json.ecrire(r.get("rows")));
                assertEquals(((Number) vecteur.get("total")).intValue(), r.get("total"), chemin);
                assertEquals(vecteur.get("tronque"), r.get("truncated"), chemin);
                if (vecteur.containsKey("colonnes")) {
                    assertTrue(Vecteurs.memeJson(vecteur.get("colonnes"), Json.lire(Json.ecrire(r.get("columns")))),
                            () -> chemin + " : colonnes attendues " + Json.ecrire(vecteur.get("colonnes")) + ", obtenues " + Json.ecrire(r.get("columns")));
                }
            }
        } finally {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }

    /** Modèle des vecteurs (ressource produite par outils/modeles-de-test.sh) dans le fuseau du vecteur. */
    private static Modele modele(String fuseau) {
        try (InputStream flux = VecteursAgregatsTest.class.getResourceAsStream("/defar/agregats/modele.json")) {
            if (flux == null) {
                throw new IllegalStateException("ressource de test introuvable : /defar/agregats/modele.json (outils/modeles-de-test.sh)");
            }
            String texte = new String(flux.readAllBytes(), StandardCharsets.UTF_8).replace("\"timezone\": \"UTC\"", "\"timezone\": " + Json.citer(fuseau));
            return ChargeurModele.charger(new ByteArrayInputStream(texte.getBytes(StandardCharsets.UTF_8)));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static List<String> liste(Object valeur) {
        if (valeur == null) {
            return List.of();
        }
        return valeur instanceof List<?> l ? l.stream().map(String::valueOf).toList() : List.of(String.valueOf(valeur));
    }

    /** Remplace les identifiants des vecteurs (champ id et valeurs des relations service) par des UUID. */
    private static Object avecDesUuid(Object valeur) {
        if (valeur instanceof List<?> liste) {
            List<Object> sortie = new ArrayList<>();
            liste.forEach(x -> sortie.add(avecDesUuid(x)));
            return sortie;
        }
        if (valeur instanceof Map<?, ?> objet) {
            Map<String, Object> sortie = new LinkedHashMap<>();
            objet.forEach((cle, v) -> sortie.put((String) cle, ("id".equals(cle) || "service".equals(cle)) && v instanceof String id ? uuid(id) : avecDesUuid(v)));
            return sortie;
        }
        return valeur;
    }

    private static String uuid(String id) {
        StringBuilder hex = new StringBuilder();
        for (byte b : id.getBytes(StandardCharsets.UTF_8)) {
            hex.append(String.format("%02x", b));
        }
        String douze = ("000000000000" + hex).substring(hex.length());
        return "00000000-0000-0000-0000-" + douze;
    }

    /** Égalité des vecteurs : nombres par valeur, objets comparés sur les clés attendues (relation : id et _display). */
    private static boolean egal(Object attendu, Object obtenu) {
        if (attendu instanceof List<?> a) {
            if (!(obtenu instanceof List<?> b) || a.size() != b.size()) {
                return false;
            }
            for (int i = 0; i < a.size(); i++) {
                if (!egal(a.get(i), b.get(i))) {
                    return false;
                }
            }
            return true;
        }
        if (attendu instanceof Map<?, ?> a) {
            return obtenu instanceof Map<?, ?> b && a.entrySet().stream().allMatch(e -> egal(e.getValue(), b.get(e.getKey())));
        }
        if (attendu instanceof Number && obtenu instanceof Number) {
            return Vecteurs.memeJson(attendu, obtenu);
        }
        return attendu == null ? obtenu == null : attendu.equals(obtenu instanceof java.util.UUID u ? u.toString() : obtenu);
    }
}
