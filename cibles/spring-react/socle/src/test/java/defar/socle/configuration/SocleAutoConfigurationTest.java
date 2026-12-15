package defar.socle.configuration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.FilteredClassLoader;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.io.ClassPathResource;

import defar.socle.modele.ErreurModele;
import defar.socle.modele.Modele;
import defar.socle.modele.Ressources;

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

    private static byte[] concat(byte[] a, byte[] b) {
        byte[] r = new byte[a.length + b.length];
        System.arraycopy(a, 0, r, 0, a.length);
        System.arraycopy(b, 0, r, a.length, b.length);
        return r;
    }
}
