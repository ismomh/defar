package defar.socle.donnees;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import defar.socle.expressions.Contexte;
import defar.socle.expressions.Evaluateur;
import defar.socle.expressions.Expression;
import defar.socle.modele.ErreurModele;
import defar.socle.modele.Modele;
import defar.socle.modele.Regle;
import defar.socle.modele.RoleModule.FiltreDeRole;

/**
 * Résout le filtre que désigne une règle d'usage {@code filter} ou le filtre d'un rôle, pour
 * l'utilisateur du contexte (portage de {@code filtreDeRegle} et {@code filtreDuRole} du moteur de
 * référence).
 */
public final class FiltresDeRegle {

    /** Règle de la plateforme : « le champ désigne l'utilisateur connecté ». */
    public static final String UTILISATEUR_COURANT = "currentUser";

    private final Modele modele;
    private final FiltresAImplementer aImplementer;

    public FiltresDeRegle(Modele modele, FiltresAImplementer aImplementer) {
        this.modele = modele;
        this.aImplementer = aImplementer;
    }

    Modele modele() {
        return modele;
    }

    /** Règle d'une référence ; erreur si elle n'existe pas. */
    Regle regle(String ref) {
        Regle regle = modele.regles().get(ref);
        if (regle == null) {
            throw new ErreurModele("règle inconnue : " + ref);
        }
        return regle;
    }

    /** Filtre désigné par une règle d'usage {@code filter}, appelée avec des paramètres déjà évalués. */
    public Filtre deRegle(String ref, Map<String, Object> params, Contexte contexte) {
        Regle regle = regle(ref);
        if (ref.equals(UTILISATEUR_COURANT)) {
            // Sans enregistrement lié à l'utilisateur, le filtre ne retient rien (et non les enregistrements sans valeur).
            if (contexte.utilisateur() == null || contexte.utilisateur().enregistrement() == null) {
                return Filtre.RIEN;
            }
            if (!(params.get("field") instanceof String champ)) {
                throw new ErreurFiltre("la règle « " + ref + " » attend le nom d'un attribut dans son paramètre « field »");
            }
            return Filtre.de(Expression.de(Map.of("==", List.of(Map.of("var", champ), Map.of(UTILISATEUR_COURANT, List.of())))), Map.of());
        }
        return switch (regle.sorte()) {
            case EXPRESSION -> Filtre.de(regle.expr(), params);
            case APPEL -> deRegle(regle.regleAppelee(), transmis(regle, contexte.avecDonnees(Map.of()).avecParams(params)), contexte);
            case A_IMPLEMENTER -> aImplementer.filtre(regle.element(), params, contexte);
            case PLATEFORME -> throw new ErreurFiltre("la règle « " + ref + " » de la plateforme ne désigne pas un filtre");
        };
    }

    /** Filtre d'un rôle sur une entité ; {@link Filtre#TOUT} si le rôle n'en déclare pas. */
    public Filtre duRole(FiltreDeRole spec, Contexte contexte) {
        if (spec == null) {
            return Filtre.TOUT;
        }
        if (spec.expr() != null) {
            return Filtre.de(spec.expr(), Map.of());
        }
        if (spec.aImplementer()) {
            return aImplementer.filtre(spec.element(), Map.of(), contexte);
        }
        return deRegle(spec.regle(), spec.avec(), contexte);
    }

    /**
     * Paramètres qu'une règle {@code call} transmet à la règle qu'elle appelle : un texte est un nom
     * (d'attribut, de rôle) transmis tel quel, toute autre valeur une expression évaluée dans le contexte.
     */
    public static Map<String, Object> transmis(Regle regle, Contexte contexte) {
        Map<String, Object> transmis = new LinkedHashMap<>();
        regle.avec().forEach((nom, valeur) -> transmis.put(nom, valeur instanceof String ? valeur : Evaluateur.evaluer(valeur, contexte)));
        return transmis;
    }
}
