package defar.socle.migrations;

import java.util.Arrays;
import java.util.Comparator;
import java.util.List;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.flywaydb.core.api.MigrationState;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Nommage;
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
    private final Flyway flyway;
    private volatile boolean faite;

    public VerificationAuDemarrage(JdbcTemplate jdbc, Modele modele) {
        this(jdbc, modele, null);
    }

    /** @param flyway migrations de l'application, pour reconnaître une base migrée par une version plus récente ; ou {@code null} */
    public VerificationAuDemarrage(JdbcTemplate jdbc, Modele modele, Flyway flyway) {
        this.jdbc = jdbc;
        this.modele = modele;
        this.flyway = flyway;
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
        MigrationInfo[] toutes = flyway == null ? new MigrationInfo[0] : flyway.info().all();
        List<MigrationInfo> futures = Arrays.stream(toutes)
                .filter(i -> i.getState() == MigrationState.FUTURE_SUCCESS || i.getState() == MigrationState.FUTURE_FAILED)
                .sorted(Comparator.comparing(MigrationInfo::getVersion)).toList();
        versionServie(futures.isEmpty());
        if (!futures.isEmpty()) {
            String enAvance = enAvance(toutes, futures);
            if (!verification.conforme()) {
                throw new IllegalStateException(enAvance + " : cette version de l'application ne peut pas servir cette base (" + verification.ecarts().size()
                        + " écart(s)). Redéployez la version de l'application qui a appliqué ces migrations, ou restaurez la sauvegarde "
                        + "faite avant elles (docs/cibles/spring-react.md, « Revenir en arrière ») ; n'écrivez pas de migration pour cela.\n  - "
                        + String.join("\n  - ", verification.ecarts()));
            }
            JOURNAL.warn("{} : la base reste compatible avec cette version (ajouts seulement), qui démarre.", enAvance);
        }
        if (!verification.conforme()) {
            throw new IllegalStateException("La base ne correspond pas au modèle « " + modele.app().nom() + " » version " + modele.app().version()
                    + " (" + verification.ecarts().size() + " écart(s)) : écrivez et appliquez la migration de cette version "
                    + "(cibles/spring-react/fabriquer.js) ; une décision « À DÉCIDER » marquée tranchée sans que son instruction soit jouée "
                    + "se rattrape par une migration de plus.\n  - "
                    + String.join("\n  - ", verification.ecarts()));
        }
        faite = true;
        JOURNAL.info("Base conforme au modèle « {} » version {} ({} tables)", modele.app().nom(), modele.app().version(), Schema.de(modele).tables().size());
    }

    /**
     * Refuse une base qui n'est pas celle de cette application, ou que ses migrations ont laissée à une autre version
     * ({@code base-inattendue}, docs/conception-mise-a-jour.md, M1). Une base sans ligne (schéma créé sans migration) ne
     * dit rien ; une base en avance est jugée par sa conformité.
     */
    private void versionServie(boolean aJour) {
        if (jdbc.queryForObject("SELECT to_regclass('" + Nommage.citer(Nommage.TABLE_VERSIONS) + "') IS NULL", Boolean.class)) {
            return; // la vérification du schéma dit la table absente
        }
        List<String[]> lignes = jdbc.query("SELECT \"application\", \"version\" FROM " + Nommage.citer(Nommage.TABLE_VERSIONS) + " ORDER BY \"rang\" DESC LIMIT 1",
                (ligne, rang) -> new String[] { ligne.getString(1), ligne.getString(2) });
        if (lignes.isEmpty()) {
            return;
        }
        String[] servie = lignes.get(0);
        boolean memeApplication = servie[0].equals(modele.app().nom());
        if (!memeApplication || (aJour && !servie[1].equals(modele.app().version()))) {
            throw new IllegalStateException("base-inattendue : la base est celle de « " + servie[0] + " » version " + servie[1] + ", l'application est « "
                    + modele.app().nom() + " » version " + modele.app().version() + ". " + (memeApplication
                            ? "L'historique des migrations de cette application ne contient pas l'étape de sa version : refaites la fabrication avec cet historique."
                            : "Vérifiez l'adresse de la base (DEFAR_BASE_URL)."));
        }
    }

    /**
     * Message d'une base migrée par une version plus récente de l'application.
     *
     * @param futures migrations appliquées à la base que cette application ne connaît pas, de la plus ancienne à la plus récente
     */
    private String enAvance(MigrationInfo[] toutes, List<MigrationInfo> futures) {
        String locale = Arrays.stream(toutes).filter(i -> !futures.contains(i) && i.getVersion() != null)
                .max(Comparator.comparing(MigrationInfo::getVersion)).map(i -> i.getVersion().getVersion()).orElse("aucune");
        MigrationInfo derniere = futures.get(futures.size() - 1);
        return "La base est en version " + derniere.getVersion().getVersion() + " (« " + derniere.getScript() + " »), l'application « "
                + modele.app().nom() + " » " + modele.app().version() + " n'a ses migrations que jusqu'à la version " + locale
                + " : la base a été migrée par une version plus récente";
    }
}
