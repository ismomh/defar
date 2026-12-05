package defar.socle.processus;

import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;

import defar.socle.moteur.Moteur;

/**
 * Traitement périodique, en production : échéances des circuits d'approbation (relances, escalades,
 * approbateurs enfin trouvés) et livraison des événements restés en attente (serveur arrêté pendant
 * une livraison, réaction d'une autre instance interrompue). À l'essai, l'horloge est figée et c'est
 * {@code POST /api/essai/horloge} qui déclenche les échéances.
 */
public final class ReprisePeriodique implements SmartLifecycle {

    private static final Logger JOURNAL = LoggerFactory.getLogger(ReprisePeriodique.class);

    private final Moteur moteur;
    private final Duration intervalle;
    private ScheduledExecutorService planificateur;

    public ReprisePeriodique(Moteur moteur, Duration intervalle) {
        this.moteur = moteur;
        this.intervalle = intervalle;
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

    /** Un passage : une erreur est journalisée, le passage suivant réessaie. */
    void traiter() {
        try {
            moteur.processus().echeances();
        } catch (RuntimeException e) {
            JOURNAL.error("Reprise périodique en échec", e);
        }
    }

    @Override
    public synchronized void stop() {
        if (planificateur != null) {
            planificateur.shutdownNow();
            planificateur = null;
        }
    }

    @Override
    public synchronized boolean isRunning() {
        return planificateur != null;
    }
}
