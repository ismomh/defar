package defar.socle.moteur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.Consumer;
import java.util.stream.LongStream;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.modele.Modeles;
import defar.socle.vecteurs.Vecteurs;

/**
 * Conformité de la référence séquentielle (docs/conception-documents.md, section 9 et étape 8) : les vecteurs de
 * {@code tests/vecteurs/numerotation.json}, rejoués par {@link Numerotation} (formats, rendus, relectures strictes,
 * période d'un instant dans le fuseau de l'application) et, pour les compteurs, contre une vraie base PostgreSQL
 * ({@code defar_compteur}) : une ligne chargée porte le compteur de sa période au plus grand rang lu
 * ({@link Magasin#porterCompteur}, comme {@link Moteur#porterCompteurs}), chaque attribution avance le compteur de la
 * période de l'instant ({@link Magasin#avancerCompteur}, comme {@link Moteur#prochainNumero}).
 *
 * <p>Hors vecteurs, deux propriétés de la base : une attribution annulée avec sa transaction ne consomme rien, et des
 * attributions simultanées sur plusieurs connexions donnent des numéros tous différents, sans trou.
 */
class VecteursNumerotationTest {

    private static final String FICHIER = "numerotation.json";

    @TestFactory
    Stream<DynamicTest> formats() {
        return Vecteurs.lire(FICHIER, "formats").stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> {
            Numerotation.Format format = Numerotation.analyser((String) v.get("format"));
            if (Boolean.TRUE.equals(v.get("invalide"))) {
                assertNotNull(format.probleme(), "format accepté à tort");
                assertNull(format.periode());
            } else {
                assertNull(format.probleme(), () -> "format refusé : " + format.probleme());
                assertEquals(v.get("periode"), format.periode());
            }
        }));
    }

    @TestFactory
    Stream<DynamicTest> rendus() {
        return Vecteurs.lire(FICHIER, "rendus").stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"),
                () -> assertEquals(v.get("attendu"), Numerotation.rendre((String) v.get("format"), (String) v.get("periode"), ((Number) v.get("n")).longValue()))));
    }

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> relectures() {
        return Vecteurs.lire(FICHIER, "relectures").stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> {
            Numerotation.Lu lu = Numerotation.relire((String) v.get("format"), v.get("valeur"));
            Map<String, Object> attendu = (Map<String, Object>) v.get("attendu");
            if (attendu == null) {
                assertNull(lu, () -> "relu à tort : " + lu);
            } else {
                assertNotNull(lu, "valeur non relue");
                assertEquals(attendu.get("periode"), lu.periode());
                assertEquals(((Number) attendu.get("n")).longValue(), lu.n());
            }
        }));
    }

    @TestFactory
    Stream<DynamicTest> periodes() {
        return Vecteurs.lire(FICHIER, "periodes").stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"),
                () -> assertEquals(v.get("attendu"), Numerotation.periodeDe((String) v.get("format"), Instant.parse((String) v.get("instant")),
                        ZoneId.of((String) v.get("fuseau"))))));
    }

    @SuppressWarnings("unchecked")
    @TestFactory
    Stream<DynamicTest> compteursEnBase() {
        List<Map<String, Object>> vecteurs = Vecteurs.lire(FICHIER, "compteurs");
        assertTrue(vecteurs.size() >= 4, "vecteurs de compteurs introuvables ou incomplets");
        return vecteurs.stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> enBase(magasin -> {
            String format = (String) v.get("format");
            ZoneId fuseau = ZoneId.of((String) v.get("fuseau"));
            String attribut = Numerotation.attribut("vecteurs:Fiche", "numero");
            magasin.transaction(() -> {
                for (Object charge : (List<Object>) v.get("charges")) {
                    Numerotation.Lu lu = Numerotation.relire(format, charge);
                    if (lu != null) {
                        magasin.porterCompteur(attribut, lu.periode(), lu.n());
                    }
                }
                return null;
            });
            for (Map<String, Object> attribution : (List<Map<String, Object>>) v.get("attributions")) {
                String periode = Numerotation.periodeDe(format, Instant.parse((String) attribution.get("instant")), fuseau);
                String numero = magasin.transaction(() -> Numerotation.rendre(format, periode, magasin.avancerCompteur(attribut, periode)));
                assertEquals(attribution.get("attendu"), numero, "attribution à " + attribution.get("instant"));
            }
        })));
    }

    /** Une attribution dans une transaction annulée ne consomme aucun numéro : le suivant reprend le même rang. */
    @Test
    void uneTransactionAnnuleeNeConsommeRien() {
        enBase(magasin -> {
            assertEquals(1L, magasin.transaction(() -> magasin.avancerCompteur("vecteurs:Fiche.numero", "2027")));
            assertThrows(IllegalStateException.class, () -> magasin.transaction(() -> {
                assertEquals(2L, magasin.avancerCompteur("vecteurs:Fiche.numero", "2027"));
                throw new IllegalStateException("annulée");
            }));
            assertEquals(2L, magasin.transaction(() -> magasin.avancerCompteur("vecteurs:Fiche.numero", "2027")));
            // Le chargement ne fait jamais reculer un compteur.
            magasin.transaction(() -> {
                magasin.porterCompteur("vecteurs:Fiche.numero", "2027", 1);
                return null;
            });
            assertEquals(3L, magasin.transaction(() -> magasin.avancerCompteur("vecteurs:Fiche.numero", "2027")));
        });
    }

    /**
     * Huit connexions attribuent chacune vingt-cinq numéros de la même période, en même temps : la ligne du compteur
     * sérialise les attributions (verrou de ligne jusqu'à la fin de chaque transaction), sans doublon ni trou.
     */
    @Test
    void desAttributionsSimultaneesNeDonnentNiDoublonNiTrou() throws Exception {
        enBase(magasin -> {
            int connexions = 8;
            int parConnexion = 25;
            List<Long> obtenus = Collections.synchronizedList(new ArrayList<>());
            ExecutorService executeur = Executors.newFixedThreadPool(connexions);
            CountDownLatch depart = new CountDownLatch(1);
            try {
                List<Future<?>> taches = new ArrayList<>();
                for (int i = 0; i < connexions; i++) {
                    taches.add(executeur.submit(() -> {
                        depart.await();
                        for (int k = 0; k < parConnexion; k++) {
                            obtenus.add(magasin.transaction(() -> magasin.avancerCompteur("vecteurs:Fiche.numero", "2027")));
                        }
                        return null;
                    }));
                }
                depart.countDown();
                for (Future<?> tache : taches) {
                    tache.get();
                }
            } catch (Exception e) {
                throw new IllegalStateException(e);
            } finally {
                executeur.shutdownNow();
            }
            assertEquals(LongStream.rangeClosed(1, connexions * parConnexion).boxed().toList(), new ArrayList<>(new TreeSet<>(obtenus)));
            assertEquals(connexions * parConnexion, obtenus.size(), "un numéro attribué deux fois");
        });
    }

    /** Base vide aux tables du modèle d'épreuve des documents, dont {@code defar_compteur} ; le schéma est retiré après. */
    private static void enBase(Consumer<Magasin> essai) {
        String adresse = BaseDeTest.adresseOuIgnorer();
        String schema = BaseDeTest.nouveauSchema();
        JdbcTemplate administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        try {
            DriverManagerDataSource donnees = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
            Magasin magasin = new Magasin(new JdbcTemplate(donnees), new DataSourceTransactionManager(donnees), Modeles.epreuveDocuments());
            magasin.recreerSchema();
            essai.accept(magasin);
        } finally {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }
}
