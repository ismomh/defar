package defar.socle.processus;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import defar.socle.json.Nombres;
import defar.socle.moteur.Moteur;

/**
 * Simulations du mode essai (docs/execution.md, « Simulateur ») : forme d'une simulation, celle de
 * {@code trial.schema.json} ({@code $defs/simulation}) — {@code { status, body? }} (status entier de 100 à 599),
 * {@code { timeout: true }}, ou une liste non vide de ces réponses.
 */
public final class JeuEtSimulations {

    private JeuEtSimulations() {
    }

    /** Copie modifiable des simulations (service → opération → simulation). */
    static Map<String, Map<String, Object>> copie(Map<String, Map<String, Object>> simulations) {
        Map<String, Map<String, Object>> copie = new LinkedHashMap<>();
        if (simulations != null) {
            simulations.forEach((service, operations) -> copie.put(service, new LinkedHashMap<>(operations)));
        }
        return copie;
    }

    /** Les simulations du jeu d'essai ont-elles la forme attendue ? Le jeu d'essai est produit par l'outillage : une erreur est un défaut. */
    static void verifierLeJeu(Moteur moteur) {
        if (moteur.essai() == null) {
            return;
        }
        List<String> problemes = problemes(moteur.essai().services());
        if (!problemes.isEmpty()) {
            throw new IllegalStateException("jeu d'essai : " + String.join(" ; ", problemes));
        }
    }

    /**
     * Problèmes de simulations données par service puis par opération ({@code services} du corps de
     * {@code POST /api/essai/reinitialiser}, ou du jeu d'essai) ; vide si elles sont bien formées.
     */
    public static List<String> problemes(Object services) {
        List<String> problemes = new ArrayList<>();
        if (services == null) {
            return problemes;
        }
        if (!(services instanceof Map<?, ?> parService) || !parService.values().stream().allMatch(v -> v instanceof Map<?, ?>)) {
            problemes.add("services : simulations attendues par service puis par opération");
            return problemes;
        }
        parService.forEach((service, operations) -> ((Map<?, ?>) operations).forEach((operation, simulation) -> {
            String motif = probleme(simulation);
            if (motif != null) {
                problemes.add("services : simulation de " + service + " " + operation + " invalide : " + motif);
            }
        }));
        return problemes;
    }

    private static String probleme(Object simulation) {
        if (simulation instanceof List<?> liste) {
            if (liste.isEmpty()) {
                return "liste vide";
            }
            for (int i = 0; i < liste.size(); i++) {
                String motif = probleme(liste.get(i), "/" + i);
                if (motif != null) {
                    return motif;
                }
            }
            return null;
        }
        return probleme(simulation, "/");
    }

    private static String probleme(Object reponse, String lieu) {
        String attendu = lieu + " simulation attendue : { status, body? }, { timeout: true } ou une liste non vide de ces réponses";
        if (!(reponse instanceof Map<?, ?> r)) {
            return attendu;
        }
        if (r.containsKey("timeout")) {
            return r.size() == 1 && Boolean.TRUE.equals(r.get("timeout")) ? null : attendu;
        }
        BigDecimal statut = r.get("status") instanceof Boolean ? null : Nombres.decimal(r.get("status"));
        if (statut == null || !Nombres.estEntier(statut) || statut.compareTo(BigDecimal.valueOf(100)) < 0 || statut.compareTo(BigDecimal.valueOf(599)) > 0) {
            return attendu;
        }
        for (Object cle : r.keySet()) {
            if (!"status".equals(cle) && !"body".equals(cle)) {
                return attendu;
            }
        }
        return null;
    }
}
