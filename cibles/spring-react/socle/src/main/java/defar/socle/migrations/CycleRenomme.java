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
import defar.socle.modele.Modele;

/**
 * Transitions, circuits et étapes nommées qui changent de nom dans les cycles de vie d'une entité
 * (docs/conception-mise-a-jour.md, M5). Ces noms ne sont uniques que dans leur entité. La base les garde dans les
 * circuits enregistrés ({@code defar_approbation}) et dans l'historique des actes ({@code defar_historique}) : sans ce
 * suivi, une demande en cours ne retrouverait plus sa définition et l'application refuserait de démarrer
 * ({@code CircuitsAuDemarrage}). La personne, la date, l'issue et les libellés d'alors ne changent pas.
 *
 * @param transitions transitions renommées : ancien nom → nouveau
 * @param circuits    circuits renommés : ancien nom → nouveau
 * @param etapes      étapes renommées : ancien nom du circuit → (ancien nom de l'étape → nouveau)
 */
public record CycleRenomme(Map<String, String> transitions, Map<String, String> circuits, Map<String, Map<String, String>> etapes) {

    /** Noms d'une entité : transitions, circuits, étapes par circuit. */
    private record Noms(Set<String> transitions, Set<String> circuits, Map<String, Set<String>> etapes) {

        static Noms de(Modele modele, String entite) {
            Noms noms = new Noms(new LinkedHashSet<>(), new LinkedHashSet<>(), new LinkedHashMap<>());
            for (Map<String, Object> cycle : modele.workflows()) {
                if (!entite.equals(cycle.get("entity"))) {
                    continue;
                }
                for (Object t : cycle.get("transitions") instanceof List<?> l ? l : List.of()) {
                    noms.transitions.add(String.valueOf(((Map<?, ?>) t).get("id")));
                }
                if (cycle.get("approvals") instanceof Map<?, ?> circuits) {
                    circuits.forEach((id, circuit) -> {
                        noms.circuits.add(String.valueOf(id));
                        Set<String> etapes = noms.etapes.computeIfAbsent(String.valueOf(id), c -> new LinkedHashSet<>());
                        for (Object e : ((Map<?, ?>) circuit).get("steps") instanceof List<?> l ? l : List.of()) {
                            if (((Map<?, ?>) e).get("name") instanceof String nom) {
                                etapes.add(nom);
                            }
                        }
                    });
                }
            }
            return noms;
        }
    }

    /** Nom courant d'un élément au fil de la trace, et la source de son dernier renommage. */
    private static final class Suivi {

        private final Map<String, String> courant = new LinkedHashMap<>();
        private final Map<String, String> sources = new LinkedHashMap<>();

        Suivi(Set<String> noms) {
            noms.forEach(nom -> courant.put(nom, nom));
        }

        void renommer(Renommages.Operation op) {
            String nom = origine(op.ancien());
            if (nom != null) {
                courant.put(nom, op.nouveau());
                sources.put(nom, op.source());
            }
        }

        String origine(String nom) {
            return courant.entrySet().stream().filter(e -> Objects.equals(e.getValue(), nom)).map(Map.Entry::getKey).findFirst().orElse(null);
        }

        /** Renommages sans ambiguïté entre les noms des deux modèles, comme dans {@link Correspondance}. */
        Map<String, String> retenus(Set<String> anciens, Set<String> nouveaux, String quoi, String dans, boolean feminin, List<String> appliques,
                List<String> ecartes) {
            Map<String, String> retenus = new LinkedHashMap<>();
            courant.forEach((avant, apres) -> {
                if (avant.equals(apres) || !nouveaux.contains(apres)) {
                    return;
                }
                String source = sources.get(avant) == null ? "" : " (" + sources.get(avant) + ")";
                if (anciens.contains(apres) || nouveaux.contains(avant)) {
                    ecartes.add("renommage tracé : " + quoi + " « " + avant + " » de " + dans + " en « " + apres + " » écarté : "
                            + (anciens.contains(apres) ? "« " + apres + " » existait déjà" : "« " + avant + " » existe encore") + source);
                    return;
                }
                retenus.put(avant, apres);
                appliques.add(quoi + " « " + avant + " » de " + dans + " renommé" + (feminin ? "e" : "") + " « " + apres + " »" + source);
            });
            return retenus;
        }
    }

    /** Suivi des noms d'une entité de l'ancien modèle. */
    private record SuiviDEntite(Noms noms, Suivi transitions, Suivi circuits, Map<String, Suivi> etapes) {

        static SuiviDEntite de(Noms noms) {
            Map<String, Suivi> etapes = new LinkedHashMap<>();
            noms.etapes().forEach((circuit, liste) -> etapes.put(circuit, new Suivi(liste)));
            return new SuiviDEntite(noms, new Suivi(noms.transitions()), new Suivi(noms.circuits()), etapes);
        }

        void renommer(Renommages.Operation op) {
            switch (op.genre()) {
                case "transition" -> transitions.renommer(op);
                case "circuit" -> circuits.renommer(op);
                default -> {
                    String circuit = circuits.origine(op.cadre());
                    if (circuit != null) {
                        etapes.get(circuit).renommer(op);
                    }
                }
            }
        }
    }

    /**
     * Noms changés, par référence ancienne de l'entité ; seulement les entités touchées. La trace cite l'entité sous le
     * nom qu'elle portait alors, et l'étape dans le circuit nommé comme il l'était alors.
     */
    static Map<String, CycleRenomme> de(Modele ancien, Modele nouveau, Renommages renommages, Map<String, String> entites, List<String> appliques,
            List<String> ecartes) {
        if (renommages.operations().stream().noneMatch(Renommages.Operation::surCycle)) {
            return Map.of();
        }
        Map<String, String> entiteCourante = new LinkedHashMap<>();
        Map<String, SuiviDEntite> suivis = new LinkedHashMap<>();
        ancien.entites().keySet().forEach(ref -> {
            entiteCourante.put(ref, ref);
            suivis.put(ref, SuiviDEntite.de(Noms.de(ancien, ref)));
        });
        for (Renommages.Operation op : renommages.operations()) {
            String nom = op.module() + ":" + (op.surEntite() ? op.ancien() : op.entite());
            String ref = entiteCourante.entrySet().stream().filter(e -> e.getValue().equals(nom)).map(Map.Entry::getKey).findFirst().orElse(null);
            if (ref != null && op.surEntite()) {
                entiteCourante.put(ref, op.module() + ":" + op.nouveau());
            } else if (ref != null && op.surCycle()) {
                suivis.get(ref).renommer(op);
            }
        }
        Map<String, CycleRenomme> cycles = new LinkedHashMap<>();
        suivis.forEach((ref, suivi) -> {
            Noms avant = suivi.noms();
            Noms apres = Noms.de(nouveau, entites.getOrDefault(ref, ref));
            String dans = "« " + ref + " »";
            Map<String, String> transitions = suivi.transitions().retenus(avant.transitions(), apres.transitions(), "transition", dans, true, appliques, ecartes);
            Map<String, String> circuits = suivi.circuits().retenus(avant.circuits(), apres.circuits(), "circuit", dans, false, appliques, ecartes);
            Map<String, Map<String, String>> etapes = new LinkedHashMap<>();
            suivi.etapes().forEach((circuit, noms) -> {
                Set<String> nouvelles = apres.etapes().getOrDefault(circuits.getOrDefault(circuit, circuit), Set.of());
                Map<String, String> retenues = noms.retenus(avant.etapes().get(circuit), nouvelles, "étape", "« " + ref + " », circuit « " + circuit + " »", true,
                        appliques, ecartes);
                if (!retenues.isEmpty()) {
                    etapes.put(circuit, retenues);
                }
            });
            if (!transitions.isEmpty() || !circuits.isEmpty() || !etapes.isEmpty()) {
                cycles.put(ref, new CycleRenomme(transitions, circuits, etapes));
            }
        });
        return cycles;
    }

    /**
     * Instructions qui font suivre les noms, l'entité étant déjà désignée par sa référence nouvelle ; les étapes avant
     * les circuits, qu'elles citent sous leur ancien nom.
     *
     * @param historique la base a-t-elle déjà la table de l'historique (tables du système, version 6) ?
     * @param modifications a-t-elle déjà celle du journal des modifications (version 15) ?
     */
    List<String> instructions(String entite, boolean historique, boolean modifications) {
        List<String> instructions = new ArrayList<>();
        if (historique) {
            etapes.forEach((circuit, noms) -> instructions.add(suivre(Nommage.TABLE_HISTORIQUE, "etape", noms, entite,
                    " AND \"circuit\" = " + SchemaSql.litteral(circuit))));
        }
        for (String table : historique ? List.of(Nommage.TABLE_APPROBATIONS, Nommage.TABLE_HISTORIQUE) : List.of(Nommage.TABLE_APPROBATIONS)) {
            if (!transitions.isEmpty()) {
                instructions.add(suivre(table, "transition", transitions, entite, ""));
            }
            if (!circuits.isEmpty()) {
                instructions.add(suivre(table, "circuit", circuits, entite, ""));
            }
        }
        if (modifications && !transitions.isEmpty()) {
            instructions.add(suivre(Nommage.TABLE_MODIFICATIONS, "transition", transitions, entite, ""));
        }
        return instructions;
    }

    private static String suivre(String table, String colonne, Map<String, String> noms, String entite, String condition) {
        return "UPDATE " + citer(table) + " SET " + citer(colonne) + " = " + SchemaSql.codesRenommes(citer(colonne), noms) + " WHERE \"entite\" = "
                + SchemaSql.litteral(entite) + condition + " AND " + citer(colonne) + " IN (" + SchemaSql.litteraux(noms.keySet()) + ")";
    }
}
