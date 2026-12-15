package defar.socle.configuration;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnResource;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.FilterType;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.core.io.support.ResourcePatternUtils;

import defar.socle.ilots.Ilot;
import defar.socle.ilots.Ilots;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;
import defar.socle.modele.Ressources;
import defar.socle.processus.MoteurDeProcessus;

/**
 * Auto-configuration du socle : une application fabriquée dépend du socle et range son modèle résolu
 * dans {@code src/main/resources/defar/modele.json} ; le socle le charge au démarrage et l'exécute.
 * Les implémentations des parties à implémenter (classes annotées {@link Ilot}) sont cherchées dans
 * le paquetage {@code defar.ilots} et ses sous-paquetages.
 */
@AutoConfiguration
@ConditionalOnResource(resources = "classpath:" + SocleAutoConfiguration.RESSOURCE_DU_MODELE)
@ComponentScan(basePackages = SocleAutoConfiguration.PAQUETAGE_DES_ILOTS, useDefaultFilters = false,
        includeFilters = @ComponentScan.Filter(type = FilterType.ANNOTATION, classes = Ilot.class))
public class SocleAutoConfiguration {

    /** Emplacement du modèle résolu dans l'application. */
    public static final String RESSOURCE_DU_MODELE = "defar/modele.json";
    /** Emplacement des ressources transportées avec le modèle ({@code <empreinte>.<extension>}). */
    public static final String RESSOURCES_DU_MODELE = "defar/ressources/";
    /** Paquetage où vivent les implémentations des parties à implémenter. */
    public static final String PAQUETAGE_DES_ILOTS = "defar.ilots";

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

    /**
     * Ressources transportées avec le modèle (gabarits, logos, polices, fichiers d'essai), vérifiées au
     * démarrage : un fichier mal nommé ou altéré (son empreinte n'est plus celle de son nom) empêche
     * l'application de démarrer. Elles sont lues par le chargeur du contexte (celui de l'application, ou celui
     * qu'un test lui donne).
     */
    @Bean
    @ConditionalOnMissingBean
    Ressources ressources(ResourceLoader chargeur) {
        Map<String, byte[]> fichiers = new LinkedHashMap<>();
        try {
            for (Resource r : ResourcePatternUtils.getResourcePatternResolver(chargeur)
                    .getResources("classpath*:" + RESSOURCES_DU_MODELE + "*")) {
                if (r.isReadable() && r.getFilename() != null && !r.getFilename().isEmpty()) {
                    try (InputStream flux = r.getInputStream()) {
                        fichiers.put(r.getFilename(), flux.readAllBytes());
                    }
                }
            }
        } catch (IOException e) {
            throw new UncheckedIOException("ressources du modèle illisibles : " + RESSOURCES_DU_MODELE, e);
        }
        Ressources ressources = Ressources.verifier(fichiers);
        if (ressources.taille() > 0) {
            JOURNAL.info("Ressources du modèle vérifiées : {}", ressources.taille());
        }
        return ressources;
    }

    /** Implémentations présentes dans l'application ; les parties sans implémentation sont signalées au démarrage. */
    @Bean
    @ConditionalOnMissingBean
    Ilots ilots(ApplicationContext contexte, Modele modele) {
        Ilots ilots = new Ilots(contexte.getBeansWithAnnotation(Ilot.class).values());
        modele.aImplementer().stream().filter(partie -> ilots.de(partie.element()) == null && !MoteurDeProcessus.ILOTS_INTEGRES.contains(partie.element()))
                .forEach(partie -> JOURNAL.warn("Partie à implémenter sans implémentation : {} ({})", partie.element(), partie.usage().code()));
        return ilots;
    }
}
