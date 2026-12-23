package defar.socle.configuration;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import jakarta.servlet.MultipartConfigElement;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.binder.MeterBinder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnResource;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;

import defar.socle.api.Authentification;
import defar.socle.api.ControleurApi;
import defar.socle.api.InterfaceWeb;
import defar.socle.api.Routeur;
import defar.socle.api.SuiviDesRequetes;
import defar.socle.courriels.ReglagesCourriel;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.ReglagesFichiers;
import defar.socle.donnees.StockageFichiers;
import defar.socle.essai.AuthentificationEssai;
import defar.socle.essai.DemarrageEssai;
import defar.socle.ilots.Ilots;
import defar.socle.modele.JeuDEssai;
import defar.socle.migrations.DecisionsEnAttente;
import defar.socle.migrations.AvertissementsAuDemarrage;
import defar.socle.migrations.DonneesDeReferenceAuDemarrage;
import defar.socle.migrations.VerificationAuDemarrage;
import defar.socle.modele.Modele;
import defar.socle.modele.Ressources;
import defar.socle.modele.Themes;
import defar.socle.moteur.Annuaire;
import defar.socle.moteur.AnnuaireEnMemoire;
import defar.socle.moteur.AnnuairePersistant;
import defar.socle.moteur.CompteursAuDemarrage;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.ReglagesAnnuaire;
import defar.socle.processus.CircuitsAuDemarrage;
import defar.socle.processus.EtatsDeplacesAuDemarrage;
import defar.socle.processus.ConfigurationDesServices;
import defar.socle.processus.Expediteur;
import defar.socle.processus.InstallationDesMinuteurs;
import defar.socle.processus.ExpediteurDeCourriels;
import defar.socle.processus.MoteurDeProcessus;
import defar.socle.processus.Repetition;
import defar.socle.processus.ReprisePeriodique;
import defar.socle.securite.ReglagesOidc;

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
@EnableConfigurationProperties({ReglagesOidc.class, ReglagesFichiers.class, ReglagesAnnuaire.class})
public class SocleMoteurAutoConfiguration {

    /** Profil Spring du mode essai. */
    public static final String PROFIL_ESSAI = "essai";
    /** Profil Spring de la répétition d'une mise à jour sur une copie de la base : rien n'est envoyé, aucune échéance n'est traitée. */
    public static final String PROFIL_REPETITION = "repetition";
    private static final String EN_SERVICE = "!" + PROFIL_ESSAI + " & !" + PROFIL_REPETITION;
    /** Ce que la répétition doit compter, écrit à la fabrication d'une mise à jour. */
    public static final String FEUILLE_DE_REPETITION = "defar/repetition.json";
    /** Emplacement du jeu d'essai dans l'application. */
    public static final String RESSOURCE_DU_JEU_D_ESSAI = "defar/essai.json";
    /** Place laissée aux champs d'un formulaire de dépôt et à l'encodage base64 d'un dépôt en JSON. */
    private static final long MARGE_DU_FORMULAIRE = 64 * 1024;

    private static final Logger JOURNAL = LoggerFactory.getLogger(SocleMoteurAutoConfiguration.class);

    @Bean
    @ConditionalOnMissingBean
    Magasin magasin(JdbcTemplate jdbc, PlatformTransactionManager transactions, Modele modele, ReglagesFichiers fichiers) {
        StockageFichiers stockage = fichiers.enOeuvre();
        JOURNAL.info("Fichiers déposés : stockage « {} »{}, {} octets au plus", fichiers.stockage().name().toLowerCase(java.util.Locale.ROOT),
                fichiers.dossier() == null ? "" : " (" + fichiers.dossier().toAbsolutePath() + ")", stockage.tailleMaximale());
        return new Magasin(jdbc, transactions, modele, stockage);
    }

    /** Taille admise d'un dépôt {@code multipart/form-data} : celle d'un fichier, plus les autres champs du formulaire. */
    @Bean
    @ConditionalOnMissingBean
    @ConditionalOnWebApplication
    MultipartConfigElement multipartConfigElement(ReglagesFichiers fichiers) {
        // Un lot de reprise de données pèse jusqu'à 10 Mio, quelle que soit la taille admise d'un fichier déposé : le
        // conteneur laisse passer le plus grand des deux, chaque route garde sa propre limite (413 au-delà).
        long fichier = Math.max(fichiers.tailleMaximale().toBytes(), defar.socle.tableur.LectureDuLot.TAILLE_MAX);
        return new MultipartConfigElement(null, fichier, fichier + MARGE_DU_FORMULAIRE, 0);
    }

    /** Référence de chaque requête, requêtes lentes et réponses 5xx (docs/cibles/spring-react.md, « Superviser »). */
    @Bean
    @ConditionalOnMissingBean
    @ConditionalOnWebApplication
    SuiviDesRequetes suiviDesRequetes(Environment environnement) {
        return new SuiviDesRequetes(environnement.getProperty("defar.journal.requete-lente", Duration.class, Duration.ofSeconds(2)));
    }

    @Bean
    @ConditionalOnMissingBean
    Moteur moteur(Modele modele, Magasin magasin, Ilots ilots, ObjectProvider<JeuDEssai> essai, Annuaire annuaire, ObjectProvider<Ressources> ressources,
            Environment environnement) {
        Moteur moteur = new Moteur(modele, magasin, ilots, MoteurDeProcessus::new, essai.getIfAvailable(), annuaire);
        // Fenêtre de la reprise de données (DEFAR_REPRISE_DE_DONNEES_JUSQUA, docs/cibles/spring-react.md, « Reprise de
        // données ») : lue une fois au démarrage, journalisée ; à l'essai, la fenêtre est ouverte sauf importClosed.
        if (moteur.reprises().presentes()) {
            String lue = environnement.getProperty(ReglagesDuSocle.FENETRE_DE_REPRISE);
            String motif = environnement.getProperty(ReglagesDuSocle.MOTIF_DE_REPRISE);
            String fenetre = moteur.reprises().reglerFenetre(lue != null ? lue : environnement.getProperty(ReglagesDuSocle.VARIABLE_DE_LA_FENETRE),
                    motif != null ? motif : environnement.getProperty(ReglagesDuSocle.VARIABLE_DU_MOTIF));
            JOURNAL.info(moteur.modeEssai() ? "Reprise de données : fenêtre ouverte à l'essai (sauf importClosed)" : fenetre);
        }
        Ressources transportees = ressources.getIfAvailable();
        if (transportees != null) {
            moteur.reglerRessources(transportees);
        }
        // Thème de l'organisation (DEFAR_THEMES) : un fichier fautif ou un nom inconnu n'empêche jamais de démarrer.
        Themes.Choix choix = Themes.auDemarrage(environnement.getProperty(Themes.VARIABLE), modele.app().designSystem().get("theme") instanceof String nom ? nom : null);
        moteur.reglerTheme(choix.theme());
        if (choix.remarque() != null) {
            JOURNAL.warn("Thème : {}", choix.remarque());
        }
        // Gabarits des documents, logo et police du système de design : sans eux, l'application ne démarre pas.
        moteur.verifierGabarits();
        moteur.verifierRessourcesDuTheme();
        return moteur;
    }

    /**
     * Annuaire des utilisateurs : à l'essai, en mémoire (le moteur y inscrit les personas) ; en production,
     * rangé dans la base ({@code defar_utilisateur}), partagé entre les instances et gardé d'un démarrage à
     * l'autre, avec les personnes déclarées par {@code defar.annuaire.personnes}.
     */
    @Bean
    @ConditionalOnMissingBean
    Annuaire annuaire(ObjectProvider<JeuDEssai> essai, JdbcTemplate jdbc, Modele modele, ReglagesAnnuaire reglages) {
        if (essai.getIfAvailable() != null) {
            return new AnnuaireEnMemoire();
        }
        List<Annuaire.Personne> declarees = reglages.personnes().stream()
                .map(p -> new Annuaire.Personne(p.login(), p.login(), p.libelle(), p.roles().stream().filter(modele.roles()::containsKey).distinct().toList()))
                .toList();
        JOURNAL.info("Annuaire : table « {} » ; {} personne(s) déclarée(s) ; réécriture d'une personne inchangée au plus toutes les {} ; {}",
                Nommage.TABLE_UTILISATEURS, declarees.size(), reglages.rafraichissement(),
                reglages.conservation() == null ? "conservation sans limite" : "personnes oubliées après " + reglages.conservation() + " sans connexion");
        return new AnnuairePersistant(jdbc, Clock.systemUTC(), reglages.rafraichissement(), reglages.conservation(), declarees);
    }

    /**
     * Hors essai : échéances des circuits et événements restés en attente, traités à intervalle régulier
     * ({@code defar.processus.reprise}, une minute par défaut).
     */
    @Bean
    @ConditionalOnMissingBean
    @Profile(EN_SERVICE)
    ReprisePeriodique reprisePeriodique(Moteur moteur, JdbcTemplate jdbc, Environment environnement) {
        if (moteur.processus() instanceof MoteurDeProcessus processus) {
            processus.reglerConservationDesAppels(environnement.getProperty("defar.appels.conservation", Duration.class, Duration.ofDays(30)));
        }
        return new ReprisePeriodique(moteur, jdbc, environnement.getProperty("defar.processus.reprise", Duration.class, Duration.ofMinutes(1)));
    }

    /**
     * Configuration des services sortants ({@code DEFAR_SERVICE__…}, toutes sources), contrôlée au démarrage : à
     * l'essai, aucune adresse de service ; en production, toutes les valeurs obligatoires.
     */
    @Bean
    @ConditionalOnMissingBean
    ConfigurationDesServices.Verifiee configurationDesServices(Moteur moteur, Environment environnement) {
        return ConfigurationDesServices.verifier(moteur.modele(), environnement::getProperty, moteur.modeEssai());
    }

    /**
     * Hors essai : expéditeur des appels sortants, sur son propre pool ({@code DEFAR_APPELS_PARALLELES}, 4 par
     * défaut) ; il ne démarre que si le modèle déclare des services.
     */
    @Bean
    @ConditionalOnMissingBean
    @Profile(EN_SERVICE)
    Expediteur expediteur(Moteur moteur, Environment environnement, ConfigurationDesServices.Verifiee verifiee) {
        return new Expediteur(moteur, environnement::getProperty, environnement.getProperty("defar.appels.paralleles", Integer.class, 4));
    }

    /** À l'essai, aucun serveur de courriel ne doit être configuré : aucun message ne peut sortir. */
    @Bean
    @Profile(PROFIL_ESSAI)
    InitializingBean aucunCourrielALEssai(Environment environnement) {
        return () -> ReglagesCourriel.refuserALEssai(environnement::getProperty);
    }

    /**
     * Hors essai : expéditeur des courriels ({@code DEFAR_COURRIEL_…}, docs/cibles/spring-react.md, « Courriels ») ; sans
     * serveur configuré, il n'envoie rien et n'écrit rien dans la file. Absent d'une répétition : la file de la base copiée
     * porte des courriels destinés à de vraies personnes.
     */
    @Bean
    @ConditionalOnMissingBean
    @Profile(EN_SERVICE)
    ExpediteurDeCourriels expediteurDeCourriels(Moteur moteur, Environment environnement) {
        String adressePublique = environnement.getProperty("defar.web.adresse-publique", environnement.getProperty("DEFAR_ADRESSE_PUBLIQUE"));
        return new ExpediteurDeCourriels(moteur, ReglagesCourriel.lire(environnement::getProperty, adressePublique));
    }

    /** Suivi des courriels sur le port de gestion : nombre par état et âge du plus ancien en attente. */
    @Bean
    @Profile(EN_SERVICE)
    MeterBinder mesuresDesCourriels(ExpediteurDeCourriels expediteur) {
        return registre -> {
            if (!expediteur.active()) {
                return;
            }
            for (String etat : List.of("a_envoyer", "en_cours", "a_reprendre", "envoye", "echec", "expire", "inutile", "sans-adresse")) {
                Gauge.builder("defar.courriels", expediteur, e -> e.nombre(etat)).tag("etat", etat).description("Courriels par état, sur 30 jours").register(registre);
            }
            Gauge.builder("defar.courriels.attente", expediteur, ExpediteurDeCourriels::ageDuPlusAncien).baseUnit("seconds")
                    .description("Âge du plus ancien courriel qui n'est pas parti").register(registre);
        };
    }

    /**
     * Hors essai : tout circuit d'approbation ouvert doit retrouver sa définition dans le modèle, sinon l'application
     * refuse de démarrer (docs/conception-mise-a-jour.md, M4).
     */
    @Bean
    @ConditionalOnMissingBean
    @Profile("!" + PROFIL_ESSAI)
    CircuitsAuDemarrage circuitsAuDemarrage(JdbcTemplate jdbc, Modele modele, ObjectProvider<VerificationAuDemarrage> verification) {
        return new CircuitsAuDemarrage(jdbc, modele, verification.getIfAvailable());
    }

    /** Hors essai : circuits des enregistrements qu'une mise à jour a déplacés d'un état retiré (docs/conception-mise-a-jour.md, M8). */
    @Bean
    @ConditionalOnMissingBean
    @Profile("!" + PROFIL_ESSAI)
    EtatsDeplacesAuDemarrage etatsDeplacesAuDemarrage(Moteur moteur, JdbcTemplate jdbc, ObjectProvider<VerificationAuDemarrage> verification) {
        return new EtatsDeplacesAuDemarrage(moteur, jdbc, verification.getIfAvailable());
    }

    /** Hors essai : état des minuteurs initialisé au démarrage, après la vérification de la base. */
    @Bean
    @ConditionalOnMissingBean
    @Profile("!" + PROFIL_ESSAI)
    InstallationDesMinuteurs installationDesMinuteurs(Moteur moteur, ObjectProvider<VerificationAuDemarrage> verification) {
        return new InstallationDesMinuteurs(moteur, verification.getIfAvailable());
    }

    /**
     * Hors essai : compteurs des références séquentielles portés au plus grand numéro déjà en base qui suit le format,
     * au démarrage, après la vérification de la base (un attribut en service devenu numéroté ; docs/cibles/spring-react.md,
     * « Références séquentielles »).
     */
    @Bean
    @ConditionalOnMissingBean
    @Profile("!" + PROFIL_ESSAI)
    CompteursAuDemarrage compteursAuDemarrage(JdbcTemplate jdbc, Modele modele, ObjectProvider<VerificationAuDemarrage> verification) {
        return new CompteursAuDemarrage(jdbc, modele, verification.getIfAvailable());
    }

    /**
     * Hors essai : la base, migrée par Flyway, doit correspondre au modèle ; sinon l'application refuse de
     * démarrer ({@code defar.base.verifier=false} pour s'en passer, à ses risques).
     */
    @Bean
    @ConditionalOnMissingBean
    @Profile("!" + PROFIL_ESSAI)
    @ConditionalOnBooleanProperty(name = "defar.base.verifier", matchIfMissing = true)
    VerificationAuDemarrage verificationAuDemarrage(JdbcTemplate jdbc, Modele modele, ObjectProvider<org.flywaydb.core.Flyway> flyway) {
        return new VerificationAuDemarrage(jdbc, modele, flyway.getIfAvailable());
    }

    /** Flyway n'applique pas une migration qui porte encore une décision « À DÉCIDER » (elle serait jouée sans effet). */
    @Bean
    @ConditionalOnMissingBean
    DecisionsEnAttente decisionsEnAttente() {
        return new DecisionsEnAttente();
    }

    /**
     * Hors essai : les données de référence du modèle qui n'ont jamais été installées le sont au démarrage,
     * après la vérification de la base ({@code defar.donnees-de-reference.installer=false} pour s'en passer).
     */
    @Bean
    @ConditionalOnMissingBean
    @Profile("!" + PROFIL_ESSAI)
    @ConditionalOnBooleanProperty(name = "defar.donnees-de-reference.installer", matchIfMissing = true)
    DonneesDeReferenceAuDemarrage donneesDeReferenceAuDemarrage(Moteur moteur, JdbcTemplate jdbc, ObjectProvider<VerificationAuDemarrage> verification) {
        return new DonneesDeReferenceAuDemarrage(moteur, jdbc, verification.getIfAvailable());
    }

    /**
     * Hors essai : avertissements de démarrage du moteur (rôle réservé à une structure absente de la base),
     * journalisés une fois le contexte prêt, que l'installation des données de référence soit coupée ou non.
     */
    @Bean
    @ConditionalOnMissingBean
    @Profile("!" + PROFIL_ESSAI)
    AvertissementsAuDemarrage avertissementsAuDemarrage(Moteur moteur) {
        return new AvertissementsAuDemarrage(moteur::avertissementsDeDemarrage);
    }

    /** Ce qu'une interface doit savoir pour ouvrir une session en production : le fournisseur d'identité ({@code defar.oidc.*}). */
    @Bean
    @ConditionalOnMissingBean
    Routeur routeur(Moteur moteur, ReglagesOidc oidc) {
        Map<String, Object> publique = new LinkedHashMap<>();
        publique.put("issuer", oidc.issuer());
        publique.put("clientId", oidc.clientId());
        publique.put("scope", oidc.scope());
        return new Routeur(moteur, publique);
    }

    @Bean
    @ConditionalOnMissingBean
    @ConditionalOnWebApplication
    ControleurApi controleurApi(Routeur routeur, ObjectProvider<Authentification> authentification, ReglagesFichiers fichiers) {
        long fichier = Math.max(fichiers.tailleMaximale().toBytes(), defar.socle.tableur.LectureDuLot.TAILLE_MAX);
        return new ControleurApi(routeur, authentification.getIfAvailable(() -> Authentification.AUCUNE), fichier * 4 / 3 + MARGE_DU_FORMULAIRE);
    }

    /** Interface web construite, si l'application en contient une ({@code classpath:/static/index.html}). */
    @Bean
    @ConditionalOnWebApplication
    @ConditionalOnResource(resources = "classpath:static/index.html")
    InterfaceWeb interfaceWeb() {
        return new InterfaceWeb();
    }

    /** Répétition d'une mise à jour (docs/conception-mise-a-jour.md, M9). */
    @Bean
    @Profile(PROFIL_REPETITION)
    static Repetition repetition(Environment environnement, ResourceLoader ressources, ObjectProvider<Modele> modele, ObjectProvider<JdbcTemplate> jdbc, ObjectProvider<Routeur> routeur) {
        Resource feuille = ressources.getResource(environnement.getProperty("defar.repetition.feuille", "classpath:" + FEUILLE_DE_REPETITION));
        if (!feuille.exists()) {
            throw new IllegalStateException("Cette version n'est pas une mise à jour préparée (npm run mettre-a-jour) : il n'y a rien à répéter.");
        }
        try (InputStream flux = feuille.getInputStream()) {
            @SuppressWarnings("unchecked")
            Map<String, Object> lue = (Map<String, Object>) defar.socle.json.Json.lire(flux);
            return new Repetition(lue, () -> new Repetition.Moyens(modele.getObject(), jdbc.getObject(), routeur.getObject()));
        } catch (IOException e) {
            throw new UncheckedIOException("feuille de répétition illisible", e);
        }
    }

    /** Mode essai. */
    @Configuration(proxyBeanMethods = false)
    @Profile(PROFIL_ESSAI)
    static class ModeEssai {

        @Bean
        JeuDEssai jeuDEssai(Ressources ressources) {
            try (InputStream flux = new ClassPathResource(RESSOURCE_DU_JEU_D_ESSAI).getInputStream()) {
                return JeuDEssai.charger(flux, ressources);
            } catch (IOException e) {
                throw new UncheckedIOException("le profil « essai » demande un jeu d'essai : " + RESSOURCE_DU_JEU_D_ESSAI, e);
            }
        }

        @Bean
        Authentification authentificationEssai() {
            return new AuthentificationEssai();
        }

        @Bean
        DemarrageEssai demarrageEssai(Magasin magasin, Moteur moteur, Environment environnement) {
            return new DemarrageEssai(magasin, moteur, environnement.getProperty("spring.flyway.table", "flyway_schema_history"),
                    environnement.getProperty("defar.essai.reprendre"));
        }
    }
}
