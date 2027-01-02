package defar.socle.modele;

import java.util.List;
import java.util.Map;

/**
 * Modèle résolu d'une application (format « defar-modele/1 », produit par {@code bin/resoudre.js}) :
 * tout y est explicite — références qualifiées, valeurs par défaut posées, formes courtes développées.
 * C'est la seule description de l'application que lit le socle. Immuable.
 *
 * <p>Les rubriques qu'exécutent les données et les expressions sont typées. Les autres (fonctionnalités,
 * écrans, workflows, événements, abonnements, notifications, menu) sont gardées telles qu'elles sont
 * écrites dans le modèle résolu, en valeurs JSON immuables : elles sont à typer par l'étape du chantier
 * qui les exécute.
 *
 * @param app             identité et réglages de l'application
 * @param modules         modules (nom → définition)
 * @param roles           rôles applicatifs (nom → définition, dont {@code includes} : rôles de module)
 * @param menu            menu de l'application
 * @param enumerations    énumérations (référence qualifiée → énumération)
 * @param entites         entités (référence qualifiée → entité)
 * @param regles          règles nommées (référence → règle), celles de la plateforme comprises
 * @param rolesDeModule   rôles de module (référence qualifiée → rôle)
 * @param fonctionnalites fonctionnalités (référence qualifiée → définition)
 * @param ecrans          écrans (référence qualifiée → définition)
 * @param workflows       workflows
 * @param evenements      événements (référence qualifiée → définition)
 * @param abonnements     abonnements aux événements
 * @param notifications   modèles de notification (référence → définition)
 * @param elements        éléments typés que le socle ne connaît pas
 * @param donneesDeReference données de référence, chargées avec l'application
 * @param aImplementer    parties à implémenter
 * @param format          format du modèle résolu lu ({@link #FORMAT} ou {@link #FORMAT_2})
 * @param capacites       capacités requises par un modèle {@code defar-modele/2} (vide pour /1)
 * @param minuteurs       minuteurs ({@code timers}, /2), dans l'ordre du modèle
 * @param services        services sortants ({@code services}, /2 : référence qualifiée → définition)
 * @param parametres      paramètres applicatifs ({@code settings}, /2 : référence qualifiée → définition, dans
 *                        l'ordre du modèle ; vide si le modèle n'en déclare pas)
 * @param organisation    organisation ({@code organization}, /2, capacité {@code organization/1}), ou {@code null}
 * @param documents       documents d'un enregistrement ({@code documents}, /2, capacité {@code documents/1} : référence
 *                        qualifiée → définition telle que l'écrit le modèle résolu, dans l'ordre du modèle ; vide sinon)
 * @param imports         reprises de données ({@code imports}, /2, capacité {@code import/1} : référence qualifiée →
 *                        définition telle que l'écrit le modèle résolu, dans l'ordre du modèle ; vide sinon)
 * @param actions         actions métier en phrases ({@code actions}, /2, capacité {@code actions/1} : référence qualifiée →
 *                        définition telle que l'écrit le modèle résolu ; vide sinon)
 * @param circuitsGardes  circuits d'une version précédente que des demandes en cours suivent encore ({@code formerCircuits}, /2,
 *                        capacité {@code formerCircuits/1} : docs/conception-mise-a-jour.md, M7 ; vide sinon)
 * @param icones          dessins des icônes de l'application ({@code icons} : nom → dessin, servis tels quels au client ;
 *                        vide si elle n'en emploie pas)
 * @param empreinte       empreinte SHA-256 (hexadécimal) du modèle résolu tel que lu : un lot de reprise contrôlé sur un
 *                        autre modèle ne s'applique pas ({@code import-stale})
 */
public record Modele(Application app, Map<String, Map<String, Object>> modules, Map<String, Map<String, Object>> roles,
        List<Map<String, Object>> menu, Map<String, Enumeration> enumerations, Map<String, Entite> entites,
        Map<String, Regle> regles, Map<String, RoleModule> rolesDeModule, Map<String, Map<String, Object>> fonctionnalites,
        Map<String, Map<String, Object>> ecrans, List<Map<String, Object>> workflows,
        Map<String, Map<String, Object>> evenements, List<Map<String, Object>> abonnements,
        Map<String, Map<String, Object>> notifications, List<Map<String, Object>> elements,
        List<JeuDeDonnees> donneesDeReference, List<PartieAImplementer> aImplementer,
        String format, List<String> capacites, List<Map<String, Object>> minuteurs, Map<String, Map<String, Object>> services,
        Map<String, Map<String, Object>> parametres, Organisation organisation, Map<String, Map<String, Object>> documents,
        Map<String, Map<String, Object>> imports, Map<String, Map<String, Object>> actions, List<Map<String, Object>> circuitsGardes,
        Map<String, Map<String, Object>> icones, String empreinte) {

    /** Format du modèle résolu sans capacité requise. */
    public static final String FORMAT = "defar-modele/1";
    /** Format du modèle résolu qui requiert des capacités (docs/conception-primitives.md, section 5.2). */
    public static final String FORMAT_2 = "defar-modele/2";
    /** Capacités que sait exécuter ce socle. */
    public static final List<String> CAPACITES = List.of("actions/1", "changes/1", "dataScope/1", "delegation/1", "documentRows/1", "documents/1", "excludedApprovers/1", "exports/1", "expressions/2", "formerCircuits/1", "import/1", "maxItems/1", "organization/1", "sequences/1", "services/1", "settings/1", SourceDesEtapes.CAPACITE,
            "systemTransitions/1", "timers/1");

    /** Documents d'une entité (référence qualifiée du document → définition), dans l'ordre du modèle. */
    public Map<String, Map<String, Object>> documentsDe(String entite) {
        Map<String, Map<String, Object>> trouves = new java.util.LinkedHashMap<>();
        documents.forEach((ref, d) -> {
            if (entite.equals(d.get("entity"))) {
                trouves.put(ref, d);
            }
        });
        return trouves;
    }

    /** Entité d'une référence qualifiée ; erreur si elle n'existe pas. */
    public Entite entite(String ref) {
        Entite entite = entites.get(ref);
        if (entite == null) {
            throw new ErreurModele("entité inconnue : " + ref);
        }
        return entite;
    }

    /**
     * Ce côté porte-t-il les identifiants de la relation ? Toujours pour une relation vers un parent
     * ({@code manyToOne}), jamais pour {@code oneToMany} ; pour les relations à plusieurs-plusieurs et
     * un-à-un déclarées des deux côtés, le côté dont « entité.membre » vient en premier.
     */
    public boolean porteLaRelation(Entite entite, Membre membre) {
        return switch (membre.relation()) {
            case MANY_TO_ONE -> true;
            case ONE_TO_MANY -> false;
            case ONE_TO_ONE, MANY_TO_MANY -> membre.inverse() == null
                    || (entite.ref() + "." + membre.nom()).compareTo(membre.cible() + "." + membre.inverse()) < 0;
        };
    }
}
