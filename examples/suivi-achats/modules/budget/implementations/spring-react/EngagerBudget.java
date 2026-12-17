package defar.ilots.budget;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import defar.socle.ilots.ContexteReaction;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotReaction;

/**
 * Réaction budget:engager-budget à l'événement achats:DemandeApprouvee — « Créer un engagement du montant
 * de la demande approuvée (même objet, lié à la demande quand l'événement la désigne) sur la ligne
 * budgétaire de l'exercice ouvert dont les dates contiennent aujourd'hui, pour la catégorie de la demande
 * et la structure du demandeur. Si cette structure n'a pas de ligne pour la catégorie, prendre la ligne de
 * la structure parente la plus proche qui en a une. Une demande qui a déjà un engagement n'est pas engagée
 * une seconde fois. Sans exercice ouvert ou sans ligne budgétaire, l'engagement est impossible : la
 * réaction échoue. »
 *
 * <p>charge : {@code objet}, {@code demandeur}, {@code structure}, {@code categorie}, {@code montant},
 * {@code urgence} ; l'enregistrement de l'événement est la demande.
 */
@Ilot("budget:subscriptions.engager-budget")
public class EngagerBudget implements IlotReaction {

    @Override
    public void reagir(ContexteReaction contexte) {
        Map<String, Object> charge = contexte.charge();
        Object demande = contexte.evenement().get("record");
        if (demande != null && contexte.donnees().compter("Engagement", egal("demande", demande)) > 0) {
            return;
        }
        String aujourdhui = contexte.aujourdhui();
        Map<String, Object> exercice = premier(contexte.donnees().chercher("Exercice", Map.of("and", List.of(
                egal("ouvert", true),
                Map.of("<=", List.of(Map.of("var", "debut"), aujourdhui)),
                Map.of(">=", List.of(Map.of("var", "fin"), aujourdhui))))));
        if (exercice == null) {
            throw new IllegalStateException("aucun exercice ouvert au " + aujourdhui + " : la demande « " + charge.get("objet")
                    + " » ne peut pas être engagée");
        }
        Set<Object> vues = new HashSet<>();
        Object structure = premier(contexte.donnees().chercher("rh-socle:Structure", egal("code", charge.get("structure"))));
        Map<String, Object> ligne = null;
        // Remonte les structures parentes ; une boucle dans l'organigramme s'arrête à la structure déjà vue.
        while (structure instanceof Map<?, ?> s && vues.add(s.get("id")) && ligne == null) {
            ligne = premier(contexte.donnees().chercher("LigneBudgetaire", Map.of("and", List.of(
                    egal("exercice", exercice.get("id")),
                    egal("structure", s.get("id")),
                    egal("categorie.code", charge.get("categorie"))))));
            structure = s.get("parent");
        }
        if (ligne == null) {
            throw new IllegalStateException("aucune ligne budgétaire " + exercice.get("annee") + " pour la catégorie " + charge.get("categorie")
                    + " et la structure " + charge.get("structure"));
        }
        Map<String, Object> engagement = new LinkedHashMap<>();
        engagement.put("objet", charge.get("objet"));
        engagement.put("montant", charge.get("montant"));
        engagement.put("ligne", ligne.get("id"));
        engagement.put("demande", demande);
        contexte.donnees().creer("Engagement", engagement);
    }

    private static Map<String, Object> egal(String chemin, Object valeur) {
        return Map.of("==", List.of(Map.of("var", chemin), valeur));
    }

    private static Map<String, Object> premier(List<Map<String, Object>> enregistrements) {
        return enregistrements.isEmpty() ? null : enregistrements.get(0);
    }
}
