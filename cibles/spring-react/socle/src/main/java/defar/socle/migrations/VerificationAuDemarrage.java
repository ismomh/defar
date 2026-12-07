package defar.socle.migrations;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Schema;
import defar.socle.modele.Modele;

/**
 * En production, une fois les migrations Flyway passées (elles le sont pendant la création des beans,
 * donc avant ce contrôle) et avant que l'application ne serve ou ne traite quoi que ce soit : la base
 * doit correspondre au modèle, sans quoi l'application refuse de démarrer en disant ce qui manque.
 */
public final class VerificationAuDemarrage implements SmartInitializingSingleton {

    private static final Logger JOURNAL = LoggerFactory.getLogger(VerificationAuDemarrage.class);

    private final JdbcTemplate jdbc;
    private final Modele modele;
    private volatile boolean faite;

    public VerificationAuDemarrage(JdbcTemplate jdbc, Modele modele) {
        this.jdbc = jdbc;
        this.modele = modele;
    }

    @Override
    public void afterSingletonsInstantiated() {
        verifier();
    }

    /** Vérifie la base, une seule fois (l'installation des données de référence l'appelle d'abord). */
    public synchronized void verifier() {
        if (faite) {
            return;
        }
        VerificationDeLaBase verification = VerificationDeLaBase.verifier(jdbc, Schema.de(modele));
        verification.avertissements().forEach(avertissement -> JOURNAL.warn("Base : {}", avertissement));
        if (!verification.conforme()) {
            throw new IllegalStateException("La base ne correspond pas au modèle « " + modele.app().nom() + " » version " + modele.app().version()
                    + " (" + verification.ecarts().size() + " écart(s)) : écrivez et appliquez la migration de cette version "
                    + "(cibles/spring-react/fabriquer.js), ou prenez les décisions « À DÉCIDER » de la dernière.\n  - "
                    + String.join("\n  - ", verification.ecarts()));
        }
        faite = true;
        JOURNAL.info("Base conforme au modèle « {} » version {} ({} tables)", modele.app().nom(), modele.app().version(), Schema.de(modele).tables().size());
    }
}
