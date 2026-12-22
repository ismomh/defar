package defar.socle.configuration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import io.micrometer.core.instrument.binder.MeterBinder;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.FilteredClassLoader;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.env.SystemEnvironmentPropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.PlatformTransactionManager;

import defar.socle.api.Reponse;
import defar.socle.api.Routeur;
import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.json.Json;
import defar.socle.modele.ErreurModele;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.modele.Ressources;
import defar.socle.moteur.Moteur;
import defar.socle.processus.ExpediteurDeCourriels;

class SocleAutoConfigurationTest {

    private final ApplicationContextRunner application = new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(SocleAutoConfiguration.class));

    @Test
    void sansModeleLeSocleNeSeConfigurePas() {
        application.withClassLoader(new FilteredClassLoader(new ClassPathResource(SocleAutoConfiguration.RESSOURCE_DU_MODELE)))
                .run(contexte -> assertTrue(contexte.getBeansOfType(Modele.class).isEmpty()));
    }

    @Test
    void leModeleDeLApplicationEstCharge() {
        // Une application fabriquée range son modèle dans defar/modele.json : ici, celui de l'exemple.
        URL racine = getClass().getResource("/defar/gestion-salles/modele.json");
        ClassLoader avecModele = new URLClassLoader(new URL[0], getClass().getClassLoader()) {
            @Override
            public URL getResource(String nom) {
                return nom.equals(SocleAutoConfiguration.RESSOURCE_DU_MODELE) ? racine : super.getResource(nom);
            }
        };
        application.withClassLoader(avecModele)
                .run(contexte -> assertEquals("gestion-salles", contexte.getBean(Modele.class).app().nom()));
    }

    /**
     * Les ressources transportées (defar/ressources/<empreinte>.<extension>) sont lues par le chargeur du contexte
     * et vérifiées au démarrage : une ressource altérée empêche l'application de démarrer
     * (docs/conception-documents.md, section 14).
     */
    @Test
    void uneRessourceAltereeEmpecheLeDemarrage(@TempDir Path racine) throws IOException {
        byte[] photo = concat(new byte[] { (byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n' }, "photo fictive".getBytes(StandardCharsets.UTF_8));
        String nom = Ressources.empreinte(photo) + ".png";
        Path dossier = Files.createDirectories(racine.resolve(SocleAutoConfiguration.RESSOURCES_DU_MODELE));
        try (InputStream modele = getClass().getResourceAsStream("/defar/gestion-salles/modele.json")) {
            assertNotNull(modele);
            Files.write(racine.resolve(SocleAutoConfiguration.RESSOURCE_DU_MODELE), modele.readAllBytes());
        }

        Files.write(dossier.resolve(nom), concat(photo, new byte[] { 1 }));
        try (URLClassLoader chargeur = new URLClassLoader(new URL[] { racine.toUri().toURL() }, getClass().getClassLoader())) {
            application.withClassLoader(chargeur).run(contexte -> {
                Throwable echec = contexte.getStartupFailure();
                assertNotNull(echec, "une ressource altérée doit empêcher le démarrage");
                Throwable cause = echec;
                while (cause.getCause() != null && !(cause instanceof ErreurModele)) {
                    cause = cause.getCause();
                }
                assertTrue(cause instanceof ErreurModele, String.valueOf(cause));
                assertTrue(cause.getMessage().contains("altérée"), cause.getMessage());
            });
        }

        Files.write(dossier.resolve(nom), photo);
        try (URLClassLoader chargeur = new URLClassLoader(new URL[] { racine.toUri().toURL() }, getClass().getClassLoader())) {
            application.withClassLoader(chargeur).run(contexte -> {
                assertEquals(null, contexte.getStartupFailure());
                assertEquals(1, contexte.getBean(Ressources.class).taille());
            });
        }
    }

    /**
     * Fenêtre de la reprise de données lue au démarrage hors de l'essai, par le bean {@code moteur} de
     * {@link SocleMoteurAutoConfiguration} (docs/conception-reprise.md, section 17) : sous son nom de propriété
     * ({@code defar.reprise-de-donnees.jusqua}) ou dans la variable d'environnement que pose l'exploitant
     * ({@code DEFAR_REPRISE_DE_DONNEES_JUSQUA}) ; fenêtre ouverte, passée, sans fuseau ou absente ; puis par la route :
     * {@code 409 import-closed} avec une fenêtre passée, {@code 201} avec une fenêtre ouverte. Demande la base des
     * tests ({@code DEFAR_TEST_JDBC_URL}) : le schéma de l'application est créé dans un schéma à lui, supprimé à la fin.
     */
    @Test
    void laFenetreDeRepriseEstLueAuDemarrageHorsDeLEssai() throws IOException {
        String adresse = BaseDeTest.adresseOuIgnorer();
        String schema = BaseDeTest.nouveauSchema();
        JdbcTemplate administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        try {
            DriverManagerDataSource donnees = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
            new Magasin(new JdbcTemplate(donnees), new DataSourceTransactionManager(donnees), Modeles.epreuveReprise()).recreerSchema();
            ApplicationContextRunner production = new ApplicationContextRunner()
                    .withConfiguration(AutoConfigurations.of(SocleAutoConfiguration.class, SocleMoteurAutoConfiguration.class))
                    .withClassLoader(avecModele("/defar/epreuve-reprise/modele.json"))
                    .withBean(JdbcTemplate.class, () -> new JdbcTemplate(donnees))
                    .withBean(PlatformTransactionManager.class, () -> new DataSourceTransactionManager(donnees))
                    .withPropertyValues("defar.base.verifier=false", "defar.donnees-de-reference.installer=false");

            production.withPropertyValues("defar.reprise-de-donnees.jusqua=2999-03-31T18:00:00+02:00", "defar.reprise-de-donnees.motif=Mise en service").run(contexte -> {
                assertNull(contexte.getStartupFailure());
                Map<String, Object> fenetre = contexte.getBean(Moteur.class).reprises().fenetre();
                assertEquals(true, fenetre.get("open"));
                assertEquals("2999-03-31T16:00:00Z", fenetre.get("until"));
                assertEquals("Mise en service", fenetre.get("reason"));
            });
            production.withPropertyValues("defar.reprise-de-donnees.jusqua=2999-03-31T18:00:00").run(contexte -> {
                assertNull(contexte.getStartupFailure());
                Map<String, Object> fenetre = contexte.getBean(Moteur.class).reprises().fenetre();
                assertEquals(false, fenetre.get("open"), "une date-heure sans fuseau laisse la fenêtre fermée");
                assertNull(fenetre.get("until"));
            });
            production.run(contexte -> assertEquals(Map.of("open", false), Map.of("open", contexte.getBean(Moteur.class).reprises().fenetre().get("open"))));
            // La variable d'environnement de l'exploitant, sans propriété.
            production.withInitializer(c -> c.getEnvironment().getPropertySources().replace(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME,
                    new SystemEnvironmentPropertySource(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME,
                            Map.of(ReglagesDuSocle.VARIABLE_DE_LA_FENETRE, "2020-01-01T00:00:00Z")))).run(contexte -> {
                assertNull(contexte.getStartupFailure());
                Moteur moteur = contexte.getBean(Moteur.class);
                assertEquals(false, moteur.reprises().fenetre().get("open"));
                assertEquals("2020-01-01T00:00:00Z", moteur.reprises().fenetre().get("until"));
                assertNull(moteur.reprises().fenetre().get("reason"));
                // Par la route : fenêtre passée, 409 import-closed, après les droits et avant la lecture du corps
                // (contrôle à blanc et application d'un lot de RepriseALEssaiTest, fenêtre ouverte : 201).
                Routeur routeur = contexte.getBean(Routeur.class);
                moteur.inscrire(null, "N001", "Zoé Exemple", List.of("operateur-reprise"));
                moteur.inscrire(null, "N002", "Sans rôle", List.of());
                Reponse sansDroit = routeur.traiter(new Routeur.Appel("POST", "/api/imports/fournitures/categories/check", Map.of(), null, "N002"));
                assertEquals(403, sansDroit.statut(), () -> Json.ecrire(sansDroit.corps()));
                Reponse fermee = routeur.traiter(new Routeur.Appel("POST", "/api/imports/fournitures/categories/check", Map.of(), null, "N001"));
                assertEquals(409, fermee.statut(), () -> Json.ecrire(fermee.corps()));
                assertEquals("import-closed", ((Map<?, ?>) fermee.corps()).get("code"));
                moteur.reprises().reglerFenetre("2999-01-01T00:00:00Z", null);
                Reponse ouverte = routeur.traiter(new Routeur.Appel("POST", "/api/imports/fournitures/categories/check", Map.of(), null, "N001"));
                assertEquals(400, ouverte.statut(), "fenêtre ouverte : le contrôle suivant, le corps, refuse");
            });
        } finally {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }

    /** Courriels (docs/conception-courriels.md, C7 à C9) : réglages lus au démarrage, mesures, refus à l'essai. */
    @Test
    void lEnvoiDesCourrielsEstRegleAuDemarrage() {
        String adresse = BaseDeTest.adresseOuIgnorer();
        String schema = BaseDeTest.nouveauSchema();
        JdbcTemplate administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        try {
            DriverManagerDataSource donnees = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
            new Magasin(new JdbcTemplate(donnees), new DataSourceTransactionManager(donnees), Modeles.gestionSalles()).recreerSchema();
            ApplicationContextRunner production = new ApplicationContextRunner()
                    .withConfiguration(AutoConfigurations.of(SocleAutoConfiguration.class, SocleMoteurAutoConfiguration.class))
                    .withClassLoader(avecModele("/defar/gestion-salles/modele.json"))
                    .withBean(JdbcTemplate.class, () -> new JdbcTemplate(donnees))
                    .withBean(PlatformTransactionManager.class, () -> new DataSourceTransactionManager(donnees))
                    .withPropertyValues("defar.base.verifier=false", "defar.donnees-de-reference.installer=false");
            production.run(contexte -> {
                assertNull(contexte.getStartupFailure());
                assertEquals(false, contexte.getBean(ExpediteurDeCourriels.class).active());
            });
            String[] serveur = {"DEFAR_COURRIEL_SERVEUR=127.0.0.1", "DEFAR_COURRIEL_EXPEDITEUR=defar@exemple.org"};
            production.withPropertyValues(serveur).run(contexte -> assertTrue(causes(contexte.getStartupFailure()).contains("DEFAR_ADRESSE_PUBLIQUE")));
            production.withPropertyValues(serveur).withPropertyValues("defar.web.adresse-publique=https://salles.exemple.org").run(contexte -> {
                assertNull(contexte.getStartupFailure());
                assertEquals(true, contexte.getBean(ExpediteurDeCourriels.class).isRunning());
                SimpleMeterRegistry registre = new SimpleMeterRegistry();
                contexte.getBean("mesuresDesCourriels", MeterBinder.class).bindTo(registre);
                assertEquals(0.0, registre.get("defar.courriels").tag("etat", "echec").gauge().value());
                assertEquals(0.0, registre.get("defar.courriels.attente").gauge().value());
            });
            production.withPropertyValues(serveur).withPropertyValues("defar.web.adresse-publique=https://salles.exemple.org", "spring.profiles.active=essai")
                    .run(contexte -> {
                        String causes = causes(contexte.getStartupFailure());
                        assertTrue(causes.contains("DEFAR_COURRIEL_SERVEUR"), causes);
                    });
        } finally {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }

    private static String causes(Throwable echec) {
        assertNotNull(echec, "le démarrage devait être refusé");
        StringBuilder messages = new StringBuilder();
        for (Throwable t = echec; t != null; t = t.getCause()) {
            messages.append(t.getMessage()).append('\n');
        }
        return messages.toString();
    }

    /** Chargeur qui sert le modèle résolu d'un projet de test sous {@code defar/modele.json}, comme une application fabriquée. */
    private ClassLoader avecModele(String chemin) {
        URL modele = getClass().getResource(chemin);
        assertNotNull(modele, chemin);
        return new URLClassLoader(new URL[0], getClass().getClassLoader()) {
            @Override
            public URL getResource(String nom) {
                if (nom.equals(SocleMoteurAutoConfiguration.RESSOURCE_DU_JEU_D_ESSAI)) {
                    return getClass().getResource(chemin.replace("modele.json", "essai.json"));
                }
                return nom.equals(SocleAutoConfiguration.RESSOURCE_DU_MODELE) ? modele : super.getResource(nom);
            }
        };
    }

    private static byte[] concat(byte[] a, byte[] b) {
        byte[] r = new byte[a.length + b.length];
        System.arraycopy(a, 0, r, 0, a.length);
        System.arraycopy(b, 0, r, a.length, b.length);
        return r;
    }
}
