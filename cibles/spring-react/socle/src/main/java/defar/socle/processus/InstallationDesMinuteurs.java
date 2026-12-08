package defar.socle.processus;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;

import defar.socle.moteur.Moteur;

/**
 * Hors essai : au démarrage, après la vérification de la base, l'état des minuteurs qui n'en ont pas est
 * initialisé (dernière échéance passée, sans exécution ; {@code INSERT … ON CONFLICT DO NOTHING}) : un minuteur
 * ajouté à une application en service ne rattrape pas le passé, et deux instances qui démarrent ensemble ne se
 * gênent pas.
 */
public final class InstallationDesMinuteurs implements SmartInitializingSingleton {

    private static final Logger JOURNAL = LoggerFactory.getLogger(InstallationDesMinuteurs.class);

    private final Moteur moteur;

    /** @param verification la vérification de la base, faite avant (ou {@code null}) */
    public InstallationDesMinuteurs(Moteur moteur, Object verification) {
        this.moteur = moteur;
    }

    @Override
    public void afterSingletonsInstantiated() {
        if (moteur.modele().minuteurs().isEmpty()) {
            return;
        }
        moteur.processus().installer();
        JOURNAL.info("Minuteurs : {} initialisé(s) sans exécution s'ils ne l'étaient pas", moteur.modele().minuteurs().size());
    }
}
