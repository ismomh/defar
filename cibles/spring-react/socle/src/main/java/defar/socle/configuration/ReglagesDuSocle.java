package defar.socle.configuration;

import java.util.Map;

import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

/**
 * Réglages de Spring Boot que le contrat d'API impose, quel que soit le profil.
 *
 * <ul>
 * <li>{@code spring.mvc.formcontent.filter.enabled=false} : le filtre {@code FormContentFilter}, actif par défaut,
 * consomme le corps des PUT, PATCH et DELETE déclarés {@code application/x-www-form-urlencoded} avant le contrôleur.
 * Or tout corps non vide qui n'est pas un envoi {@code multipart/form-data} se lit comme du JSON, avant toute
 * résolution (docs/contrat-api.md, « Authentification »,
 * résolution d'une requête) : le corps doit arriver intact à
 * {@code ControleurApi}.</li>
 * </ul>
 *
 * <p>Placés en dernier recours, comme {@code ReglagesDuModeEssai} ; les rétablir dans la configuration de
 * l'application ferait sortir le socle du contrat.
 */
public final class ReglagesDuSocle implements EnvironmentPostProcessor {

    static final String SOURCE = "defar-socle";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environnement, SpringApplication application) {
        environnement.getPropertySources().addLast(new MapPropertySource(SOURCE, Map.of("spring.mvc.formcontent.filter.enabled", "false")));
    }
}
