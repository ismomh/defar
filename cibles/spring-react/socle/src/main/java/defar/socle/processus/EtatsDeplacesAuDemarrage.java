package defar.socle.processus;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Nommage;
import defar.socle.migrations.VerificationAuDemarrage;
import defar.socle.modele.Modele;
import defar.socle.moteur.Moteur;

/**
 * Hors essai : au démarrage, ouvre les circuits d'approbation des enregistrements qu'une mise à jour a déplacés vers un
 * état qui en demande un (docs/conception-mise-a-jour.md, M8). L'auteur reste celui de la demande (celui du dernier
 * circuit, à défaut le créateur) : sans lui, une personne pourrait approuver sa propre demande. Aucune notification
 * n'est envoyée ; les approbateurs trouvent la demande dans leurs tâches.
 *
 * <p>Un enregistrement qui a eu un circuit ou une transition depuis son déplacement n'est plus concerné : redémarrer ne
 * rouvre rien. Deux instances qui démarrent ensemble s'attendent.
 */
public final class EtatsDeplacesAuDemarrage implements SmartInitializingSingleton {

    private static final Logger JOURNAL = LoggerFactory.getLogger(EtatsDeplacesAuDemarrage.class);

    private record Deplace(String entite, String enregistrement, String auteur) {
    }

    private final Moteur moteur;
    private final JdbcTemplate jdbc;
    private final VerificationAuDemarrage verification;

    /** @param verification la vérification de la base, à faire avant (ou {@code null}) */
    public EtatsDeplacesAuDemarrage(Moteur moteur, JdbcTemplate jdbc, VerificationAuDemarrage verification) {
        this.moteur = moteur;
        this.jdbc = jdbc;
        this.verification = verification;
    }

    @Override
    public void afterSingletonsInstantiated() {
        if (verification != null) {
            verification.verifier();
        }
        int ouverts = ouvrir();
        if (ouverts > 0) {
            JOURNAL.info("Mise à jour : circuit d'approbation ouvert pour {} enregistrement(s) déplacé(s) d'un état retiré", ouverts);
        }
    }

    /** Ouvre les circuits attendus ; rend le nombre d'enregistrements concernés. */
    int ouvrir() {
        Modele modele = moteur.modele();
        Workflows workflows = new Workflows(modele);
        return moteur.transaction(() -> {
            jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?), hashtext(current_schema()))", ligne -> null, "defar-etats-deplaces");
            int total = 0;
            for (String ref : modele.entites().keySet()) {
                List<String> soumis = workflows.de(ref).stream().flatMap(w -> w.transitions().stream()).filter(t -> t.circuit() != null)
                        .flatMap(t -> t.depuis().stream()).distinct().toList();
                if (soumis.isEmpty()) {
                    continue;
                }
                for (Deplace d : deplaces(ref, soumis)) {
                    moteur.processus().ouvrirCircuitsDeLaMiseAJour(d.entite(), d.enregistrement(), d.auteur());
                    total += 1;
                }
            }
            return total;
        });
    }

    private List<Deplace> deplaces(String ref, List<String> etats) {
        var e = moteur.modele().entite(ref);
        String createur = e.comportements().audit() ? "t." + Nommage.citer(Nommage.CREE_PAR) : "NULL";
        String vivant = e.comportements().suppressionLogique() ? " AND NOT t." + Nommage.citer(Nommage.SUPPRIME) : "";
        String approbations = Nommage.citer(Nommage.TABLE_APPROBATIONS);
        String historique = Nommage.citer(Nommage.TABLE_HISTORIQUE);
        Object[] parametres = java.util.stream.Stream.concat(java.util.stream.Stream.of(ref), etats.stream()).toArray();
        return jdbc.query("SELECT DISTINCT h.\"enregistrement\", COALESCE((SELECT a.\"ouverte_par\" FROM " + approbations + " a WHERE a.\"enregistrement\" = h.\"enregistrement\""
                + " ORDER BY a.\"rang\" DESC LIMIT 1), " + createur + ") AS auteur FROM " + historique + " h JOIN " + Nommage.citer(Nommage.table(e)) + " t ON t."
                + Nommage.citer(Nommage.ID) + " = h.\"enregistrement\"" + vivant + " WHERE h.\"sorte\" = 'migrated' AND h.\"entite\" = ? AND h.\"etat_arrivee\" IN ("
                + String.join(", ", etats.stream().map(x -> "?").toList()) + ")"
                + " AND NOT EXISTS (SELECT 1 FROM " + approbations + " a WHERE a.\"enregistrement\" = h.\"enregistrement\" AND a.\"rang\" > h.\"rang\")"
                + " AND NOT EXISTS (SELECT 1 FROM " + historique + " s WHERE s.\"enregistrement\" = h.\"enregistrement\" AND s.\"rang\" > h.\"rang\" AND s.\"sorte\" IN ('transition', 'migrated'))",
                (ligne, rang) -> new Deplace(ref, ligne.getString("enregistrement"), ligne.getString("auteur")), parametres);
    }
}
