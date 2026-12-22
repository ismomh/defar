package defar.socle.essai;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;

import defar.socle.donnees.Magasin;
import defar.socle.moteur.Moteur;

/**
 * Mise en route du mode essai : le schéma de la base est refait d'après le modèle (il a pu changer
 * depuis le dernier démarrage), puis les données sont réinitialisées comme par
 * {@code POST /api/essai/reinitialiser} — données de référence et jeu d'essai, horloge figée.
 *
 * <p>Refaire le schéma efface ses données : le mode essai refuse donc de démarrer sur un schéma mené par
 * les migrations de production (historique de Flyway, ou {@code defar_migration} de la cible
 * dotnet-react), signe qu'on l'a pointé par erreur sur une base réelle (docs/cibles/spring-react.md,
 * « Migrations au démarrage »).
 *
 * <p>Cela se fait avant l'ouverture du serveur web (et non après le démarrage, comme le ferait un
 * {@code ApplicationRunner}) : sinon les premières requêtes arrivent sur une base sans tables.
 */
public final class DemarrageEssai implements SmartInitializingSingleton {

    private static final Logger JOURNAL = LoggerFactory.getLogger(DemarrageEssai.class);

    /** Historique des migrations de la cible dotnet-react (même schéma de base que celle-ci). */
    static final String HISTORIQUE_DOTNET = "defar_migration";

    private final Magasin magasin;
    private final Moteur moteur;
    private final List<String> historiques;
    private final String reprendre;

    /**
     * @param historiqueFlyway table de l'historique de Flyway en production ({@code spring.flyway.table},
     *                         {@code flyway_schema_history} par défaut)
     * @param reprendre        instant auquel figer l'horloge en gardant la base telle qu'elle est ({@code defar.essai.reprendre}) :
     *                         elle vient d'une version précédente et la chaîne de fabrication l'a migrée, pour jouer la suite
     *                         d'un scénario de mise à jour ; {@code null} : schéma recréé, jeu d'essai rechargé
     */
    public DemarrageEssai(Magasin magasin, Moteur moteur, String historiqueFlyway, String reprendre) {
        this.magasin = magasin;
        this.moteur = moteur;
        this.historiques = List.of(historiqueFlyway, HISTORIQUE_DOTNET);
        this.reprendre = reprendre;
    }

    @Override
    public void afterSingletonsInstantiated() {
        for (String historique : historiques) {
            if (magasin.tableVisible(historique)) {
                throw new IllegalStateException("Le profil « essai » refuse de démarrer : la base porte la table « " + historique
                        + " », l'historique des migrations d'une base de production. Le mode essai recrée son schéma à chaque démarrage "
                        + "et en effacerait toutes les données : pointez-le sur une base d'essai (spring.datasource.url, ou "
                        + "DEFAR_ESSAI_JDBC_URL pour les outils d'essai), ou démarrez sans le profil « essai ».");
            }
        }
        if (reprendre != null) {
            magasin.exigerConforme();
            moteur.reprendreLEssai(reprendre);
            JOURNAL.info("Mode essai : base gardée après sa mise à jour, horloge figée sur {}", moteur.instant());
            return;
        }
        magasin.recreerSchema();
        moteur.chargement().reinitialiser(null, List.of());
        JOURNAL.info("Mode essai : schéma recréé, données d'essai chargées, horloge figée sur {} ; {} persona(s)",
                moteur.instant(), moteur.utilisateurs().size());
        moteur.avertissementsDeDemarrage().forEach(avertissement -> JOURNAL.warn("Démarrage : {}", avertissement));
    }
}
