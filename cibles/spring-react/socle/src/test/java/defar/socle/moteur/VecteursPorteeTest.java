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
import java.util.Set;
import java.util.TreeSet;
import java.util.function.BiPredicate;
import java.util.function.Consumer;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Fragment;
import defar.socle.donnees.Jointures;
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
 * Depuis l'étape 5, {@link #toutesLesFormesParLaPortee()} rejoue tous les ensembles (les quatre formes, dont
 * {@code { level }} et {@code all}) par les deux chemins de la portée d'un rôle sur une entité cloisonnée :
 * {@link Cloisonnement#ensemble} (l'ensemble calculé une fois par requête pour un enregistrement) et
 * {@link Cloisonnement#condition} (la condition SQL des listes et agrégats, sur une entité au chemin d'un segment et
 * sur une entité au chemin joint de deux segments) ; {@link #appartenances()} rejoue les vecteurs d'appartenance par
 * {@link Cloisonnement#couvre}. Les organisations des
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

    /** Rôle à portée de l'épreuve (sans {@code for}) dont la portée est remplacée par celle du vecteur. */
    private static final String A_PORTEE = "acces:responsable-materiel";
    private static final String EQUIPEMENT = "acces:Equipement";
    private static final String DEMANDE = "acces:DemandeMateriel";

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> toutesLesFormesParLaPortee() {
        Map<String, Object> doc = (Map<String, Object>) Json.lire(FICHIER);
        Map<String, List<Map<String, Object>>> organisations = (Map<String, List<Map<String, Object>>>) doc.get("organisations");
        List<Map<String, Object>> ensembles = (List<Map<String, Object>>) doc.get("ensembles");
        assertTrue(ensembles.stream().anyMatch(v -> v.get("portee") instanceof Map), "vecteur de niveau absent");
        assertTrue(ensembles.stream().anyMatch(v -> "all".equals(v.get("portee"))), "vecteur de la forme all absent");
        List<DynamicTest> tests = new ArrayList<>();
        for (String nom : organisations.keySet()) {
            List<Map<String, Object>> organisation = organisations.get(nom);
            List<Map<String, Object>> vecteurs = ensembles.stream().filter(v -> nom.equals(v.get("organisation"))).toList();
            tests.add(DynamicTest.dynamicTest("organisation « " + nom + " » : " + vecteurs.size() + " ensemble(s)",
                    () -> dansUneBase(organisation, List.of(), base -> vecteurs.forEach(v -> rejouerLaPortee(base, v, organisation)))));
        }
        return tests.stream();
    }

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> appartenances() {
        Map<String, Object> doc = (Map<String, Object>) Json.lire(FICHIER);
        Map<String, List<Map<String, Object>>> organisations = (Map<String, List<Map<String, Object>>>) doc.get("organisations");
        List<Map<String, Object>> appartenances = (List<Map<String, Object>>) doc.get("appartenances");
        assertTrue(appartenances.size() >= 20, "vecteurs d'appartenance introuvables ou incomplets");
        List<DynamicTest> tests = new ArrayList<>();
        for (String nom : organisations.keySet()) {
            List<Map<String, Object>> vecteurs = appartenances.stream().filter(v -> nom.equals(v.get("organisation"))).toList();
            // Personnes désignées par les chemins (beneficiaire.structure) : une fiche par identifiant, à sa structure.
            List<Map<String, Object>> designees = new ArrayList<>();
            for (Map<String, Object> v : vecteurs) {
                if (v.get("chemin") != null && ((Map<String, Object>) v.get("enregistrement")).get("beneficiaire") instanceof Map<?, ?> b) {
                    designees.add((Map<String, Object>) b);
                }
            }
            tests.add(DynamicTest.dynamicTest("organisation « " + nom + " » : " + vecteurs.size() + " appartenance(s)",
                    () -> dansUneBase(organisations.get(nom), designees, base -> vecteurs.forEach(v -> rejouerLAppartenance(base, v)))));
        }
        return tests.stream();
    }

    /** Base chargée d'une organisation : une fiche, un équipement et une demande par structure, et une demande sans demandeur. */
    private record Base(DriverManagerDataSource donnees, JdbcTemplate jdbc, Map<String, String> codeDe) {
    }

    private static void dansUneBase(List<Map<String, Object>> organisation, List<Map<String, Object>> designees, Consumer<Base> action) {
        String adresse = BaseDeTest.adresseOuIgnorer();
        String schema = BaseDeTest.nouveauSchema();
        JdbcTemplate administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        try {
            DriverManagerDataSource donnees = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
            JdbcTemplate jdbc = new JdbcTemplate(donnees);
            Modele modele = modeleAPortee("descendants");
            Magasin magasin = new Magasin(jdbc, new DataSourceTransactionManager(donnees), modele);
            Moteur moteur = new Moteur(modele, magasin, new Ilots(List.of()), MoteurDeProcessus::new, null);
            magasin.recreerSchema();
            Entite structures = modele.entite(STRUCTURE);
            String table = Nommage.table(structures);
            for (String contrainte : jdbc.queryForList("SELECT constraint_name FROM information_schema.table_constraints WHERE table_schema = ? AND table_name = ? "
                    + "AND constraint_type = 'FOREIGN KEY'", String.class, schema, table)) {
                jdbc.execute("ALTER TABLE " + Nommage.citer(table) + " DROP CONSTRAINT " + Nommage.citer(contrainte));
            }
            Map<String, String> codeDe = new LinkedHashMap<>();
            moteur.transaction(() -> {
                for (Map<String, Object> s : organisation) {
                    String id = (String) s.get("id");
                    codeDe.put(uuid(id), id);
                    magasin.inserer(structures, enregistrement(uuid(id), "code", id, "libelle", id, "niveau", s.get("niveau"),
                            "parent", s.get("parent") == null ? null : uuid((String) s.get("parent"))));
                    magasin.inserer(modele.entite(AGENT), enregistrement(uuid("agent " + id), "matricule", "P-" + id, "nomComplet", "Personne de " + id, "structure", uuid(id)));
                    magasin.inserer(modele.entite(EQUIPEMENT), enregistrement(uuid("equipement " + id), "libelle", id, "statut", "EN_SERVICE", "structure", uuid(id)));
                    magasin.inserer(modele.entite(DEMANDE), enregistrement(uuid("demande " + id), "objet", id, "quantite", 1, "statut", "BROUILLON", "demandeur", uuid("agent " + id)));
                }
                magasin.inserer(modele.entite(DEMANDE), enregistrement(uuid("demande sans demandeur"), "objet", "SANS", "quantite", 1, "statut", "BROUILLON", "demandeur", null));
                for (Map<String, Object> b : designees) {
                    Object structure = b.get("structure") instanceof Map<?, ?> lie ? lie.get("id") : b.get("structure");
                    magasin.inserer(modele.entite(AGENT), enregistrement(uuid("beneficiaire " + b.get("id")), "matricule", "B-" + b.get("id"), "nomComplet", "Bénéficiaire",
                            "structure", structure == null ? null : uuid((String) structure)));
                }
                return null;
            });
            action.accept(new Base(donnees, jdbc, codeDe));
        } finally {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }

    /** Moteur sur la base chargée, avec un modèle où le rôle {@link #A_PORTEE} porte la portée donnée. */
    private static Moteur moteurAPortee(Base base, Object portee) {
        Modele modele = modeleAPortee(portee);
        return new Moteur(modele, new Magasin(base.jdbc(), new DataSourceTransactionManager(base.donnees()), modele), new Ilots(List.of()), MoteurDeProcessus::new, null);
    }

    @SuppressWarnings("unchecked")
    private static void rejouerLaPortee(Base base, Map<String, Object> vecteur, List<Map<String, Object>> organisation) {
        String nom = (String) vecteur.get("nom");
        String rattachement = (String) vecteur.get("rattachement");
        String login = rattachement == null ? "SANS-FICHE" : "P-" + rattachement;
        Map<String, Object> attendu = (Map<String, Object>) vecteur.get("attendu");
        boolean tout = Boolean.TRUE.equals(attendu.get("tout"));
        Set<String> structures = tout ? new TreeSet<>(base.codeDe().values()) : new TreeSet<>((List<String>) attendu.get("structures"));
        Moteur moteur = moteurAPortee(base, vecteur.get("portee"));
        Modele modele = moteur.modele;
        moteur.transaction(() -> {
            Cloisonnement.Ensemble ensemble = moteur.cloisonnement().ensemble(A_PORTEE, login);
            assertEquals(tout, ensemble.tout(), nom + " : ensemble, forme « tout »");
            if (!tout) {
                Set<String> obtenu = new TreeSet<>();
                ensemble.structures().forEach(id -> obtenu.add(base.codeDe().getOrDefault(id, id)));
                assertEquals(structures, obtenu, nom + " : ensemble calculé pour un enregistrement");
            }
            // Condition SQL des listes : chemin d'un segment (Equipement.structure, colonne de la table même).
            assertEquals(structures, lignes(base, moteur, modele.entite(EQUIPEMENT), login, "libelle"), nom + " : condition SQL, chemin d'un segment");
            // Chemin joint (DemandeMateriel.demandeur.structure) ; la demande sans demandeur n'est vue que de « all ».
            Set<String> demandes = new TreeSet<>(structures);
            if (tout) {
                demandes.add("SANS");
            }
            assertEquals(demandes, lignes(base, moteur, modele.entite(DEMANDE), login, "objet"), nom + " : condition SQL, chemin joint");
            return null;
        });
    }

    /** Valeurs d'une colonne des lignes d'une entité que la condition de portée du rôle {@link #A_PORTEE} laisse passer. */
    private static Set<String> lignes(Base base, Moteur moteur, Entite entite, String login, String colonne) {
        Jointures jointures = new Jointures(moteur.modele, entite);
        Fragment condition = moteur.cloisonnement().condition(A_PORTEE, login, entite, jointures);
        String sql = "SELECT t0." + Nommage.citer(colonne) + " FROM " + jointures.origine() + jointures.sql() + " WHERE " + condition.sql();
        return new TreeSet<>(base.jdbc().queryForList(sql, String.class, condition.parametres().toArray()));
    }

    @SuppressWarnings("unchecked")
    private static void rejouerLAppartenance(Base base, Map<String, Object> vecteur) {
        String nom = (String) vecteur.get("nom");
        String rattachement = (String) vecteur.get("rattachement");
        String login = rattachement == null ? "SANS-FICHE" : "P-" + rattachement;
        Map<String, Object> enr = (Map<String, Object>) vecteur.get("enregistrement");
        Moteur moteur = moteurAPortee(base, vecteur.get("portee"));
        Map<String, Object> enregistrement = new LinkedHashMap<>();
        Entite entite;
        if (vecteur.get("chemin") != null) {
            assertEquals(List.of("beneficiaire", "structure"), vecteur.get("chemin"), nom + " : chemin attendu des vecteurs");
            entite = moteur.modele.entite(DEMANDE); // demandeur.structure, même forme que beneficiaire.structure
            Object beneficiaire = enr.get("beneficiaire");
            enregistrement.put("demandeur", beneficiaire instanceof Map<?, ?> b ? Map.of(Magasin.ID, uuid("beneficiaire " + b.get("id"))) : null);
        } else {
            entite = moteur.modele.entite(EQUIPEMENT);
            Object structure = enr.get("structure");
            if (structure instanceof Map<?, ?> lie) {
                enregistrement.put("structure", Map.of(Magasin.ID, uuid((String) lie.get("id"))));
            } else if (enr.containsKey("structure")) {
                enregistrement.put("structure", structure == null ? null : uuid((String) structure));
            }
        }
        boolean obtenu = moteur.transaction(() -> moteur.cloisonnement().couvre(A_PORTEE, login, entite, enregistrement));
        assertEquals(vecteur.get("attendu"), obtenu, nom);
    }

    /** Modèle de l'épreuve du cloisonnement, où le rôle {@link #A_PORTEE} porte la portée donnée (chaîne ou {@code { level }}). */
    @SuppressWarnings("unchecked")
    private static Modele modeleAPortee(Object portee) {
        Map<String, Object> doc = documentDeLEpreuve();
        Map<String, Object> roles = new LinkedHashMap<>((Map<String, Object>) doc.get("moduleRoles"));
        Map<String, Object> def = new LinkedHashMap<>((Map<String, Object>) roles.get(A_PORTEE));
        def.put("scope", portee);
        roles.put(A_PORTEE, def);
        doc.put("moduleRoles", roles);
        return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(doc).getBytes(StandardCharsets.UTF_8)));
    }

    private static Map<String, Object> enregistrement(String id, Object... paires) {
        Map<String, Object> enr = new LinkedHashMap<>();
        enr.put(Magasin.ID, id);
        enr.put(Magasin.VERSION, 1);
        for (int i = 0; i < paires.length; i += 2) {
            enr.put((String) paires[i], paires[i + 1]);
        }
        return enr;
    }

    /** Modèle de l'épreuve du cloisonnement, où les deux rôles réservés désignent la structure {@code cle}. */
    @SuppressWarnings("unchecked")
    private static Modele modele(String cle) {
        Map<String, Object> doc = documentDeLEpreuve();
        {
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
        }
    }

    /** Document du modèle résolu de l'épreuve du cloisonnement (outils/modeles-de-test.sh). */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> documentDeLEpreuve() {
        try (InputStream flux = VecteursPorteeTest.class.getResourceAsStream("/defar/epreuve-cloisonnement/modele.json")) {
            if (flux == null) {
                throw new IllegalStateException("ressource de test introuvable : /defar/epreuve-cloisonnement/modele.json (outils/modeles-de-test.sh)");
            }
            return new LinkedHashMap<>((Map<String, Object>) Json.lire(new String(flux.readAllBytes(), StandardCharsets.UTF_8)));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** UUID qui écrit le nom de la structure du vecteur (stable d'un appel à l'autre). */
    private static String uuid(String nom) {
        return java.util.UUID.nameUUIDFromBytes(nom.getBytes(StandardCharsets.UTF_8)).toString();
    }
}
