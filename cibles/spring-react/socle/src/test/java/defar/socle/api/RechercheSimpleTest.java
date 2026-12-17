package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Entite;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;

/**
 * Recherche simple ({@code q}) sur un texte d'affichage calculé (conges : {@code intitule} des demandes et des
 * soldes, {@code cat} du nom de l'agent, de dates et de l'année), en SQL, comparée à un oracle qui suit
 * {@code lister} du moteur de référence : sur chaque enregistrement que voit la persona, un chemin lisible
 * ({@code intitule}, puis les attributs de texte enregistrés) dont {@code String(valeur ?? '')}, en minuscules
 * ({@code toLowerCase}), contient le texte cherché en minuscules. Au-delà de 10 000 enregistrements, la
 * recherche traduite reste juste ; un calcul qui ne se traduit pas est cherché en mémoire, et refusé au-delà.
 */
class RechercheSimpleTest {

    private static final String D = "/api/data/conges/DemandeConge";
    private static final String S = "/api/data/conges/SoldeConge";
    /** Chemins de la recherche par défaut des deux entités : l'affichage calculé, puis les textes enregistrés. */
    private static final Map<String, List<String>> CHEMINS = Map.of(D, List.of("intitule", "motif", "motifRefus"), S, List.of("intitule"));
    private static final int AJOUTES = 10_500;

    private static SocleDeTest socle;
    private static SocleDeTest memoire;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.de("conges", Modeles.conges(), new Ilots(List.of()));
        memoire = SocleDeTest.de("conges", nonTraduisible(), new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
        if (memoire != null) {
            memoire.close();
        }
    }

    /** Même modèle, mais l'intitulé du solde passe par un opérateur que la base ne calcule pas ({@code if}) : même texte. */
    @SuppressWarnings("unchecked")
    private static Modele nonTraduisible() {
        Map<String, Object> modele;
        try (InputStream flux = RechercheSimpleTest.class.getResourceAsStream("/defar/conges/modele.json")) {
            modele = (Map<String, Object>) modifiable(Json.lire(flux));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        Map<String, Object> solde = (Map<String, Object>) ((Map<String, Object>) modele.get("entities")).get("conges:SoldeConge");
        Map<String, Object> intitule = (Map<String, Object>) ((Map<String, Object>) solde.get("members")).get("intitule");
        intitule.put("computed", Map.of("expr", Json.lire("{\"cat\":[{\"var\":\"agent.nomComplet\"},\" — \",{\"if\":[true,{\"var\":\"annee\"},\"\"]}]}")));
        return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(modele).getBytes(StandardCharsets.UTF_8)));
    }

    private static Object modifiable(Object valeur) {
        if (valeur instanceof Map<?, ?> table) {
            Map<String, Object> copie = new LinkedHashMap<>();
            table.forEach((cle, v) -> copie.put((String) cle, modifiable(v)));
            return copie;
        }
        if (valeur instanceof List<?> liste) {
            List<Object> copie = new ArrayList<>();
            liste.forEach(v -> copie.add(modifiable(v)));
            return copie;
        }
        return valeur;
    }

    // ---------------------------------------------------------------- oracle

    /** Tous les enregistrements que voit la persona (sans recherche), tels que les présente l'API. */
    private static List<Map<?, ?>> tous(SocleDeTest socle, String liste, String persona, Map<String, String> requete) {
        List<Map<?, ?>> tous = new ArrayList<>();
        for (int page = 1;; page++) {
            Map<String, String> parametres = new LinkedHashMap<>(requete);
            parametres.put("size", "200");
            parametres.put("page", String.valueOf(page));
            List<?> lus = items(socle.lire(liste, persona, parametres));
            lus.forEach(item -> tous.add((Map<?, ?>) item));
            if (lus.size() < 200) {
                return tous;
            }
        }
    }

    /** Identifiants que retient la référence : un membre présenté (donc lisible) dont le texte contient {@code q}, sans la casse. */
    private static Set<String> attendus(List<Map<?, ?>> visibles, List<String> chemins, String q) {
        String cherche = q.toLowerCase(Locale.ROOT);
        Set<String> ids = new TreeSet<>();
        for (Map<?, ?> item : visibles) {
            for (String chemin : chemins) {
                if (item.containsKey(chemin) && String.valueOf(item.get(chemin) == null ? "" : item.get(chemin)).toLowerCase(Locale.ROOT).contains(cherche)) {
                    ids.add((String) item.get("id"));
                    break;
                }
            }
        }
        return ids;
    }

    private static Set<String> trouves(SocleDeTest socle, String liste, String persona, String q, Map<String, String> requete) {
        Map<String, String> parametres = new LinkedHashMap<>(requete);
        parametres.put("q", q);
        Reponse reponse = socle.lire(liste, persona, parametres);
        assertEquals(200, reponse.statut(), () -> Json.ecrire(reponse.corps()));
        Set<String> ids = new TreeSet<>();
        for (Map<?, ?> item : tous(socle, liste, persona, parametres)) {
            ids.add((String) item.get("id"));
        }
        assertEquals(((Number) valeur(reponse, "total")).longValue(), ids.size(), "total et pages d'accord");
        return ids;
    }

    /** Textes à chercher tirés des données : morceaux d'intitulés, autrement écrits en casse, et quelques textes absents. */
    private static List<String> textesAChercher(List<Map<?, ?>> visibles) {
        Set<String> textes = new LinkedHashSet<>(List.of("a", "A", "É", "é", " du ", " DU 2027-0", "— 2027", "2027-02-08 au", "zzz", "%", "_", " ", "\\"));
        for (Map<?, ?> item : visibles) {
            String intitule = (String) item.get("intitule");
            if (intitule == null || intitule.length() < 6) {
                continue;
            }
            textes.add(intitule);
            textes.add(intitule.toUpperCase(Locale.ROOT));
            textes.add(intitule.substring(3, intitule.length() - 2));
            textes.add(intitule.substring(intitule.length() / 2).toUpperCase(Locale.ROOT));
        }
        return new ArrayList<>(textes);
    }

    private static void commeLaReference(SocleDeTest socle, String liste, String persona) {
        List<Map<?, ?>> visibles = tous(socle, liste, persona, Map.of());
        assertFalse(visibles.isEmpty(), persona + " voit des enregistrements");
        for (String q : textesAChercher(visibles)) {
            assertEquals(attendus(visibles, CHEMINS.get(liste), q), trouves(socle, liste, persona, q, Map.of()), () -> liste + " q=« " + q + " » (" + persona + ")");
        }
    }

    // ---------------------------------------------------------------- tests

    @Test
    void laRechercheParDefautParcourtLAffichageCalculeCommeLaReference() {
        for (String persona : List.of("khady", "awa", "moussa", "fatou")) {
            commeLaReference(socle, D, persona);
        }
        commeLaReference(socle, S, "khady");
        // Le nom de l'agent n'est dans aucun attribut de texte de la demande : seul l'intitulé calculé le donne.
        assertFalse(trouves(socle, D, "khady", "AWA DIOP DU", Map.of()).isEmpty());
        assertFalse(trouves(socle, S, "khady", "fatou ndiaye — 2027", Map.of()).isEmpty());
    }

    @Test
    void unCalculQuiNeSeTraduitPasEstChercheEnMemoireAvecLeMemeResultat() {
        List<Map<?, ?>> visibles = tous(memoire, S, "khady", Map.of());
        for (String q : textesAChercher(visibles)) {
            Set<String> enSql = trouves(socle, S, "khady", q, Map.of());
            assertEquals(attendus(visibles, CHEMINS.get(S), q), trouves(memoire, S, "khady", q, Map.of()), () -> "q=« " + q + " »");
            assertEquals(enSql.size(), trouves(memoire, S, "khady", q, Map.of()).size(), () -> "q=« " + q + " »");
        }
    }

    @Test
    void lesCheminsDeRechercheDUnEcranTraversentLaRelation() {
        // solde-list cherche dans « agent.nomComplet » (texte enregistré de l'agent, au bout de la relation).
        List<Map<?, ?>> visibles = tous(socle, S, "khady", Map.of("fields", "agent,agent.nomComplet"));
        for (String q : List.of("diop", "SARR", "a", "Ndiaye — ")) {
            Set<String> attendus = new TreeSet<>();
            for (Map<?, ?> item : visibles) {
                Object nom = ((Map<?, ?>) item.get("agent")).get("nomComplet");
                if (String.valueOf(nom).toLowerCase(Locale.ROOT).contains(q.toLowerCase(Locale.ROOT))) {
                    attendus.add((String) item.get("id"));
                }
            }
            assertEquals(attendus, trouves(socle, S, "khady", q, Map.of("screen", "conges:solde-list")), q);
        }
    }

    @Test
    void lesMinusculesSontCellesDeJavaScriptQuelleQueSoitLaLocaleDeLaBase() {
        // « ΟΔΟΣ » → « οδος » (sigma final), « İ » → « i̇ » (deux points de code) : toLowerCase de JavaScript, que
        // ni lower() d'une base en C.UTF-8 (« οδοσ », « i ») ni celui d'une base en C (rien) ne donnent.
        JdbcTemplate base = connexion(socle);
        Entite agent = socle.moteur.modele().entite("rh-socle:Agent");
        Entite demande = socle.moteur.modele().entite("conges:DemandeConge");
        base.update("UPDATE " + Nommage.citer(Nommage.table(agent)) + " SET " + Nommage.citer(Nommage.colonne(agent.membre("nomComplet")))
                + " = 'ΟΔΟΣ İlhan Diop' WHERE " + Nommage.citer(Nommage.colonne(agent.membre("matricule"))) + " = 'A001'");
        base.update("UPDATE " + Nommage.citer(Nommage.table(demande)) + " SET " + Nommage.citer(Nommage.colonne(demande.membre("motif"))) + " = 'ÉTÉ À ΑΘΗΝΑΣ'");
        try {
            for (String q : List.of("οδος", "ΟΔΟΣ", "οδοσ", "i̇lhan", "İLHAN", "ilhan", "été à αθηνας", "ete", "ÉTÉ")) {
                commeLaReferencePourUnTexte(D, "khady", q);
                commeLaReferencePourUnTexte(S, "khady", q);
            }
            assertFalse(trouves(socle, S, "khady", "οδος", Map.of()).isEmpty(), "sigma final");
            assertTrue(trouves(socle, S, "khady", "οδοσ", Map.of()).isEmpty(), "pas de sigma médian en fin de mot");
            assertTrue(trouves(socle, S, "khady", "ilhan", Map.of()).isEmpty(), "« İ » donne « i̇ », pas « i »");
            assertTrue(trouves(socle, D, "khady", "ete", Map.of()).isEmpty(), "les accents comptent");
            // Le filtre « in » (sous-chaîne sans la casse) suit les mêmes minuscules.
            Reponse filtree = socle.lire(D, "khady", Map.of("filter", "{\"in\":[\"αθηνας\",{\"var\":\"motif\"}]}", "size", "200"));
            assertEquals(tous(socle, D, "khady", Map.of()).size(), ((Number) valeur(filtree, "total")).intValue());
        } finally {
            socle.appeler("POST", "/api/essai/reinitialiser", null, null);
        }
    }

    private static void commeLaReferencePourUnTexte(String liste, String persona, String q) {
        assertEquals(attendus(tous(socle, liste, persona, Map.of()), CHEMINS.get(liste), q), trouves(socle, liste, persona, q, Map.of()), () -> liste + " q=« " + q + " »");
    }

    @Test
    void auDelaDeDixMilleEnregistrementsLaRechercheTraduiteResteJuste() {
        List<String> agents = ajouterDesSoldes(socle);
        try {
            long total = ((Number) valeur(socle.lire(S, "khady"), "total")).longValue();
            assertTrue(total > 10_000, "plus de 10 000 soldes : " + total);
            // « — 10012 » : les années 100120 à 100129, une ligne chacune.
            assertEquals(10, trouves(socle, S, "khady", "— 10012", Map.of()).size());
            // Nom d'un agent en capitales et début d'année : les lignes de cet agent dont l'année commence par 1000.
            for (int a = 0; a < agents.size(); a++) {
                int rang = a;
                long attendu = java.util.stream.IntStream.range(0, 100).filter(i -> i % agents.size() == rang).count();
                String q = agents.get(a).toUpperCase(Locale.ROOT) + " — 1000";
                Reponse reponse = socle.lire(S, "khady", Map.of("q", q, "size", "200"));
                assertEquals(attendu, ((Number) valeur(reponse, "total")).longValue(), q);
                for (Object item : items(reponse)) {
                    assertTrue(((String) ((Map<?, ?>) item).get("_display")).toLowerCase(Locale.ROOT).contains(q.toLowerCase(Locale.ROOT)));
                }
            }
            // Avec un tri et une page : le total et les lignes restent ceux de la base.
            Reponse page = socle.lire(S, "khady", Map.of("q", "— 1049", "sort", "-annee", "size", "5", "page", "2"));
            assertEquals(100, ((Number) valeur(page, "total")).longValue());
            assertEquals(List.of("104994", "104993", "104992", "104991", "104990"),
                    items(page).stream().map(item -> String.valueOf(((Map<?, ?>) item).get("annee"))).toList());
        } finally {
            socle.appeler("POST", "/api/essai/reinitialiser", null, null);
        }
    }

    @Test
    void auDelaDeDixMilleEnregistrementsUnCalculNonTraduitEstRefuseSaufListeRestreinte() {
        ajouterDesSoldes(memoire);
        try {
            refus(memoire.lire(S, "khady", Map.of("q", "— 10012")), 400, "bad-request",
                    "filtre, tri ou recherche sur un attribut calculé : " + (AJOUTES + 6) + " enregistrements à examiner, au plus 10000 ;"
                            + " restreignez d'abord la liste sur des attributs enregistrés");
            // Restreinte d'abord par un filtre traduit (attribut enregistré), la recherche en mémoire répond.
            Map<String, String> restreinte = Map.of("filter", "{\"<\":[{\"var\":\"annee\"},101000]}");
            assertEquals(10, trouves(memoire, S, "khady", "— 10012", restreinte).size());
            assertEquals(trouves(socle, S, "khady", "fatou", Map.of()).size(), trouves(memoire, S, "khady", "fatou", Map.of("filter", "{\"<\":[{\"var\":\"annee\"},100000]}")).size());
        } finally {
            memoire.appeler("POST", "/api/essai/reinitialiser", null, null);
        }
    }

    // ---------------------------------------------------------------- données ajoutées

    private static JdbcTemplate connexion(SocleDeTest socle) {
        String adresse = BaseDeTest.adresseOuIgnorer();
        return new JdbcTemplate(new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + socle.schema()));
    }

    /**
     * Ajoute {@value #AJOUTES} soldes, années 100000 à 110499, agents pris à tour de rôle, en copiant un solde
     * existant ; rend les noms des agents, dans l'ordre du tour.
     */
    private static List<String> ajouterDesSoldes(SocleDeTest socle) {
        JdbcTemplate base = connexion(socle);
        Modele modele = socle.moteur.modele();
        Entite solde = modele.entite("conges:SoldeConge");
        Entite agent = modele.entite("rh-socle:Agent");
        String table = Nommage.table(solde);
        String colonneAgent = Nommage.colonne(solde.membre("agent"));
        String colonneAnnee = Nommage.colonne(solde.membre("annee"));
        List<Map<String, Object>> lignes = base.queryForList("SELECT " + Nommage.citer(Nommage.ID) + " AS id, " + Nommage.citer(Nommage.colonne(agent.membre("nomComplet")))
                + " AS nom FROM " + Nommage.citer(Nommage.table(agent)) + " ORDER BY " + Nommage.citer(Nommage.colonne(agent.membre("matricule"))));
        List<String> noms = lignes.stream().map(l -> (String) l.get("nom")).toList();
        String ids = lignes.stream().map(l -> "'" + l.get("id") + "'::uuid").collect(Collectors.joining(", "));
        List<String> colonnes = base.queryForList("SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ? ORDER BY ordinal_position",
                String.class, table).stream().filter(c -> !c.equals(Nommage.ORDRE)).toList();
        String choix = colonnes.stream().map(c -> {
            if (c.equals(Nommage.ID)) {
                return "gen_random_uuid()";
            }
            if (c.equals(colonneAgent)) {
                return "(ARRAY[" + ids + "])[g % " + lignes.size() + " + 1]";
            }
            if (c.equals(colonneAnnee)) {
                return "100000 + g";
            }
            return "s." + Nommage.citer(c);
        }).collect(Collectors.joining(", "));
        String liste = colonnes.stream().map(Nommage::citer).collect(Collectors.joining(", "));
        base.update("INSERT INTO " + Nommage.citer(table) + " (" + liste + ") SELECT " + choix + " FROM (SELECT * FROM " + Nommage.citer(table)
                + " LIMIT 1) s, generate_series(0, " + (AJOUTES - 1) + ") g");
        return noms;
    }
}
