package defar.socle.processus;

import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;

import defar.socle.courriels.EnvoiSmtp;
import defar.socle.courriels.ReglagesCourriel;
import defar.socle.modele.Application;
import defar.socle.moteur.Moteur;

/**
 * Expéditeur des courriels, en production (docs/conception-courriels.md, C6 à C8) : un seul fil, un message à la fois, au
 * débit réglé. Serveur injoignable ou qui refuse la connexion : tout s'arrête une minute, au lieu d'essayer chaque
 * message. À l'arrêt, le message en cours se termine. Sans serveur configuré, il ne fait rien. Jamais instancié à l'essai.
 */
public final class ExpediteurDeCourriels implements SmartLifecycle {

    private static final Logger JOURNAL = LoggerFactory.getLogger(ExpediteurDeCourriels.class);
    /** Attente entre deux regards sur une file vide. */
    private static final long ATTENTE_MS = 5_000;
    private static final long PAUSE_DU_SERVEUR_MS = 60_000;
    private static final long ENTRETIEN_MS = 60_000;
    /** Attente de la fin du message en cours, à l'arrêt ; au-delà, son bail expire et il repart. */
    private static final long ATTENTE_ARRET_MS = 15_000;

    private final Courriels courriels;
    private final EnvoiSmtp envoi;
    private final long intervalleMs;
    private final Object signal = new Object();
    private volatile boolean actif;
    private Thread fil;

    /** @param reglages réglages de l'envoi, ou {@code null} sans serveur configuré */
    public ExpediteurDeCourriels(Moteur moteur, ReglagesCourriel reglages) {
        if (moteur.modeEssai()) {
            throw new IllegalStateException("à l'essai, aucun client SMTP n'est instancié");
        }
        if (!(moteur.processus() instanceof MoteurDeProcessus processus)) {
            throw new IllegalStateException("l'expéditeur demande le moteur de processus du socle");
        }
        Application app = moteur.modele().app();
        this.courriels = processus.courriels();
        this.envoi = reglages == null ? null : new EnvoiSmtp(reglages, app.libelle() == null ? app.nom() : app.libelle());
        this.intervalleMs = reglages == null ? 0 : 60_000L / reglages.debit();
        if (reglages == null) {
            JOURNAL.info("Courriels : aucun serveur configuré ({}), les notifications restent dans l'application", ReglagesCourriel.SERVEUR);
            return;
        }
        courriels.activer(reglages.adressePublique());
        JOURNAL.info("Courriels : envoi par {}, {} par minute au plus{}", reglages, reglages.debit(),
                reglages.detournerVers() == null ? "" : ", tous détournés vers une seule adresse");
        if (app.utilisateurs() == null || app.utilisateurs().courriel() == null) {
            JOURNAL.warn("Courriels : le modèle ne dit pas où lire l'adresse d'une personne (auth.user.email), aucun ne partira");
        }
    }

    /** L'envoi est-il activé ? */
    public boolean active() {
        return envoi != null;
    }

    /** Nombre de courriels dans un état, sur la durée de conservation. */
    public double nombre(String etat) {
        return courriels.parEtat().getOrDefault(etat, 0L);
    }

    /** Âge du plus ancien courriel qui n'est pas parti, en secondes. */
    public double ageDuPlusAncien() {
        return courriels.ageDuPlusAncien();
    }

    /** Envoie au plus un courriel dû, sur le fil appelant ; {@code null} s'il n'y en avait pas. */
    EnvoiSmtp.Issue envoyerUn() {
        Courriels.Pris pris = courriels.prendre();
        if (pris == null) {
            return null;
        }
        EnvoiSmtp.Resultat resultat = envoi.envoyer(pris.notification(), pris.login(), pris.adresse(), pris.message());
        courriels.conclure(pris, resultat);
        return resultat.issue();
    }

    private void boucler() {
        long entretien = System.nanoTime() - TimeUnit.MILLISECONDS.toNanos(ENTRETIEN_MS);
        while (actif) {
            long attente = ATTENTE_MS;
            try {
                if (System.nanoTime() - entretien >= TimeUnit.MILLISECONDS.toNanos(ENTRETIEN_MS)) {
                    entretien = System.nanoTime();
                    courriels.entretenir();
                }
                EnvoiSmtp.Issue issue = envoyerUn();
                if (issue != null) {
                    attente = issue == EnvoiSmtp.Issue.SERVEUR ? PAUSE_DU_SERVEUR_MS : intervalleMs;
                }
            } catch (RuntimeException e) {
                JOURNAL.warn("Courriels : passage interrompu, un message pris repartira à l'expiration de son bail", e);
            }
            attendre(attente);
        }
    }

    private void attendre(long duree) {
        long fin = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(duree);
        synchronized (signal) {
            for (long reste = duree; actif && reste > 0; reste = TimeUnit.NANOSECONDS.toMillis(fin - System.nanoTime())) {
                try {
                    signal.wait(reste);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    actif = false;
                }
            }
        }
    }

    @Override
    public synchronized void start() {
        if (actif || envoi == null) {
            return;
        }
        actif = true;
        fil = new Thread(this::boucler, "defar-courriels");
        fil.setDaemon(true);
        fil.start();
    }

    @Override
    public synchronized void stop() {
        synchronized (signal) {
            actif = false;
            signal.notifyAll();
        }
        if (fil != null) {
            try {
                fil.join(ATTENTE_ARRET_MS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            fil = null;
        }
    }

    @Override
    public boolean isRunning() {
        return actif;
    }
}
