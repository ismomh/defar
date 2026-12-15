package defar.socle.api;

import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicBoolean;

import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.Modeles;

/**
 * Banc de la reprise de données sur PostgreSQL (docs/conception-reprise.md, section 10) : lots de 1 000 et 10 000
 * demandes fictives d'{@code epreuve-reprise}, produits hors du projet par {@code node scripts/fichiers-d-import-d-essai.mjs
 * --banc <dossier> <n>} et désignés par la variable {@code DEFAR_BANC_REPRISE} (le test est ignoré sans elle). Chaque
 * lot est contrôlé puis appliqué en trois passages, comme le banc de la référence : création, second passage du même
 * fichier (tout inchangé), lot corrigé (tout mis à jour). Cibles : 1 000 lignes contrôlées puis appliquées en 10 s,
 * 10 000 lignes en 60 s chacun ; un temps ne bloque qu'au-delà de trois fois sa cible.
 *
 * <p>Pendant l'application des 10 000 créations (un SAVEPOINT par ligne, section 18), une session de lecture
 * concurrente compte sans relâche les demandes de la table écrite ; ses temps sont comparés à ceux de la même lecture
 * à vide, juste avant. Ils sont rapportés, jamais bloquants : le repli de la section 18 se décide sur eux.
 */
class BancDeLaRepriseTest {

    private static final String DEMANDES = "/api/imports/fournitures/demandes";
    private static final int[] TAILLES = {1000, 10000};

    @Test
    void lesLotsDuBancTiennentLeursCibles() throws Exception {
        String variable = System.getenv("DEFAR_BANC_REPRISE");
        Assumptions.assumeTrue(variable != null && Files.isDirectory(Path.of(variable)), "DEFAR_BANC_REPRISE absente : banc de la reprise ignoré");
        Path dossier = Path.of(variable);
        Map<Integer, Map<String, Map<String, Long>>> mesures = new LinkedHashMap<>();
        Map<String, Object> lecture = new LinkedHashMap<>();
        for (int n : TAILLES) {
            Path creation = dossier.resolve("demandes-" + n + ".xlsx");
            Path corrige = dossier.resolve("demandes-" + n + "-corrige.xlsx");
            if (!Files.isRegularFile(creation) || !Files.isRegularFile(corrige)) {
                continue;
            }
            Map<String, Map<String, Long>> parPassage = new LinkedHashMap<>();
            mesures.put(n, parPassage);
            try (SocleDeTest socle = SocleDeTest.de("epreuve-reprise", Modeles.epreuveReprise(), new Ilots(List.of()))) {
                String table = Nommage.table(socle.moteur.modele().entite("fournitures:Demande"));
                Object[][] passages = {{"creation", creation, "created"}, {"inchange", creation, "unchanged"}, {"corrige", corrige, "updated"}};
                for (Object[] p : passages) {
                    String passage = (String) p[0];
                    ControleurApi.Depot depot = depot((Path) p[1]);
                    long t = System.nanoTime();
                    Reponse lot = socle.appeler("POST", DEMANDES + "/check", "zoe", depot);
                    long controle = millis(t);
                    assertEquals(201, lot.statut(), () -> Json.ecrire(lot.corps()).substring(0, 2000));
                    assertEquals(n, ((Number) valeur(lot, "counts." + p[2])).intValue(), () -> passage + " : " + Json.ecrire(valeur(lot, "counts")));

                    Lecteur lecteur = null;
                    if (n == 10000 && passage.equals("creation")) {
                        lecteur = new Lecteur(socle.schema(), table);
                        lecture.put("aVide", lecteur.aVide(50));
                        lecteur.demarrer();
                    }
                    t = System.nanoTime();
                    Reponse applique = socle.appeler("POST", DEMANDES + "/runs/" + valeur(lot, "id") + "/apply", "zoe", depot);
                    long application = millis(t);
                    if (lecteur != null) {
                        lecture.put("pendantLApplication", lecteur.arreter());
                    }
                    assertEquals(200, applique.statut(), () -> Json.ecrire(applique.corps()).substring(0, 2000));
                    parPassage.put(passage, Map.of("controle", controle, "application", application));
                }
            }
        }
        Assumptions.assumeFalse(mesures.isEmpty(), "aucun lot du banc dans " + dossier);
        System.out.println("# banc de la reprise (spring-react) : " + Json.ecrire(mesures));
        if (!lecture.isEmpty()) {
            System.out.println("# lecture concurrente pendant l'application de 10 000 créations : " + Json.ecrire(lecture));
        }
        if (mesures.containsKey(1000)) {
            mesures.get(1000).forEach((passage, m) -> assertTrue(m.get("controle") + m.get("application") <= 3 * 10_000L, "1 000 lignes, " + passage + " : " + m));
        }
        if (mesures.containsKey(10000)) {
            mesures.get(10000).forEach((passage, m) -> {
                assertTrue(m.get("controle") <= 3 * 60_000L, "contrôle de 10 000 lignes, " + passage + " : " + m);
                assertTrue(m.get("application") <= 3 * 60_000L, "application de 10 000 lignes, " + passage + " : " + m);
            });
        }
    }

    private static ControleurApi.Depot depot(Path fichier) throws IOException {
        ControleurApi.Depot d = new ControleurApi.Depot();
        d.put("name", fichier.getFileName().toString());
        d.put("contentType", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        d.put("content", Base64.getEncoder().encodeToString(Files.readAllBytes(fichier)));
        return d;
    }

    private static long millis(long depuis) {
        return (System.nanoTime() - depuis) / 1_000_000;
    }

    /** Session de lecture concurrente : compte les demandes de la table écrite, en boucle, sur sa propre connexion. */
    private static final class Lecteur {
        private final Connection connexion;
        private final String requete;
        private final AtomicBoolean actif = new AtomicBoolean(true);
        private CompletableFuture<List<Long>> boucle;

        Lecteur(String schema, String table) throws Exception {
            connexion = DriverManager.getConnection(BaseDeTest.adresseOuIgnorer());
            try (Statement s = connexion.createStatement()) {
                s.execute("SET search_path TO " + Nommage.citer(schema));
            }
            requete = "SELECT count(*) FROM " + Nommage.citer(table);
        }

        private long une() throws Exception {
            long t = System.nanoTime();
            try (Statement s = connexion.createStatement(); ResultSet r = s.executeQuery(requete)) {
                r.next();
            }
            return (System.nanoTime() - t) / 1_000;
        }

        Map<String, Object> aVide(int fois) throws Exception {
            List<Long> temps = new ArrayList<>();
            for (int i = 0; i < fois; i++) {
                temps.add(une());
            }
            return resume(temps);
        }

        void demarrer() {
            boucle = CompletableFuture.supplyAsync(() -> {
                List<Long> temps = new ArrayList<>();
                try {
                    while (actif.get()) {
                        temps.add(une());
                    }
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
                return temps;
            });
        }

        Map<String, Object> arreter() throws Exception {
            actif.set(false);
            List<Long> temps = boucle.join();
            connexion.close();
            return resume(temps);
        }

        /** Nombre de lectures, médiane, 95e centile et maximum, en microsecondes. */
        private static Map<String, Object> resume(List<Long> temps) {
            List<Long> tries = new ArrayList<>(temps);
            Collections.sort(tries);
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("lectures", tries.size());
            if (!tries.isEmpty()) {
                r.put("medianeUs", tries.get(tries.size() / 2));
                r.put("p95Us", tries.get(Math.min(tries.size() - 1, (int) Math.ceil(tries.size() * 0.95) - 1)));
                r.put("maxUs", tries.get(tries.size() - 1));
            }
            return r;
        }
    }
}
