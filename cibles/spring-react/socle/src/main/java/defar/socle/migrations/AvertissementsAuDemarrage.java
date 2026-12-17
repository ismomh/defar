package defar.socle.migrations;

import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Supplier;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationListener;
import org.springframework.context.event.ContextRefreshedEvent;

/**
 * En production, une fois le contexte prêt (base vérifiée, données de référence installées si elles doivent
 * l'être) : journalise les avertissements de démarrage du moteur ({@code Moteur.avertissementsDeDemarrage}), dont
 * « le rôle … ne vaut pour personne » pour un rôle réservé à une structure absente de la base
 * (docs/conception-cloisonnement.md, décision 8 : la clé de {@code for} est contrôlée « puis à chaque démarrage »).
 * Ce composant est toujours présent hors essai, que l'installation des données de référence soit coupée ou non
 * ({@code defar.donnees-de-reference.installer=false}) ; à l'essai, {@code DemarrageEssai} journalise les mêmes
 * avertissements après le chargement du jeu d'essai. Un contrôle impossible (base non vérifiée et incomplète) est
 * lui-même un avertissement, il n'empêche pas le démarrage.
 */
public final class AvertissementsAuDemarrage implements ApplicationListener<ContextRefreshedEvent> {

    private static final Logger JOURNAL = LoggerFactory.getLogger(AvertissementsAuDemarrage.class);

    private final Supplier<List<String>> avertissements;
    private final AtomicBoolean fait = new AtomicBoolean();

    public AvertissementsAuDemarrage(Supplier<List<String>> avertissements) {
        this.avertissements = avertissements;
    }

    @Override
    public void onApplicationEvent(ContextRefreshedEvent evenement) {
        if (fait.compareAndSet(false, true)) {
            journaliser();
        }
    }

    /** Journalise les avertissements ; rend les lignes écrites. */
    public List<String> journaliser() {
        List<String> lignes;
        try {
            lignes = avertissements.get();
        } catch (RuntimeException e) {
            lignes = List.of("contrôle des rôles réservés à une structure impossible : " + e.getMessage());
        }
        lignes.forEach(avertissement -> JOURNAL.warn("Démarrage : {}", avertissement));
        return lignes;
    }
}
