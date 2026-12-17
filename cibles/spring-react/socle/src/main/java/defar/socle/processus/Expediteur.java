package defar.socle.processus;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;

import defar.socle.moteur.Moteur;

/**
 * Expéditeur des appels sortants, en production (docs/execution.md, « Tentatives et issues ») : sur son propre
 * pool de taille bornée ({@code DEFAR_APPELS_PARALLELES}, 4 par défaut), hors du verrou de reprise. Chaque fil
 * prend un appel dû (courte transaction), fait la requête hors de toute transaction, écrit l'issue par mise à
 * jour conditionnelle, puis livre les événements de résultat. La reprise périodique ne fait jamais d'appel
 * HTTP : elle réveille l'expéditeur. À l'arrêt, les fils sont interrompus : une tentative interrompue n'est pas
 * conclue (ni issue, ni journal, ni reprise consommée), l'appel reste en cours et il est repris à l'expiration de
 * son bail, comme tentative interrompue. Jamais instancié à l'essai.
 */
public final class Expediteur implements SmartLifecycle {

    private static final Logger JOURNAL = LoggerFactory.getLogger(Expediteur.class);
    /** Attente d'un fil sans appel dû, entre deux regards sur la file (un réveil l'interrompt). */
    private static final long ATTENTE_MS = 15_000;
    /** Attente de la fin de chaque fil à l'arrêt, une fois interrompu. */
    private static final long ATTENTE_ARRET_MS = 2_000;

    private final Moteur moteur;
    private final Appels appels;
    private final Evenements evenements;
    private final ClientHttp client;
    private final int paralleles;
    private final Object signal = new Object();
    private final List<Thread> fils = new ArrayList<>();
    private volatile boolean actif;
    private long reveils;

    /**
     * @param moteur        moteur de l'application (hors essai)
     * @param configuration lecture de la configuration (toutes sources), pour l'adresse et les secrets des services
     * @param paralleles    taille du pool
     */
    public Expediteur(Moteur moteur, Function<String, String> configuration, int paralleles) {
        if (moteur.modeEssai()) {
            throw new IllegalStateException("à l'essai, aucun client HTTP sortant n'est instancié : l'expéditeur ne connaît que le simulateur");
        }
        if (!(moteur.processus() instanceof MoteurDeProcessus processus)) {
            throw new IllegalStateException("l'expéditeur demande le moteur de processus du socle");
        }
        this.moteur = moteur;
        this.appels = processus.appels();
        this.evenements = processus.evenements();
        this.client = new ClientHttp(configuration);
        this.paralleles = Math.max(1, paralleles);
        appels.brancherReveil(this::reveiller);
    }

    /** Réveille les fils en attente : des appels sont peut-être dus. */
    public void reveiller() {
        synchronized (signal) {
            reveils++;
            signal.notifyAll();
        }
    }

    /**
     * Fait au plus une tentative d'un appel dû, sur le fil appelant : prise, requête, issue, livraison. Rend
     * {@code false} s'il n'y avait pas d'appel dû. (Les fils du pool bouclent dessus ; les tests l'appellent.)
     */
    public boolean envoyerUn() {
        Appels.Appel appel = appels.prendre();
        if (appel == null) {
            return false;
        }
        Map<String, Object> service = appels.definitionDuService(appel.service());
        ClientHttp.Tentative tentative = client.tenter(service, appel);
        if (Thread.currentThread().isInterrupted()) {
            // Arrêt de l'expéditeur pendant la tentative : elle n'a pas abouti. L'appel reste en_cours ; à
            // l'expiration de son bail, la reprise le compte comme une tentative interrompue (conception, 8.5).
            JOURNAL.info("Appel {} ({} {}) : tentative {} abandonnée à l'arrêt, reprise à l'expiration du bail", appel.id(), appel.service(),
                    appel.operation(), appel.tentative());
            return true;
        }
        if (appels.conclure(appel, tentative.resultat(), tentative.categorie())) {
            evenements.livrer();
        } else {
            JOURNAL.info("Appel {} ({} {}) : issue de la tentative {} jetée, le bail avait expiré et l'appel a été repris", appel.id(),
                    appel.service(), appel.operation(), appel.tentative());
        }
        return true;
    }

    private void boucler() {
        while (actif) {
            long vu;
            synchronized (signal) {
                vu = reveils;
            }
            try {
                if (envoyerUn()) {
                    continue;
                }
            } catch (RuntimeException e) {
                JOURNAL.warn("Expéditeur : tentative interrompue{}, l'appel sera repris à l'expiration de son bail",
                        ErreursTransitoires.est(e) ? " par une erreur transitoire de la base" : "", e);
            }
            synchronized (signal) {
                try {
                    if (actif && vu == reveils) {
                        signal.wait(ATTENTE_MS);
                    }
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
        }
    }

    @Override
    public synchronized void start() {
        if (actif || moteur.modele().services().isEmpty()) {
            return; // sans service, rien à envoyer
        }
        actif = true;
        for (int i = 0; i < paralleles; i++) {
            Thread fil = new Thread(this::boucler, "defar-expediteur-" + (i + 1));
            fil.setDaemon(true);
            fils.add(fil);
            fil.start();
        }
        JOURNAL.info("Expéditeur des appels sortants : {} fil(s)", paralleles);
    }

    @Override
    public synchronized void stop() {
        actif = false;
        reveiller();
        for (Thread fil : fils) {
            fil.interrupt();
        }
        for (Thread fil : fils) {
            try {
                fil.join(ATTENTE_ARRET_MS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            }
        }
        fils.clear();
    }

    @Override
    public boolean isRunning() {
        return actif;
    }

    Moteur moteur() {
        return moteur;
    }
}
