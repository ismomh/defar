package defar.socle.processus;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Supplier;

import org.flywaydb.core.api.callback.Callback;
import org.flywaydb.core.api.callback.Context;
import org.flywaydb.core.api.callback.Event;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import defar.socle.api.Routeur;
import defar.socle.donnees.Nommage;
import defar.socle.json.Json;
import defar.socle.modele.Entite;
import defar.socle.modele.Modele;

/**
 * Répétition d'une mise à jour (profil {@code repetition}, docs/conception-mise-a-jour.md, M9) : cette version démarre sur
 * une copie de la base en service, sans rien envoyer ni traiter d'échéance, compte ce que la migration a changé, relit
 * chaque dossier en cours comme la personne qui l'attend, puis s'arrête.
 *
 * <p>Le compte rendu ({@code defar-repetition/1}, une ligne de la sortie standard) ne porte que des noms du modèle, des
 * nombres et des durées : <b>jamais une valeur saisie</b>. Il est relu par {@code src/mise-a-jour/repetition.js}.
 */
public final class Repetition implements Callback, ApplicationRunner {

    /** Marque de la ligne du compte rendu, que cherche {@code exploitation/repeter.sh}. */
    public static final String MARQUE = "DEFAR-REPETITION ";
    static final String FORMAT = "defar-repetition/1";

    private final Map<String, Object> feuille;
    private final Supplier<Moyens> moyens;
    private Modele modele;
    private JdbcTemplate jdbc;
    private Routeur routeur;

    /** Tables de la base de départ, par numéro interne : il survit à un changement de nom. */
    private final Map<Long, String> tables = new LinkedHashMap<>();
    private final Map<Long, Integer> avant = new LinkedHashMap<>();
    private final Map<Long, Integer> apres = new LinkedHashMap<>();
    private final Map<Long, String> tablesApres = new LinkedHashMap<>();
    private final List<Map<String, Object>> questions = new ArrayList<>();
    private int ouvertsAvant;
    private int ouvertsApres;
    private long dernierActe;
    private long debut;
    private long migre;

    /** Ce qui n'existe qu'une fois la base migrée. */
    public record Moyens(Modele modele, JdbcTemplate jdbc, Routeur routeur) {
    }

    /**
     * @param feuille ce qu'il faut compter ({@code defar/repetition.json}, écrit à la fabrication)
     * @param moyens  demandés après la migration seulement : ils en dépendent, et la migration appelle cette classe
     */
    public Repetition(Map<String, Object> feuille, Supplier<Moyens> moyens) {
        this.feuille = feuille;
        this.moyens = moyens;
    }

    // ---------------------------------------------------------------- pendant la migration

    @Override
    public boolean supports(Event event, Context context) {
        return event == Event.BEFORE_MIGRATE || event == Event.AFTER_MIGRATE;
    }

    @Override
    public boolean canHandleInTransaction(Event event, Context context) {
        return true;
    }

    @Override
    public void handle(Event event, Context context) {
        JdbcTemplate base = new JdbcTemplate(new SingleConnectionDataSource(context.getConnection(), true));
        if (event == Event.BEFORE_MIGRATE) {
            compterLesTables(base, tables, avant);
            ouvertsAvant = tables.containsValue(Nommage.TABLE_APPROBATIONS) ? circuitsOuverts(base) : 0;
            dernierActe = tables.containsValue(Nommage.TABLE_HISTORIQUE)
                    ? base.queryForObject("SELECT COALESCE(max(\"rang\"), 0) FROM " + citer(Nommage.TABLE_HISTORIQUE), Long.class) : 0;
            for (Object q : Workflows.liste(feuille.get("questions"))) {
                Map<String, Object> question = new LinkedHashMap<>();
                question.put("question", Workflows.objet(q).get("question"));
                question.put("records", compter(base, Workflows.objetOuNul(Workflows.objet(q).get("count"))));
                questions.add(question);
            }
            debut = System.nanoTime();
        } else {
            migre = System.nanoTime();
            compterLesTables(base, tablesApres, apres);
            ouvertsApres = circuitsOuverts(base);
        }
    }

    @Override
    public String getCallbackName() {
        return "defar-repetition";
    }

    private static void compterLesTables(JdbcTemplate base, Map<Long, String> noms, Map<Long, Integer> comptes) {
        base.query("SELECT c.oid, c.relname FROM pg_class c WHERE c.relnamespace = current_schema()::regnamespace AND c.relkind = 'r' ORDER BY c.relname",
                ligne -> {
                    noms.put(ligne.getLong(1), ligne.getString(2));
                });
        noms.forEach((id, nom) -> comptes.put(id, base.queryForObject("SELECT count(*) FROM " + citer(nom), Integer.class)));
    }

    private static int circuitsOuverts(JdbcTemplate base) {
        return base.queryForObject("SELECT count(*) FROM " + citer(Nommage.TABLE_APPROBATIONS) + " WHERE \"statut\" = ?", Integer.class, Approbation.OUVERTE);
    }

    /** Enregistrements que touche une question, dans la base de départ ; {@code null} si rien ne s'y compte. */
    private Integer compter(JdbcTemplate base, Map<String, Object> quoi) {
        if (quoi == null || "approvals".equals(quoi.get("what"))) {
            return null; // les circuits se comptent après la migration, sous leurs noms d'aujourd'hui
        }
        if ("value".equals(quoi.get("what"))) {
            int total = 0;
            for (Object champ : Workflows.liste(quoi.get("fields"))) {
                total += base.queryForObject("SELECT count(*) FROM " + table(Workflows.objet(champ)) + " WHERE " + colonne(Workflows.objet(champ)) + " = ?",
                        Integer.class, quoi.get("value"));
            }
            return total;
        }
        String condition = switch (Workflows.texte(quoi.get("what"))) {
            case "filled" -> " WHERE " + colonne(quoi) + " IS NOT NULL";
            case "empty" -> " WHERE " + colonne(quoi) + " IS NULL";
            case "deleted" -> " WHERE " + citer(Nommage.SUPPRIME);
            default -> "";
        };
        return base.queryForObject("SELECT count(*) FROM " + table(quoi) + condition, Integer.class);
    }

    private static String table(Map<String, Object> quoi) {
        return citer(Nommage.identifiant(Workflows.texte(quoi.get("module")), Workflows.texte(quoi.get("entity"))));
    }

    private static String colonne(Map<String, Object> quoi) {
        return citer(Nommage.colonne(Workflows.texte(quoi.get("member")), Boolean.TRUE.equals(quoi.get("link"))));
    }

    private static String citer(String nom) {
        return Nommage.citer(nom);
    }

    // ---------------------------------------------------------------- une fois l'application démarrée

    @Override
    public void run(ApplicationArguments arguments) {
        // Une seule écriture : la ligne ne se mêle pas à celles du journal.
        System.out.print("\n" + MARQUE + Json.ecrire(compteRendu()) + "\n");
        System.out.flush();
    }

    /** Compte rendu de la répétition. Les circuits retrouvent tous leur définition : sinon l'application n'aurait pas démarré. */
    Map<String, Object> compteRendu() {
        modele = moyens.get().modele();
        jdbc = moyens.get().jdbc();
        routeur = moyens.get().routeur();
        Set<String> ecarts = new LinkedHashSet<>();
        List<Map<String, Object>> lignes = comparerLesTables(ecarts);
        int clos = actes("closed");
        int gardes = ouvertsApres;
        if (ouvertsAvant != gardes + clos) {
            ecarts.add("approvals");
        }
        Map<String, Object> circuits = new LinkedHashMap<>();
        circuits.put("before", ouvertsAvant);
        circuits.put("kept", gardes);
        circuits.put("closed", clos);
        circuits.put("reopened", circuitsOuverts(jdbc) - gardes);
        circuits.put("moved", actes("migrated"));

        Map<String, Object> compteRendu = new LinkedHashMap<>();
        compteRendu.put("format", FORMAT);
        for (String cle : List.of("application", "from", "to", "plan")) {
            compteRendu.put(cle, feuille.get(cle));
        }
        compteRendu.put("at", Instant.now().toString());
        compteRendu.put("durations", Map.of("migration", (migre - debut) / 1_000_000, "start", (System.nanoTime() - migre) / 1_000_000));
        compteRendu.put("tables", lignes);
        compteRendu.put("approvals", circuits);
        compteRendu.put("reading", relire(ecarts));
        compteRendu.put("states", etatsSansAction());
        compteRendu.put("questions", questionsComptees());
        compteRendu.put("problems", List.copyOf(ecarts));
        compteRendu.put("succeeded", ecarts.isEmpty());
        return compteRendu;
    }

    /** Une table retirée l'est par une décision de l'analyste : la migration ne se joue pas sans. Les tables du système suivent leurs propres règles. */
    private List<Map<String, Object>> comparerLesTables(Set<String> ecarts) {
        Map<String, Map<String, Object>> parNom = new TreeMap<>();
        Set<Long> toutes = new LinkedHashSet<>(tables.keySet());
        toutes.addAll(tablesApres.keySet());
        for (Long id : toutes) {
            String nom = tablesApres.getOrDefault(id, tables.get(id));
            if (nom.startsWith("defar_") || nom.startsWith("flyway_")) {
                continue;
            }
            Map<String, Object> ligne = new LinkedHashMap<>();
            ligne.put("table", nom);
            ligne.put("before", avant.get(id));
            ligne.put("after", apres.get(id));
            parNom.put(nom, ligne);
            if (avant.get(id) != null && apres.get(id) != null && !avant.get(id).equals(apres.get(id)) && !effaceLesSupprimes(nom, avant.get(id) - apres.get(id))) {
                ecarts.add("rows");
            }
        }
        return List.copyOf(parNom.values());
    }

    /** Des enregistrements déjà supprimés, effacés pour de bon parce que l'analyste l'a décidé : la différence est exactement leur nombre. */
    private boolean effaceLesSupprimes(String table, int disparus) {
        List<?> posees = Workflows.liste(feuille.get("questions"));
        for (int i = 0; i < posees.size(); i++) {
            Map<String, Object> quoi = Workflows.objetOuNul(Workflows.objet(posees.get(i)).get("count"));
            if (quoi != null && "deleted".equals(quoi.get("what")) && Integer.valueOf(disparus).equals(questions.get(i).get("records"))
                    && citer(table).equals(citer(tableActuelle(Workflows.texte(quoi.get("module")), Workflows.texte(quoi.get("entity")))))) {
                return true;
            }
        }
        return false;
    }

    /** Nom d'aujourd'hui de la table d'une entité de départ. */
    private String tableActuelle(String module, String entite) {
        String depart = Nommage.identifiant(module, entite);
        return tables.entrySet().stream().filter(t -> t.getValue().equals(depart)).map(t -> tablesApres.getOrDefault(t.getKey(), depart)).findFirst().orElse(depart);
    }

    /** Actes que la mise à jour a inscrits à l'historique : circuits clos ({@code closed}) ou enregistrements déplacés ({@code migrated}). */
    private int actes(String sorte) {
        return jdbc.queryForObject("SELECT count(*) FROM " + citer(Nommage.TABLE_HISTORIQUE) + " WHERE \"source\" = 'update' AND \"sorte\" = ? AND \"rang\" > ?",
                Integer.class, sorte, dernierActe);
    }

    private List<Map<String, Object>> questionsComptees() {
        List<?> posees = Workflows.liste(feuille.get("questions"));
        for (int i = 0; i < posees.size(); i++) {
            Map<String, Object> quoi = Workflows.objetOuNul(Workflows.objet(posees.get(i)).get("count"));
            if (quoi != null && "approvals".equals(quoi.get("what"))) {
                questions.get(i).put("records", jdbc.queryForObject("SELECT count(*) FROM " + citer(Nommage.TABLE_APPROBATIONS) + " a WHERE a.\"entite\" = ? AND a.\"transition\" = ?"
                        + " AND (a.\"statut\" = ? AND a.\"definition\" = ? OR EXISTS (SELECT 1 FROM " + citer(Nommage.TABLE_HISTORIQUE)
                        + " h WHERE h.\"circuit_ouvert\" = a.\"id\" AND h.\"source\" = 'update' AND h.\"sorte\" = 'closed' AND h.\"rang\" > ?))",
                        Integer.class, quoi.get("entity"), quoi.get("transition"), Approbation.OUVERTE, feuille.get("from"), dernierActe));
            }
        }
        return questions;
    }

    /** « Mes tâches » de chaque approbateur attendu, puis la fiche de chaque dossier en cours, lue par l'un d'eux. */
    private Map<String, Object> relire(Set<String> ecarts) {
        Map<String, String> lecteurs = new LinkedHashMap<>();
        Set<String> personnes = new LinkedHashSet<>();
        for (Approbation a : new Approbations(jdbc).toutesOuvertes()) {
            Entite e = modele.entites().get(a.entite);
            if (e == null || supprime(e, a.enregistrement)) {
                continue;
            }
            List<String> attendus = a.etapes.stream().filter(s -> Approbation.Etape.OUVERTE.equals(s.statut)).flatMap(s -> s.approbateurs.stream()).toList();
            personnes.addAll(attendus);
            if (!attendus.isEmpty()) {
                lecteurs.put("/api/data/" + e.module() + "/" + e.nom() + "/" + a.enregistrement, attendus.getFirst());
            }
        }
        int taches = 0;
        for (String personne : personnes) {
            taches += lisible("/api/tasks", personne) ? 0 : 1;
        }
        int dossiers = 0;
        for (Map.Entry<String, String> l : lecteurs.entrySet()) {
            dossiers += lisible(l.getKey(), l.getValue()) ? 0 : 1;
        }
        if (taches > 0) {
            ecarts.add("tasks");
        }
        if (dossiers > 0) {
            ecarts.add("records");
        }
        Map<String, Object> lecture = new LinkedHashMap<>();
        lecture.put("people", personnes.size());
        lecture.put("unreadableTasks", taches);
        lecture.put("records", lecteurs.size());
        lecture.put("unreadableRecords", dossiers);
        return lecture;
    }

    private boolean lisible(String chemin, String personne) {
        return routeur.traiter(new Routeur.Appel("GET", chemin, Map.of(), null, personne)).statut() == 200;
    }

    private boolean supprime(Entite e, String enregistrement) {
        return jdbc.queryForObject("SELECT count(*) FROM " + citer(Nommage.table(e)) + " t WHERE t." + citer(Nommage.ID) + " = CAST(? AS uuid)"
                + (e.comportements().suppressionLogique() ? " AND NOT t." + citer(Nommage.SUPPRIME) : ""), Integer.class, enregistrement) == 0;
    }

    /** États, ni finaux ni quittés par une action, où se trouvent des enregistrements : déjà ainsi avant, ou accepté par l'analyste. */
    private List<Map<String, Object>> etatsSansAction() {
        List<Map<String, Object>> bloques = new ArrayList<>();
        for (Map<String, Object> w : modele.workflows()) {
            Set<String> admis = new LinkedHashSet<>(Workflows.textes(w.get("final")));
            Workflows.liste(w.get("transitions")).forEach(t -> admis.addAll(Workflows.textes(Workflows.objet(t).get("from"))));
            Entite e = modele.entite(Workflows.texte(w.get("entity")));
            String champ = "t." + citer(Nommage.colonne(e.membre(Workflows.texte(w.get("stateField")))));
            jdbc.query("SELECT " + champ + ", count(*) FROM " + citer(Nommage.table(e)) + " t WHERE " + champ + " IS NOT NULL"
                    + (e.comportements().suppressionLogique() ? " AND NOT t." + citer(Nommage.SUPPRIME) : "") + " GROUP BY 1 ORDER BY 1", ligne -> {
                        if (!admis.contains(ligne.getString(1))) {
                            Map<String, Object> bloque = new LinkedHashMap<>();
                            bloque.put("workflow", w.get("id"));
                            bloque.put("state", ligne.getString(1));
                            bloque.put("records", ligne.getInt(2));
                            bloques.add(bloque);
                        }
                    });
        }
        return bloques;
    }
}
