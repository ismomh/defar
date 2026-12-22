package defar.socle.migrations;

import static defar.socle.donnees.Nommage.citer;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import defar.socle.donnees.Nommage;
import defar.socle.donnees.SchemaSql;
import defar.socle.modele.Entite;
import defar.socle.modele.Enumeration;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;

/**
 * Enregistrements d'un état retiré, déplacés vers un autre par une mise à jour (docs/conception-mise-a-jour.md, M8) :
 * l'état est écrit sans franchir de transition, donc sans notification, événement, document ni appel sortant. Le
 * déplacement s'inscrit à l'historique ({@code migrated}, source {@code update}), et un circuit resté ouvert est clos
 * ({@code closedBy: "update"}). Si le nouvel état en ouvre un, l'application l'ouvre à son démarrage
 * ({@code defar.socle.processus.EtatsDeplacesAuDemarrage}) : ses approbateurs se calculent, SQL ne le sait pas.
 *
 * <p>Un enregistrement supprimé change d'état comme les autres, sans entrée : plus personne ne lit son historique.
 */
final class EtatsDeplaces {

    private EtatsDeplaces() {
    }

    /** Instructions à passer avant que l'état change : elles choisissent les enregistrements par l'ancien. */
    static List<String> instructions(Modele ancien, Modele nouveau, Entite e, Membre champ, String depart, String arrivee) {
        Set<String> cycles = new LinkedHashSet<>();
        Map<List<String>, String> libelles = new LinkedHashMap<>();
        circuits(nouveau, e.ref(), champ.nom(), cycles, libelles);
        // Un circuit que la nouvelle version n'a plus garde le libellé qu'il avait.
        circuits(ancien, e.ref(), champ.nom(), cycles, libelles);
        if (cycles.isEmpty()) {
            return List.of();
        }
        String acteur = SchemaSql.litteral("Mise à jour " + nouveau.app().version());
        String concernes = "FROM " + citer(Nommage.table(e)) + " t WHERE t." + citer(Nommage.colonne(champ)) + " = " + SchemaSql.litteral(depart)
                + (e.comportements().suppressionLogique() ? " AND NOT t." + citer(Nommage.SUPPRIME) : "");
        String historique = citer(Nommage.TABLE_HISTORIQUE);
        String ouverts = "a.\"statut\" = 'open' AND a.\"entite\" = " + SchemaSql.litteral(e.ref()) + " AND a.\"workflow\" IN (" + SchemaSql.litteraux(cycles)
                + ") AND a.\"enregistrement\" IN (SELECT t." + citer(Nommage.ID) + " " + concernes + ")";
        List<String> instructions = new ArrayList<>();
        instructions.add("INSERT INTO " + historique + " (\"id\", \"entite\", \"enregistrement\", \"sorte\", \"instant\", \"par_libelle\", \"etat_depart\", \"etat_arrivee\", "
                + "\"libelles\", \"source\") SELECT gen_random_uuid(), " + SchemaSql.litteral(e.ref()) + ", t." + citer(Nommage.ID) + ", 'migrated', now(), " + acteur + ", "
                + SchemaSql.litteral(depart) + ", " + SchemaSql.litteral(arrivee) + ", jsonb_build_object('fromLabel', " + SchemaSql.litteral(libelle(ancien, champ, depart))
                + ", 'toLabel', " + SchemaSql.litteral(libelle(nouveau, champ, arrivee)) + "), 'update' " + concernes);
        instructions.addAll(clore(ouverts, libelles, nouveau));
        return instructions;
    }

    /** Clôture, par la mise à jour, des circuits que désigne {@code ouverts} (condition sur {@code a}), avec leur entrée à l'historique. */
    private static List<String> clore(String ouverts, Map<List<String>, String> libelles, Modele nouveau) {
        String acteur = SchemaSql.litteral("Mise à jour " + nouveau.app().version());
        String historique = citer(Nommage.TABLE_HISTORIQUE);
        String approbations = citer(Nommage.TABLE_APPROBATIONS);
        List<String> instructions = new ArrayList<>();
        StringBuilder nom = new StringBuilder();
        libelles.forEach((cle, libelle) -> nom.append(nom.isEmpty() ? "CASE" : "").append(" WHEN a.\"workflow\" = ").append(SchemaSql.litteral(cle.get(0)))
                .append(" AND a.\"circuit\" = ").append(SchemaSql.litteral(cle.get(1))).append(" THEN ").append(SchemaSql.litteral(libelle)));
        String libelleDuCircuit = nom.isEmpty() ? "a.\"circuit\"" : nom + " ELSE a.\"circuit\" END";
        instructions.add("INSERT INTO " + historique + " (\"id\", \"entite\", \"enregistrement\", \"sorte\", \"instant\", \"par_libelle\", \"transition\", \"circuit\", "
                + "\"circuit_ouvert\", \"issue\", \"libelles\", \"source\") SELECT gen_random_uuid(), a.\"entite\", a.\"enregistrement\", 'closed', now(), " + acteur
                + ", 'update', a.\"circuit\", a.\"id\", 'cancelled', jsonb_build_object('circuitLabel', " + libelleDuCircuit + "), 'update' FROM " + approbations + " a WHERE " + ouverts);
        instructions.add("UPDATE " + approbations + " a SET \"statut\" = 'cancelled', \"close_le\" = now() WHERE " + ouverts);
        return instructions;
    }

    /** Circuits ouverts d'une transition : ceux de la version de départ, ou ceux que garde une version d'avant. */
    static String circuitsOuverts(String cycle, String transition) {
        return "a.\"statut\" = 'open' AND a.\"workflow\" = " + SchemaSql.litteral(cycle) + " AND a.\"transition\" = " + SchemaSql.litteral(transition);
    }

    /** Recommencer (M7) : le circuit ouvert est clos ; l'application ouvre celui de la nouvelle version à son démarrage. */
    static List<String> recommencer(Modele ancien, Modele nouveau, String cycle, String ouverts) {
        Map<List<String>, String> libelles = new LinkedHashMap<>();
        for (Modele m : List.of(nouveau, ancien)) {
            m.workflows().stream().filter(w -> cycle.equals(w.get("id")))
                    .forEach(w -> circuits(m, String.valueOf(w.get("entity")), String.valueOf(w.get("stateField")), new LinkedHashSet<>(), libelles));
        }
        return clore(ouverts, libelles, nouveau);
    }

    private static void circuits(Modele modele, String entite, String champ, Set<String> cycles, Map<List<String>, String> libelles) {
        for (Map<String, Object> w : modele.workflows()) {
            if (!entite.equals(w.get("entity")) || !champ.equals(w.get("stateField")) || !(w.get("id") instanceof String id)) {
                continue;
            }
            cycles.add(id);
            if (w.get("approvals") instanceof Map<?, ?> approbations) {
                approbations.forEach((circuit, definition) -> {
                    if (definition instanceof Map<?, ?> d && d.get("label") instanceof String libelle) {
                        libelles.putIfAbsent(List.of(id, String.valueOf(circuit)), libelle);
                    }
                });
            }
        }
    }

    private static String libelle(Modele modele, Membre champ, String code) {
        Enumeration liste = modele.enumerations().get(champ.enumeration());
        return liste == null ? code : liste.valeurs().stream().filter(v -> v.code().equals(code)).map(Enumeration.Valeur::libelle).filter(Objects::nonNull).findFirst().orElse(code);
    }
}
