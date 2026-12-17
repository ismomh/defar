package defar.socle.essai;

import java.util.Map;

import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

import defar.socle.configuration.SocleMoteurAutoConfiguration;

/**
 * Réglages imposés par le profil {@code essai} : le schéma y est refait d'après le modèle à chaque
 * démarrage ({@link DemarrageEssai}), les migrations Flyway de l'application ne s'y jouent donc pas.
 * Placés en dernier recours : une configuration explicite de l'application l'emporte.
 */
public final class ReglagesDuModeEssai implements EnvironmentPostProcessor {

    static final String SOURCE = "defar-essai";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environnement, SpringApplication application) {
        if (environnement.matchesProfiles(SocleMoteurAutoConfiguration.PROFIL_ESSAI)) {
            environnement.getPropertySources().addLast(new MapPropertySource(SOURCE, Map.of("spring.flyway.enabled", "false")));
        }
    }
}
