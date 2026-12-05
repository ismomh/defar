package defar.socle.donnees;

import java.util.Map;

import defar.socle.expressions.Contexte;

/**
 * Accès aux parties à implémenter d'usage {@code filter} : une règle nommée ou le filtre d'un rôle dont
 * l'implémentation, écrite pour l'application, fournit le filtre. Le moteur branche ici ses îlots.
 */
@FunctionalInterface
public interface FiltresAImplementer {

    /**
     * Demande son filtre à une partie à implémenter.
     *
     * @param element  référence de la partie (« rh-socle:rules.sameStructureAs »)
     * @param params   paramètres de l'appel, déjà évalués
     * @param contexte contexte de l'appel : horloge, utilisateur
     * @return le filtre ; {@link Filtre#RIEN} si l'implémentation ne montre rien
     */
    Filtre filtre(String element, Map<String, Object> params, Contexte contexte);
}
