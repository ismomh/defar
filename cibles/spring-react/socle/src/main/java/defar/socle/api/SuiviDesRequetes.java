package defar.socle.api;

import java.io.IOException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.web.filter.OncePerRequestFilter;

import defar.socle.moteur.Probleme;

/**
 * Suivi des requêtes pour l'exploitant (docs/cibles/spring-react.md, « Superviser ») : chaque requête reçoit une référence,
 * rendue dans {@code X-Request-Id}, inscrite dans chaque ligne de journal qu'elle produit et dans le corps des erreurs
 * {@code 5xx} ({@code requestId}). La personne qui signale une panne donne cette référence, qui mène à la bonne ligne.
 *
 * <p>Sont journalisées les réponses {@code 5xx} et les requêtes plus longues que {@code defar.journal.requete-lente}. Ces
 * lignes ne portent ni la personne, ni les paramètres, ni une valeur métier du chemin ({@link #sansValeur}).
 */
public final class SuiviDesRequetes extends OncePerRequestFilter implements Ordered {

    public static final String ENTETE = "X-Request-Id";

    private static final Logger JOURNAL = LoggerFactory.getLogger(SuiviDesRequetes.class);
    /** Référence reçue d'un mandataire ou d'une application appelante : reprise seulement sous cette forme. */
    private static final Pattern REFERENCE_ADMISE = Pattern.compile("[A-Za-z0-9_-]{8,64}");
    private static final Pattern IDENTIFIANT = Pattern.compile("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}");
    /** Routes dont le segment suivant est choisi par l'appelant : clé métier, code de vérification… */
    private static final Pattern CHEMIN_A_VALEUR = Pattern.compile(
            "(/api/(?:data/[^/]+/[^/]+|services/[^/]+/[^/]+|external/[^/]+/[^/]+/[^/]+|documents/verification|files|notifications)/)([^/]+)(.*)");
    private static final Set<String> MOTS_DES_ROUTES = Set.of("aggregate", "defaults", "validate", "count");

    private final Duration lente;

    /** @param lente durée au-delà de laquelle une requête est journalisée ; zéro : jamais */
    public SuiviDesRequetes(Duration lente) {
        this.lente = lente;
    }

    /** Avant tout autre filtre, sécurité comprise : un refus porte aussi sa référence. */
    @Override
    public int getOrder() {
        return HIGHEST_PRECEDENCE;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest requete, HttpServletResponse reponse, FilterChain suite) throws ServletException, IOException {
        String recue = requete.getHeader(ENTETE);
        String reference = recue != null && REFERENCE_ADMISE.matcher(recue).matches() ? recue
                : HexFormat.of().toHexDigits(ThreadLocalRandom.current().nextLong());
        reponse.setHeader(ENTETE, reference);
        MDC.put(Probleme.CLE_DE_REQUETE, reference);
        long debut = System.nanoTime();
        try {
            suite.doFilter(requete, reponse);
        } finally {
            Duration duree = Duration.ofNanos(System.nanoTime() - debut);
            boolean trop = lente.isPositive() && duree.compareTo(lente) >= 0;
            if (reponse.getStatus() >= 500 || trop) {
                JOURNAL.warn("{} : {} {}, réponse {} en {} ms", reponse.getStatus() >= 500 ? "Requête en échec" : "Requête lente", requete.getMethod(),
                        sansValeur(requete.getRequestURI().substring(requete.getContextPath().length())), reponse.getStatus(), duree.toMillis());
            }
            MDC.remove(Probleme.CLE_DE_REQUETE);
        }
    }

    /** Chemin sans la valeur qu'il peut porter ; un identifiant technique (UUID) est gardé, il sert au diagnostic. */
    static String sansValeur(String chemin) {
        Matcher m = CHEMIN_A_VALEUR.matcher(chemin);
        if (!m.matches() || MOTS_DES_ROUTES.contains(m.group(2)) || IDENTIFIANT.matcher(m.group(2)).matches()) {
            return chemin;
        }
        return m.group(1) + "…" + m.group(3);
    }
}
