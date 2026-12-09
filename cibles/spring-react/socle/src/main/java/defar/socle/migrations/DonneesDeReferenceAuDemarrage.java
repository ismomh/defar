package defar.socle.migrations;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Nommage;
import defar.socle.moteur.Chargement.LigneInstallee;
import defar.socle.moteur.Moteur;

/**
 * En production, au démarrage, une fois la base vérifiée : installe les données de référence du modèle
 * ({@code seed}, listes de référence) qui ne l'ont jamais été, et le consigne dans
 * {@code defar_donnee_initiale}. Chaque ligne ne s'installe qu'<b>une fois</b> : modifiée ou supprimée
 * ensuite dans l'application, elle n'est pas rétablie ; ajoutée au modèle dans une nouvelle version, elle
 * est installée au démarrage de cette version. Deux instances qui démarrent ensemble s'attendent (verrou
 * consultatif de la transaction) : une seule installe.
 *
 * <p>Le moteur de référence charge les mêmes données à sa mise en service ({@code installer}) ; une base
 * de production n'étant jamais vide d'une version à l'autre, l'installation y est faite ligne par ligne.
 */
public final class DonneesDeReferenceAuDemarrage implements SmartInitializingSingleton {

    private static final Logger JOURNAL = LoggerFactory.getLogger(DonneesDeReferenceAuDemarrage.class);

    private final Moteur moteur;
    private final JdbcTemplate jdbc;
    private final VerificationAuDemarrage verification;

    /** @param verification vérification de la base à faire d'abord, ou {@code null} si elle est coupée */
    public DonneesDeReferenceAuDemarrage(Moteur moteur, JdbcTemplate jdbc, VerificationAuDemarrage verification) {
        this.moteur = moteur;
        this.jdbc = jdbc;
        this.verification = verification;
    }

    @Override
    public void afterSingletonsInstantiated() {
        if (verification != null) {
            verification.verifier();
        }
        installer();
        // Les avertissements de démarrage (rôle réservé à une structure absente) sont journalisés par
        // AvertissementsAuDemarrage, une fois le contexte prêt, que ce composant soit présent ou non.
    }

    /** Installe ce qui manque ; rend les lignes prises en compte (créées, ou trouvées déjà là). */
    public List<LigneInstallee> installer() {
        String table = Nommage.citer(Nommage.TABLE_DONNEES_INITIALES);
        List<LigneInstallee> prises = moteur.transaction(() -> {
            jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?), hashtext(current_schema()))", ligne -> null, Nommage.TABLE_DONNEES_INITIALES);
            Set<String> installees = new HashSet<>(jdbc.query("SELECT entite, identite FROM " + table,
                    (ligne, rang) -> ligne.getString(1) + "/" + ligne.getString(2)));
            List<LigneInstallee> lignes = moteur.chargement().installerManquantes(installees, JOURNAL::warn);
            for (LigneInstallee ligne : lignes) {
                jdbc.update("INSERT INTO " + table + " (entite, identite, enregistrement, version, installee_le, creee) VALUES (?, ?, ?, ?, now(), ?)",
                        ligne.entite(), ligne.identite(), UUID.fromString(ligne.id()), moteur.modele().app().version(), ligne.creee());
            }
            return lignes;
        });
        long creees = prises.stream().filter(LigneInstallee::creee).count();
        if (prises.isEmpty()) {
            JOURNAL.info("Données de référence : rien à installer");
        } else {
            JOURNAL.info("Données de référence : {} ligne(s) installée(s), {} déjà présente(s) prise(s) en compte", creees, prises.size() - creees);
        }
        return prises;
    }
}
