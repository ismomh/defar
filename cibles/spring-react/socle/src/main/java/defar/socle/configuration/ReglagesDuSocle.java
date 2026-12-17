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
 * <li>{@code spring.servlet.multipart.resolve-lazily=true} : sans lui, le {@code DispatcherServlet} analyse un envoi
 * {@code multipart/form-data} avant le contrôleur, et un envoi plus gros que la limite du conteneur rend un {@code 413}
 * sans corps, hors du contrat. Analysé par {@code ControleurApi} seulement, il rend {@code 413} {@code bad-request}
 * dans la forme du contrat (docs/cibles/spring-react.md, « Reprise de données », taille du corps ;
 * {@code DepotDUnLotParHttpTest}).</li>
 * </ul>
 *
 * <p>Placés en dernier recours, comme {@code ReglagesDuModeEssai} ; les rétablir dans la configuration de
 * l'application ferait sortir le socle du contrat.
 */
public final class ReglagesDuSocle implements EnvironmentPostProcessor {

    static final String SOURCE = "defar-socle";

    /**
     * Fin de la fenêtre de la reprise de données (docs/conception-reprise.md, section 9) : une date-heure ISO 8601 avec
     * fuseau ({@code 2027-03-31T18:00:00+00:00} ou {@code …Z}), fixée par l'exploitant, par exemple par la variable
     * d'environnement {@code DEFAR_REPRISE_DE_DONNEES_JUSQUA}. Sans elle, ou sans fuseau, la fenêtre reste fermée hors de
     * l'essai. Aucun défaut n'est placé ici : l'ouvrir est toujours un choix de l'exploitant.
     */
    public static final String FENETRE_DE_REPRISE = defar.socle.moteur.Reprises.PROPRIETE_FENETRE;

    /** Variable d'environnement de la fenêtre, lue telle quelle si la propriété n'est pas posée autrement. */
    public static final String VARIABLE_DE_LA_FENETRE = "DEFAR_REPRISE_DE_DONNEES_JUSQUA";

    /** Motif de l'ouverture de la fenêtre, texte libre de l'exploitant, servi par {@code GET /api/imports} ({@code window.reason}). */
    public static final String MOTIF_DE_REPRISE = defar.socle.moteur.Reprises.PROPRIETE_MOTIF;

    /** Variable d'environnement du motif, lue telle quelle si la propriété n'est pas posée autrement. */
    public static final String VARIABLE_DU_MOTIF = "DEFAR_REPRISE_DE_DONNEES_MOTIF";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environnement, SpringApplication application) {
        environnement.getPropertySources().addLast(new MapPropertySource(SOURCE, Map.of("spring.mvc.formcontent.filter.enabled", "false",
                "spring.servlet.multipart.resolve-lazily", "true")));
    }
}
