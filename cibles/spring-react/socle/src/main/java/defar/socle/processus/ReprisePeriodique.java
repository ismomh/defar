package defar.socle.processus;

import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.zip.CRC32;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.moteur.Moteur;

/**
 * Traitement périodique, en production : échéances des circuits d'approbation (relances, escalades,
 * approbateurs enfin trouvés) et livraison des événements restés en attente (serveur arrêté pendant
 * une livraison, réaction d'une autre instance interrompue). À l'essai, l'horloge est figée et c'est
 * {@code POST /api/essai/horloge} qui déclenche les échéances.
 *
 * <p>Plusieurs instances : un passage ne se fait que sous un verrou consultatif de PostgreSQL, propre à
 * l'application ({@code pg_try_advisory_lock}) ; l'instance qui ne l'obtient pas passe son tour. Le verrou
 * est tenu par une connexion dédiée et tombe avec elle si l'instance meurt. Les événements, eux, ne sont
 * livrés que par un livreur à la fois, sous un verrou consultatif de transaction ({@code Evenements}) : deux
 * livraisons simultanées ne se marchent pas dessus et l'ordre d'émission est gardé.
 *
 * <p>Arrêt : le passage en cours se termine (au plus {@link #DELAI_D_ARRET}) avant que la connexion à la
 * base ne soit fermée.
 */
public final class ReprisePeriodique implements SmartLifecycle {

    private static final Logger JOURNAL = LoggerFactory.getLogger(ReprisePeriodique.class);
    static final Duration DELAI_D_ARRET = Duration.ofSeconds(30);

    private final Moteur moteur;
    private final JdbcTemplate jdbc;
    private final Duration intervalle;
    private final long verrou;
    private ScheduledExecutorService planificateur;

    public ReprisePeriodique(Moteur moteur, JdbcTemplate jdbc, Duration intervalle) {
        this.moteur = moteur;
        this.jdbc = jdbc;
        this.intervalle = intervalle;
        this.verrou = verrou(moteur.modele().app().nom());
    }

    /** Clé du verrou consultatif : déduite du nom de l'application, pour que deux applications d'une même base ne se gênent pas. */
    static long verrou(String application) {
        CRC32 empreinte = new CRC32();
        empreinte.update(("defar-reprise:" + application).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        return empreinte.getValue();
    }

    @Override
    public synchronized void start() {
        planificateur = Executors.newSingleThreadScheduledExecutor(tache -> {
            Thread fil = new Thread(tache, "defar-reprise");
            fil.setDaemon(true);
            return fil;
        });
        planificateur.scheduleWithFixedDelay(this::traiter, intervalle.toMillis(), intervalle.toMillis(), TimeUnit.MILLISECONDS);
        JOURNAL.info("Reprise périodique des échéances et des événements toutes les {}", intervalle);
    }

    /** Un passage, sous le verrou : une erreur est journalisée, le passage suivant réessaie. */
    void traiter() {
        try {
            Boolean fait = jdbc.execute((ConnectionCallback<Boolean>) connexion -> {
                try (var prise = connexion.prepareStatement("SELECT pg_try_advisory_lock(?)")) {
                    prise.setLong(1, verrou);
                    try (var resultat = prise.executeQuery()) {
                        if (!resultat.next() || !resultat.getBoolean(1)) {
                            return false;
                        }
                    }
                }
                try {
                    moteur.processus().echeances();
                } finally {
                    try (var liberation = connexion.prepareStatement("SELECT pg_advisory_unlock(?)")) {
                        liberation.setLong(1, verrou);
                        liberation.execute();
                    }
                }
                return true;
            });
            if (!Boolean.TRUE.equals(fait)) {
                JOURNAL.debug("Reprise périodique : une autre instance tient le verrou, passage sauté");
            }
        } catch (RuntimeException e) {
            JOURNAL.error("Reprise périodique en échec", e);
        }
    }

    @Override
    public synchronized void stop() {
        if (planificateur == null) {
            return;
        }
        planificateur.shutdown();
        try {
            if (!planificateur.awaitTermination(DELAI_D_ARRET.toMillis(), TimeUnit.MILLISECONDS)) {
                JOURNAL.warn("Reprise périodique interrompue à l'arrêt : le passage en cours sera repris au prochain démarrage");
                planificateur.shutdownNow();
            }
        } catch (InterruptedException e) {
            planificateur.shutdownNow();
            Thread.currentThread().interrupt();
        }
        planificateur = null;
    }

    @Override
    public synchronized boolean isRunning() {
        return planificateur != null;
    }
}
