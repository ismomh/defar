package defar.socle.configuration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URL;
import java.net.URLClassLoader;

import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.FilteredClassLoader;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.io.ClassPathResource;

import defar.socle.modele.Modele;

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
}
