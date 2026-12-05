package defar.socle.essai;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;

import defar.socle.donnees.Magasin;
import defar.socle.moteur.Moteur;

/**
 * Mise en route du mode essai : le schéma de la base est refait d'après le modèle (il a pu changer
 * depuis le dernier démarrage), puis les données sont réinitialisées comme par
 * {@code POST /api/essai/reinitialiser} — données de référence et jeu d'essai, horloge figée.
 */
public final class DemarrageEssai implements ApplicationRunner {

    private static final Logger JOURNAL = LoggerFactory.getLogger(DemarrageEssai.class);

    private final Magasin magasin;
    private final Moteur moteur;

    public DemarrageEssai(Magasin magasin, Moteur moteur) {
        this.magasin = magasin;
        this.moteur = moteur;
    }

    @Override
    public void run(ApplicationArguments arguments) {
        magasin.recreerSchema();
        moteur.chargement().reinitialiser(null, List.of());
        JOURNAL.info("Mode essai : schéma recréé, données d'essai chargées, horloge figée sur {} ; {} persona(s)",
                moteur.instant(), moteur.utilisateurs().size());
    }
}
