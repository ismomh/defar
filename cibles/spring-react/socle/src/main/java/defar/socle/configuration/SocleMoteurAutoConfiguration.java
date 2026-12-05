package defar.socle.configuration;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;

import defar.socle.api.Authentification;
import defar.socle.api.ControleurApi;
import defar.socle.api.Routeur;
import defar.socle.donnees.Magasin;
import defar.socle.essai.AuthentificationEssai;
import defar.socle.essai.DemarrageEssai;
import defar.socle.ilots.Ilots;
import defar.socle.modele.JeuDEssai;
import defar.socle.modele.Modele;
import defar.socle.moteur.Moteur;
import defar.socle.processus.MoteurDeProcessus;
import defar.socle.processus.ReprisePeriodique;

/**
 * Moteur et API du socle, dès qu'il y a un modèle et une base. Le profil Spring {@code essai}, jamais
 * actif par défaut, met l'application en mode essai : personas du jeu d'essai
 * ({@code classpath:defar/essai.json}) authentifiés par HTTP Basic, horloge figée, schéma recréé et
 * données d'essai chargées au démarrage, points d'entrée {@code /api/essai/*}.
 */
@AutoConfiguration(after = SocleAutoConfiguration.class, afterName = {
        "org.springframework.boot.jdbc.autoconfigure.JdbcTemplateAutoConfiguration",
        "org.springframework.boot.jdbc.autoconfigure.DataSourceTransactionManagerAutoConfiguration"})
@ConditionalOnBean({Modele.class, JdbcTemplate.class, PlatformTransactionManager.class})
public class SocleMoteurAutoConfiguration {

    /** Profil Spring du mode essai. */
    public static final String PROFIL_ESSAI = "essai";
    /** Emplacement du jeu d'essai dans l'application. */
    public static final String RESSOURCE_DU_JEU_D_ESSAI = "defar/essai.json";

    @Bean
    @ConditionalOnMissingBean
    Magasin magasin(JdbcTemplate jdbc, PlatformTransactionManager transactions, Modele modele) {
        return new Magasin(jdbc, transactions, modele);
    }

    @Bean
    @ConditionalOnMissingBean
    Moteur moteur(Modele modele, Magasin magasin, Ilots ilots, ObjectProvider<JeuDEssai> essai) {
        return new Moteur(modele, magasin, ilots, MoteurDeProcessus::new, essai.getIfAvailable());
    }

    /**
     * Hors essai : échéances des circuits et événements restés en attente, traités à intervalle régulier
     * ({@code defar.processus.reprise}, une minute par défaut).
     */
    @Bean
    @ConditionalOnMissingBean
    @Profile("!" + PROFIL_ESSAI)
    ReprisePeriodique reprisePeriodique(Moteur moteur, Environment environnement) {
        return new ReprisePeriodique(moteur, environnement.getProperty("defar.processus.reprise", Duration.class, Duration.ofMinutes(1)));
    }

    /** Ce qu'une interface doit savoir pour ouvrir une session en production : la configuration du serveur ({@code defar.oidc.*}). */
    @Bean
    @ConditionalOnMissingBean
    Routeur routeur(Moteur moteur, Environment environnement) {
        Map<String, Object> oidc = new LinkedHashMap<>();
        oidc.put("issuer", environnement.getProperty("defar.oidc.issuer"));
        oidc.put("clientId", environnement.getProperty("defar.oidc.client-id"));
        oidc.put("scope", environnement.getProperty("defar.oidc.scope", "openid profile"));
        return new Routeur(moteur, oidc);
    }

    @Bean
    @ConditionalOnMissingBean
    @ConditionalOnWebApplication
    ControleurApi controleurApi(Routeur routeur, ObjectProvider<Authentification> authentification) {
        return new ControleurApi(routeur, authentification.getIfAvailable(() -> Authentification.AUCUNE));
    }

    /** Mode essai. */
    @Configuration(proxyBeanMethods = false)
    @Profile(PROFIL_ESSAI)
    static class ModeEssai {

        @Bean
        JeuDEssai jeuDEssai() {
            try (InputStream flux = new ClassPathResource(RESSOURCE_DU_JEU_D_ESSAI).getInputStream()) {
                return JeuDEssai.charger(flux);
            } catch (IOException e) {
                throw new UncheckedIOException("le profil « essai » demande un jeu d'essai : " + RESSOURCE_DU_JEU_D_ESSAI, e);
            }
        }

        @Bean
        Authentification authentificationEssai() {
            return new AuthentificationEssai();
        }

        @Bean
        DemarrageEssai demarrageEssai(Magasin magasin, Moteur moteur) {
            return new DemarrageEssai(magasin, moteur);
        }
    }
}
