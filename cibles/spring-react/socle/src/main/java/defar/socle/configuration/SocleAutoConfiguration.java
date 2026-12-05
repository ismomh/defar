package defar.socle.configuration;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnResource;
import org.springframework.context.annotation.Bean;
import org.springframework.core.io.ClassPathResource;

import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;

/**
 * Auto-configuration du socle : une application fabriquée dépend du socle et range son modèle résolu
 * dans {@code src/main/resources/defar/modele.json} ; le socle le charge au démarrage et l'exécute.
 */
@AutoConfiguration
@ConditionalOnResource(resources = "classpath:" + SocleAutoConfiguration.RESSOURCE_DU_MODELE)
public class SocleAutoConfiguration {

    /** Emplacement du modèle résolu dans l'application. */
    public static final String RESSOURCE_DU_MODELE = "defar/modele.json";

    private static final Logger JOURNAL = LoggerFactory.getLogger(SocleAutoConfiguration.class);

    @Bean
    @ConditionalOnMissingBean
    Modele modele() {
        try (InputStream flux = new ClassPathResource(RESSOURCE_DU_MODELE).getInputStream()) {
            Modele modele = ChargeurModele.charger(flux);
            JOURNAL.info("Modèle résolu chargé : application « {} » version {}, {} entités, {} règles, {} parties à implémenter",
                    modele.app().nom(), modele.app().version(), modele.entites().size(), modele.regles().size(), modele.aImplementer().size());
            return modele;
        } catch (IOException e) {
            throw new UncheckedIOException("modèle résolu illisible : " + RESSOURCE_DU_MODELE, e);
        }
    }
}
