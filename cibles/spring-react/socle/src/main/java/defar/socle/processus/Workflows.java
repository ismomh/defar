package defar.socle.processus;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import defar.socle.expressions.Expression;
import defar.socle.modele.Modele;

/**
 * Workflows du modèle résolu, typés une fois pour toutes, et leurs index (entité → workflows,
 * entité et identifiant → transition), comme {@code transitions} et {@code workflowsDe} du moteur de
 * référence. Les conditions ({@code when}) sont gardées en {@link Expression}.
 */
final class Workflows {

    /** Workflow d'une entité. */
    record Workflow(String id, String module, String entite, String champEtat, String initial, List<Transition> transitions, Map<String, Circuit> circuits) {
    }

    /**
     * Transition.
     *
     * @param quand     garde, ou {@code null}
     * @param circuit   circuit d'approbation qui la soumet à des accords, ou {@code null}
     * @param aLaFin    actions {@code onComplete} ({@code set}, {@code notify}, {@code emit}), telles que le modèle les écrit
     * @param systeme   transition réservée au système ({@code system: true}) : refusée à tout utilisateur, absente de
     *                  {@code _allowed} et de l'OpenAPI, franchie par une réaction {@code transition}
     */
    record Transition(String id, String libelle, List<String> depuis, String vers, List<String> roles, Expression quand,
            List<String> exige, String circuit, List<Map<String, Object>> aLaFin, boolean systeme) {
    }

    /**
     * Circuit d'approbation.
     *
     * @param parallele   étapes ouvertes ensemble ({@code mode: parallel}) plutôt qu'à la suite
     * @param unSuffit    en parallèle, un accord suffit ({@code quorum: any})
     * @param refus       transition de refus ({@code onReject}), ou {@code null}
     * @param passerSansApprobateur une étape sans approbateur est passée ({@code onNoApprover: skip}) plutôt que bloquée
     * @param autoApprobation l'auteur de la demande peut l'approuver ({@code allowSelfApproval})
     * @param ecartees    relations vers les personnes écartées des approbateurs ({@code excludeApprovers},
     *                    docs/conception-exclusion-approbateurs.md)
     * @param remplacants qui peut décider à la place d'un approbateur absent ({@code delegation},
     *                    docs/conception-remplacements.md), ou {@code null} : personne
     */
    record Circuit(String id, String libelle, boolean parallele, boolean unSuffit, String refus, boolean passerSansApprobateur,
            boolean autoApprobation, List<String> ecartees, Remplacants remplacants, List<Etape> etapes) {
    }

    /** Remplaçants admis par un circuit : {@code role}, rôle de module exigé, ou {@code null} pour tout utilisateur. */
    record Remplacants(String role) {
    }

    /**
     * Étape d'un circuit.
     *
     * @param nom          nom de l'étape ({@code name}, business-lifecycle 2.3.0), ou {@code null}
     * @param approbateur  {@code role}, {@code user} ou {@code rule} (avec {@code with}), tel que le modèle l'écrit
     * @param quand        condition d'application, ou {@code null}
     * @param delai        délai ISO 8601 ({@code timeout}), ou {@code null}
     * @param aEcheance    {@code remind} ou {@code escalate}, ou {@code null}
     * @param escaladeVers approbateurs ajoutés à l'escalade, ou {@code null}
     */
    record Etape(String nom, String libelle, Map<String, Object> approbateur, Expression quand, String delai, String aEcheance,
            Map<String, Object> escaladeVers) {
    }

    /** Transition d'un workflow. */
    record TransitionDe(Workflow workflow, Transition transition) {
    }

    private final Map<String, List<Workflow>> parEntite = new LinkedHashMap<>();
    private final Map<String, Map<String, TransitionDe>> transitions = new LinkedHashMap<>();

    /** Circuit gardé d'une version précédente : le circuit, l'action qu'il franchit et son action de refus (ou {@code null}). */
    private record Garde(Circuit circuit, Transition transition, Transition refus) {
    }

    /** Circuits gardés (docs/conception-mise-a-jour.md, M7), par version, workflow et transition. */
    private final Map<List<String>, Garde> gardes = new LinkedHashMap<>();

    Workflows(Modele modele) {
        for (Map<String, Object> g : modele.circuitsGardes()) {
            Transition t = transition(objet(g.get("transition")));
            gardes.put(List.of(texte(g.get("version")), texte(g.get("workflow")), t.id()),
                    new Garde(circuit(objet(g.get("approval"))), t, g.get("reject") instanceof Map<?, ?> r ? transition(objet(r)) : null));
        }
        for (Map<String, Object> w : modele.workflows()) {
            Map<String, Circuit> circuits = new LinkedHashMap<>();
            objet(w.get("approvals")).forEach((id, c) -> circuits.put(id, circuit(objet(c))));
            List<Transition> liste = liste(w.get("transitions")).stream().map(t -> transition(objet(t))).toList();
            Workflow workflow = new Workflow(texte(w.get("id")), texte(w.get("module")), texte(w.get("entity")), texte(w.get("stateField")), texte(w.get("initial")), liste, circuits);
            parEntite.computeIfAbsent(workflow.entite(), ref -> new ArrayList<>()).add(workflow);
            Map<String, TransitionDe> deLEntite = transitions.computeIfAbsent(workflow.entite(), ref -> new LinkedHashMap<>());
            liste.forEach(t -> deLEntite.put(t.id(), new TransitionDe(workflow, t)));
        }
    }

    /**
     * Circuits qui admettent un remplaçant, gardés d'une version précédente compris : module → rôle exigé par chacun
     * ({@code null} : tout utilisateur), dans l'ordre du modèle.
     */
    Map<String, List<String>> remplacantsAdmis() {
        Map<String, List<String>> admis = new LinkedHashMap<>();
        for (Workflow w : parEntite.values().stream().flatMap(List::stream).toList()) {
            List<Circuit> circuits = new ArrayList<>(w.circuits().values());
            gardes.forEach((cle, g) -> {
                if (cle.get(1).equals(w.id())) {
                    circuits.add(g.circuit());
                }
            });
            circuits.stream().filter(c -> c.remplacants() != null)
                    .forEach(c -> admis.computeIfAbsent(w.module(), m -> new ArrayList<>()).add(c.remplacants().role()));
        }
        return admis;
    }

    List<Workflow> de(String entite) {
        return parEntite.getOrDefault(entite, List.of());
    }

    /** Transition d'une entité, ou {@code null}. */
    TransitionDe transition(String entite, String id) {
        return transitions.getOrDefault(entite, Map.of()).get(id);
    }

    /**
     * Workflows de l'entité pour un enregistrement : un circuit ouvert sous une version précédente et gardé par la mise à
     * jour y remplace celui d'aujourd'hui, avec l'action qu'il franchit et son action de refus.
     */
    List<Workflow> de(String entite, List<Approbation> ouverts) {
        List<Workflow> courants = de(entite);
        return ouverts.stream().allMatch(a -> a.definition == null) ? courants : courants.stream().map(w -> pour(w, ouverts)).toList();
    }

    /** Transition d'un enregistrement, selon ses circuits ouverts ; {@code null} si elle n'existe pas. */
    TransitionDe transition(String entite, String id, List<Approbation> ouverts) {
        TransitionDe courante = transition(entite, id);
        if (courante == null) {
            return null;
        }
        Workflow w = pour(courante.workflow(), ouverts);
        return w == courante.workflow() ? courante
                : new TransitionDe(w, w.transitions().stream().filter(t -> t.id().equals(id)).findFirst().orElseThrow());
    }

    /** Définition que suit un circuit enregistré ; {@code null} si le modèle ne la porte plus. */
    TransitionDe transitionDe(Approbation a) {
        return a.definition != null && !gardes.containsKey(cle(a)) ? null : transition(a.entite, a.transition, List.of(a));
    }

    private static List<String> cle(Approbation a) {
        return List.of(a.definition, a.workflow, a.transition);
    }

    private Workflow pour(Workflow w, List<Approbation> ouverts) {
        Workflow vu = w;
        for (Approbation a : ouverts) {
            Garde g = a.definition == null || !a.workflow.equals(w.id()) ? null : gardes.get(cle(a));
            if (g == null) {
                continue;
            }
            Map<String, Circuit> circuits = new LinkedHashMap<>(vu.circuits());
            circuits.put(g.circuit().id(), g.circuit());
            List<Transition> transitions = vu.transitions().stream()
                    .map(t -> t.id().equals(g.transition().id()) ? g.transition() : g.refus() != null && t.id().equals(g.refus().id()) ? g.refus() : t).toList();
            vu = new Workflow(w.id(), w.module(), w.entite(), w.champEtat(), w.initial(), transitions, circuits);
        }
        return vu;
    }

    private static Transition transition(Map<String, Object> t) {
        return new Transition(texte(t.get("id")), texte(t.get("label")), textes(t.get("from")), texte(t.get("to")), textes(t.get("roles")),
                expression(t, "when"), textes(t.get("requires")), texte(t.get("approval")),
                liste(t.get("onComplete")).stream().map(Workflows::objet).toList(), Boolean.TRUE.equals(t.get("system")));
    }

    private static Circuit circuit(Map<String, Object> c) {
        List<Etape> etapes = liste(c.get("steps")).stream().map(Workflows::objet)
                .map(e -> new Etape(texte(e.get("name")), texte(e.get("label")), objetOuNul(e.get("approver")), expression(e, "when"), texte(e.get("timeout")),
                        texte(e.get("onTimeout")), objetOuNul(e.get("escalateTo"))))
                .toList();
        return new Circuit(texte(c.get("id")), texte(c.get("label")), "parallel".equals(c.get("mode")), "any".equals(c.get("quorum")),
                texte(c.get("onReject")), "skip".equals(c.get("onNoApprover")), Boolean.TRUE.equals(c.get("allowSelfApproval")),
                textes(c.get("excludeApprovers")), c.get("delegation") instanceof Map<?, ?> d ? new Remplacants(texte(d.get("role"))) : null, etapes);
    }

    /** Expression d'une propriété ; {@code null} si la propriété est absente (l'expression {@code null} reste une expression). */
    static Expression expression(Map<String, Object> objet, String nom) {
        return objet.containsKey(nom) ? Expression.de(objet.get(nom)) : null;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> objet(Object valeur) {
        return valeur instanceof Map<?, ?> objet ? (Map<String, Object>) objet : Map.of();
    }

    static Map<String, Object> objetOuNul(Object valeur) {
        return valeur instanceof Map<?, ?> ? objet(valeur) : null;
    }

    static List<?> liste(Object valeur) {
        return valeur instanceof List<?> liste ? liste : List.of();
    }

    static List<String> textes(Object valeur) {
        return liste(valeur).stream().map(String::valueOf).toList();
    }

    static String texte(Object valeur) {
        return valeur instanceof String texte ? texte : null;
    }
}
