package defar.socle.moteur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.BiPredicate;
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
import defar.socle.modele.Entite;
import defar.socle.modele.Modele;
import defar.socle.processus.MoteurDeProcessus;

/**
 * Conformité de la portée calculée en base (docs/conception-cloisonnement.md, décision 10 ; section 14,
 * « vecteurs portee.json, joués par les deux moteurs ») : les ensembles de {@code tests/vecteurs/portee.json} des
 * formes {@code structure} et {@code descendants} (dont la boucle de deux structures, la structure parente
 * d'elle-même, l'orpheline et la profondeur 4) sont rejoués contre une vraie base PostgreSQL, par les deux chemins
 * du socle qui servent la condition {@code for} :
 * <ul>
 * <li>{@link Magasin#descendants} (fermeture par {@code WITH RECURSIVE … UNION}) pour la forme {@code descendants} ;</li>
 * <li>{@link Rattachements#filtre()} : un rôle réservé à la structure de rattachement du vecteur (avec
 * {@code includeDescendants} pour {@code descendants}, sans pour {@code structure}) vaut pour une personne rattachée
 * à chaque structure de l'organisation exactement quand celle-ci est dans l'ensemble attendu ; une personne sans
 * fiche (rattachement absent) n'en a aucun.</li>
 * </ul>
 * Les formes {@code { level }} et {@code all} viendront avec {@code dataScope} (étape 5). Les organisations des
 * vecteurs sont chargées dans l'entité des structures de l'épreuve du cloisonnement, sans contrainte de clé
 * étrangère sur {@code parent} : des données chargées en SQL peuvent contenir une boucle ou une orpheline malgré la
 * garde de l'écriture (section 7), et le calcul doit s'y arrêter.
 */
class VecteursPorteeTest {

    private static final Path FICHIER = Path.of("..", "..", "..", "tests", "vecteurs", "portee.json");
    private static final String STRUCTURE = "rh-socle:Structure";
    private static final String AGENT = "rh-socle:Agent";
    /** Rôles de l'épreuve dont la clé de {@code for} est remplacée par la structure de rattachement du vecteur. */
    private static final String AVEC_DESCENDANTS = "acces:demandeur-nord";
    private static final String SANS_DESCENDANTS = "acces:responsable-nord";

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> structureEtDescendantsEnBase() {
        Map<String, Object> doc = (Map<String, Object>) Json.lire(FICHIER);
        Map<String, List<Map<String, Object>>> organisations = (Map<String, List<Map<String, Object>>>) doc.get("organisations");
        List<Map<String, Object>> ensembles = ((List<Map<String, Object>>) doc.get("ensembles")).stream()
                .filter(v -> "structure".equals(v.get("portee")) || "descendants".equals(v.get("portee"))).toList();
        assertTrue(ensembles.size() >= 12, "vecteurs de portée introuvables ou incomplets");
        assertTrue(ensembles.stream().anyMatch(v -> "boucle".equals(v.get("organisation"))), "vecteur de boucle absent");
        assertTrue(ensembles.stream().anyMatch(v -> "ORPHELINE".equals(v.get("rattachement"))), "vecteur d'orpheline absent");
        return ensembles.stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> rejouer(v, organisations.get((String) v.get("organisation")))));
    }

    @SuppressWarnings("unchecked")
    private static void rejouer(Map<String, Object> vecteur, List<Map<String, Object>> organisation) {
        String rattachement = (String) vecteur.get("rattachement");
        boolean descendants = "descendants".equals(vecteur.get("portee"));
        Set<String> attendu = new TreeSet<>((List<String>) ((Map<String, Object>) vecteur.get("attendu")).get("structures"));
        Modele modele = modele(rattachement == null ? "AUCUNE" : rattachement);
        String adresse = BaseDeTest.adresseOuIgnorer();
        String schema = BaseDeTest.nouveauSchema();
        JdbcTemplate administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        try {
            DriverManagerDataSource donnees = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
            JdbcTemplate jdbc = new JdbcTemplate(donnees);
            Magasin magasin = new Magasin(jdbc, new DataSourceTransactionManager(donnees), modele);
            Moteur moteur = new Moteur(modele, magasin, new Ilots(List.of()), MoteurDeProcessus::new, null);
            magasin.recreerSchema();
            Entite structures = modele.entite(STRUCTURE);
            Entite agents = modele.entite(AGENT);
            String table = Nommage.table(structures);
            for (String contrainte : jdbc.queryForList("SELECT constraint_name FROM information_schema.table_constraints WHERE table_schema = ? AND table_name = ? "
                    + "AND constraint_type = 'FOREIGN KEY'", String.class, schema, table)) {
                jdbc.execute("ALTER TABLE " + Nommage.citer(table) + " DROP CONSTRAINT " + Nommage.citer(contrainte));
            }
            moteur.transaction(() -> {
                for (Map<String, Object> s : organisation) {
                    String id = (String) s.get("id");
                    Map<String, Object> enr = new LinkedHashMap<>();
                    enr.put(Magasin.ID, uuid(id));
                    enr.put(Magasin.VERSION, 1);
                    enr.put("code", id);
                    enr.put("libelle", id);
                    enr.put("parent", s.get("parent") == null ? null : uuid((String) s.get("parent")));
                    magasin.inserer(structures, enr);
                    Map<String, Object> agent = new LinkedHashMap<>();
                    agent.put(Magasin.ID, uuid("agent " + id));
                    agent.put(Magasin.VERSION, 1);
                    agent.put("matricule", "P-" + id);
                    agent.put("nomComplet", "Personne de " + id);
                    agent.put("structure", uuid(id));
                    magasin.inserer(agents, agent);
                }
                return null;
            });
            Map<String, String> codeDe = new LinkedHashMap<>();
            organisation.forEach(s -> codeDe.put(uuid((String) s.get("id")), (String) s.get("id")));
            moteur.transaction(() -> {
                if (descendants && rattachement != null) {
                    Set<String> obtenu = new TreeSet<>();
                    magasin.descendants(structures, structures.membre("parent"), uuid(rattachement)).forEach(id -> obtenu.add(codeDe.getOrDefault(id, id)));
                    assertEquals(attendu, obtenu, "Magasin.descendants depuis " + rattachement);
                }
                String role = descendants ? AVEC_DESCENDANTS : SANS_DESCENDANTS;
                BiPredicate<String, String> vaut = moteur.rattachements().filtre();
                Set<String> obtenu = new TreeSet<>();
                for (Map<String, Object> s : organisation) {
                    if (vaut.test("P-" + s.get("id"), role)) {
                        obtenu.add((String) s.get("id"));
                    }
                }
                assertEquals(attendu, obtenu, "personnes pour qui vaut le rôle réservé à " + rattachement + (descendants ? ", includeDescendants" : ""));
                assertEquals(false, vaut.test("SANS-FICHE", role), "une personne sans fiche n'a pas le rôle réservé");
                return null;
            });
        } finally {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }

    /** Modèle de l'épreuve du cloisonnement, où les deux rôles réservés désignent la structure {@code cle}. */
    @SuppressWarnings("unchecked")
    private static Modele modele(String cle) {
        try (InputStream flux = VecteursPorteeTest.class.getResourceAsStream("/defar/epreuve-cloisonnement/modele.json")) {
            if (flux == null) {
                throw new IllegalStateException("ressource de test introuvable : /defar/epreuve-cloisonnement/modele.json (outils/modeles-de-test.sh)");
            }
            Map<String, Object> doc = new LinkedHashMap<>((Map<String, Object>) Json.lire(new String(flux.readAllBytes(), StandardCharsets.UTF_8)));
            Map<String, Object> roles = new LinkedHashMap<>((Map<String, Object>) doc.get("moduleRoles"));
            doc.put("moduleRoles", roles);
            for (String role : List.of(AVEC_DESCENDANTS, SANS_DESCENDANTS)) {
                Map<String, Object> condition = new LinkedHashMap<>((Map<String, Object>) ((Map<String, Object>) roles.get(role)).get("for"));
                condition.put("structure", cle);
                condition.put("includeDescendants", AVEC_DESCENDANTS.equals(role));
                Map<String, Object> def = new LinkedHashMap<>((Map<String, Object>) roles.get(role));
                def.put("for", condition);
                roles.put(role, def);
            }
            return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(doc).getBytes(StandardCharsets.UTF_8)));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** UUID qui écrit le nom de la structure du vecteur (stable d'un appel à l'autre). */
    private static String uuid(String nom) {
        return java.util.UUID.nameUUIDFromBytes(nom.getBytes(StandardCharsets.UTF_8)).toString();
    }
}
