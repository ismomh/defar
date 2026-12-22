package defar.socle.processus;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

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
 * état qui en demande un, ou dont elle a clos le circuit pour le recommencer (docs/conception-mise-a-jour.md, M7 et M8). L'auteur reste celui de la demande (celui du dernier
 * circuit, à défaut le créateur) : sans lui, une personne pourrait approuver sa propre demande. Aucune notification
 * n'est envoyée ; les approbateurs trouvent la demande dans leurs tâches.
 *
 * <p>Un enregistrement qui a eu un circuit ou une transition depuis son déplacement n'est plus concerné : redémarrer ne
 * rouvre rien. Deux instances qui démarrent ensemble s'attendent.
 */
public final class EtatsDeplacesAuDemarrage implements SmartInitializingSingleton {

    private static final Logger JOURNAL = LoggerFactory.getLogger(EtatsDeplacesAuDemarrage.class);

    private record Deplace(String entite, String enregistrement, String auteur, String auteurDeclare) {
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
            JOURNAL.info("Mise à jour : circuit d'approbation ouvert pour {} demande(s) déplacée(s) d'un état retiré ou qui recommencent", ouverts);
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
                // États d'où part une transition soumise à approbation, par champ d'état.
                Map<String, Set<String>> soumis = new LinkedHashMap<>();
                workflows.de(ref).forEach(w -> w.transitions().stream().filter(t -> t.circuit() != null)
                        .forEach(t -> soumis.computeIfAbsent(w.champEtat(), c -> new LinkedHashSet<>()).addAll(t.depuis())));
                if (soumis.isEmpty()) {
                    continue;
                }
                for (Deplace d : deplaces(ref, soumis)) {
                    moteur.processus().ouvrirCircuitsDeLaMiseAJour(d.entite(), d.enregistrement(), d.auteur(), d.auteurDeclare());
                    total += 1;
                }
            }
            return total;
        });
    }

    private List<Deplace> deplaces(String ref, Map<String, Set<String>> soumis) {
        var e = moteur.modele().entite(ref);
        String createur = e.comportements().audit() ? "t." + Nommage.citer(Nommage.CREE_PAR) : "NULL";
        String vivant = e.comportements().suppressionLogique() ? " AND NOT t." + Nommage.citer(Nommage.SUPPRIME) : "";
        String approbations = Nommage.citer(Nommage.TABLE_APPROBATIONS);
        String historique = Nommage.citer(Nommage.TABLE_HISTORIQUE);
        List<Object> parametres = new ArrayList<>(List.of(ref));
        String dansUnEtatSoumis = soumis.entrySet().stream().map(champ -> {
            parametres.addAll(champ.getValue());
            return "t." + Nommage.citer(Nommage.colonne(e.membre(champ.getKey()))) + " IN (" + String.join(", ", champ.getValue().stream().map(x -> "?").toList()) + ")";
        }).collect(Collectors.joining(" OR "));
        String dernier = " FROM " + approbations + " a WHERE a.\"enregistrement\" = h.\"enregistrement\" ORDER BY a.\"rang\" DESC LIMIT 1)";
        return jdbc.query("SELECT DISTINCT h.\"enregistrement\", COALESCE((SELECT a.\"ouverte_par\"" + dernier + ", " + createur + ") AS auteur, (SELECT a.\"auteur_declare\"" + dernier
                + " AS auteur_declare FROM " + historique + " h JOIN " + Nommage.citer(Nommage.table(e)) + " t ON t."
                + Nommage.citer(Nommage.ID) + " = h.\"enregistrement\"" + vivant + " WHERE (h.\"sorte\" = 'migrated' OR h.\"sorte\" = 'closed' AND h.\"source\" = 'update') AND h.\"entite\" = ? AND (" + dansUnEtatSoumis + ")"
                + " AND NOT EXISTS (SELECT 1 FROM " + approbations + " a WHERE a.\"enregistrement\" = h.\"enregistrement\" AND a.\"rang\" > h.\"rang\")"
                + " AND NOT EXISTS (SELECT 1 FROM " + historique + " s WHERE s.\"enregistrement\" = h.\"enregistrement\" AND s.\"rang\" > h.\"rang\" AND s.\"sorte\" IN ('transition', 'migrated'))",
                (ligne, rang) -> new Deplace(ref, ligne.getString("enregistrement"), ligne.getString("auteur"), ligne.getString("auteur_declare")), parametres.toArray());
    }
}
