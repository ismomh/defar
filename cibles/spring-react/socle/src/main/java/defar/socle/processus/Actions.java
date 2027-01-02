package defar.socle.processus;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;

import defar.socle.donnees.Magasin;
import defar.socle.expressions.Contexte;
import defar.socle.expressions.Expression;
import defar.socle.expressions.Operateurs;
import defar.socle.expressions.Valeurs;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Organisation;
import defar.socle.moteur.Journal;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Probleme;
import defar.socle.moteur.Session;
import defar.socle.processus.Workflows.Transition;

/**
 * Actions métier en phrases (portage de {@code src/execution/actions.js} ; docs/execution.md, « Actions ») : une action
 * part d'une fiche, en cherche d'autres, vérifie, crée, modifie, fait avancer ou supprime. Elle s'exécute dans la
 * transaction de ce qui la lance : en entier, ou pas du tout. Elle écrit au nom de l'application, sans regarder les
 * droits de la personne, mais par les mêmes chemins qu'elle : contrôles des objets, historique, journal.
 *
 * <p><b>Plusieurs personnes à la fois.</b> Une action juge une fiche d'après d'autres : elle attend donc son tour
 * ({@link Magasin#attendreSonTourDeControle}), une seule à la fois pour l'application jusqu'à la fin de sa transaction.
 * La fiche de départ et chaque fiche trouvée sont en plus verrouillées avant d'être lues, contre une saisie ordinaire
 * simultanée. Une écriture faite sur une fiche changée entre-temps échoue ({@link Magasin#remplacer}), et l'acte entier
 * est rejoué ({@link Moteur#transactionRejouee}).
 */
final class Actions {

    /** Fiches touchées au plus par une action, lignes et actions qu'elle entraîne comprises. */
    static final int FICHES_MAX = 1000;
    /** Actions qui en entraînent d'autres, au plus. */
    static final int ACTIONS_EN_CHAINE_MAX = 20;
    /** Recherches au plus d'une fiche qu'une autre transaction change pendant qu'on la cherche. */
    private static final int RECHERCHES_MAX = 5;

    private static final String CODE = "action-refused";
    private static final String DEPART = "self";

    private enum Sorte {
        CHECK, FIND, CREATE, UPDATE, ADVANCE, DELETE
    }

    private record Etape(Sorte sorte, Map<String, Object> corps, Expression si, Map<String, Expression> valeurs) {

        String texte(String cle) {
            return (String) corps.get(cle);
        }

        /** Objet visé, cherché ou créé. */
        String entite() {
            return texte("entity");
        }
    }

    private record Action(String ref, String libelle, String entite, List<Etape> etapes) {
    }

    private record Fiche(String entite, String id) {
    }

    /** Action en cours sur ce fil. {@code compte} est partagé avec les actions qu'elle entraîne. */
    private record EnCours(Action action, int rang, Session auteur, int[] compte, Fiche depart, Map<String, Fiche> trouvees) {
    }

    /** Fiche en train d'être enregistrée ; {@code ecrire} reçoit les changements qui font partie de la transition en cours, ou {@code null}. */
    private record Enregistrement(Consumer<Map<String, Object>> ecrire) {
    }

    private final Moteur moteur;
    private final Workflows workflows;
    private final Map<String, Action> actions = new LinkedHashMap<>();
    private final ThreadLocal<EnCours> enCours = new ThreadLocal<>();
    private final ThreadLocal<Map<String, Enregistrement>> enregistrements = ThreadLocal.withInitial(HashMap::new);
    private MoteurDeWorkflow workflow;

    Actions(Moteur moteur, Workflows workflows) {
        this.moteur = moteur;
        this.workflows = workflows;
        moteur.modele().actions().forEach((ref, a) -> actions.put(ref, lire(ref, a)));
    }

    void brancher(MoteurDeWorkflow workflow) {
        this.workflow = workflow;
    }

    private static Action lire(String ref, Map<String, Object> a) {
        List<Etape> etapes = new ArrayList<>();
        for (Object e : a.get("steps") instanceof List<?> liste ? liste : List.of()) {
            Map.Entry<String, Object> etape = Workflows.objet(e).entrySet().iterator().next();
            Map<String, Object> corps = Workflows.objet(etape.getValue());
            Map<String, Expression> valeurs = new LinkedHashMap<>();
            Workflows.objet(corps.get("set")).forEach((nom, expr) -> valeurs.put(nom, Expression.de(expr)));
            etapes.add(new Etape(Sorte.valueOf(etape.getKey().toUpperCase(Locale.ROOT)), corps, Workflows.expression(corps, "if"), valeurs));
        }
        return new Action(ref, (String) a.get("label"), (String) a.get("entity"), etapes);
    }

    private static Probleme refus(String message) {
        return new Probleme(409, CODE, message);
    }

    // ---------------------------------------------------------------- exécution

    /** Une fiche de plus touchée par l'action en cours ; au-delà de la borne, tout est refusé. Sans effet hors d'une action. */
    void compter() {
        EnCours cours = enCours.get();
        if (cours != null && ++cours.compte()[0] > FICHES_MAX) {
            throw refus("« " + cours.action().libelle() + " » toucherait plus de " + FICHES_MAX + " fiches : rien n'est enregistré");
        }
    }

    /**
     * Exécute {@code acte} en signalant que la fiche {@code id} est en train d'être enregistrée : une action ne peut ni la
     * faire avancer, ni la supprimer.
     */
    void pendant(String id, Consumer<Map<String, Object>> ecrire, Runnable acte) {
        Map<String, Enregistrement> courants = enregistrements.get();
        Enregistrement precedent = courants.put(id, new Enregistrement(ecrire));
        try {
            acte.run();
        } finally {
            if (precedent == null) {
                courants.remove(id);
            } else {
                courants.put(id, precedent);
            }
        }
    }

    /**
     * Lance une action sur une fiche, dans la transaction en cours.
     *
     * @param personne qui a fait le geste, ou {@code null} pour l'application
     */
    void lancer(String ref, String entite, String id, Session personne) {
        Action action = actions.get(ref);
        if (action == null) {
            throw new IllegalStateException("action inconnue : " + ref);
        }
        if (id == null || !action.entite().equals(entite)) {
            throw new IllegalStateException("l'action « " + ref + " » part d'une fiche « " + action.entite() + " »");
        }
        EnCours dessus = enCours.get();
        int rang = dessus == null ? 1 : dessus.rang() + 1;
        if (rang > ACTIONS_EN_CHAINE_MAX) {
            throw refus("« " + action.libelle() + " » : trop d'actions s'enchaînent");
        }
        Session auteur = dessus != null ? dessus.auteur() : personne != null && !personne.systeme() ? personne : null;
        Fiche depart = new Fiche(entite, id);
        if (dessus == null) {
            moteur.magasin().attendreSonTourDeControle();
        }
        moteur.magasin().verrouiller(moteur.modele().entite(entite), id);
        EnCours cours = new EnCours(action, rang, auteur, dessus != null ? dessus.compte() : new int[1], depart, new LinkedHashMap<>());
        enCours.set(cours);
        Etape[] etape = {null};
        try {
            moteur.journal().pendantLAction(new Journal.ActeDAction(ref, action.libelle(), auteur), () -> {
                for (Etape e : action.etapes()) {
                    etape[0] = e;
                    if (!faire(cours, e)) {
                        break;
                    }
                }
            });
        } catch (Probleme e) {
            if (e.code().equals(CODE)) {
                throw e;
            }
            Probleme refus = refus("« " + action.libelle() + " » n'a pas pu se faire : " + raisonLisible(e, etape[0]));
            refus.initCause(e);
            throw refus;
        } finally {
            if (dessus == null) {
                enCours.remove();
            } else {
                enCours.set(dessus);
            }
        }
    }

    /** Ce que la personne lit quand une écriture de l'action est refusée : jamais une donnée d'une fiche qu'elle ne verrait pas. */
    private String raisonLisible(Probleme e, Etape etape) {
        switch (e.code()) {
            case Probleme.VALIDATION:
                Set<String> messages = new LinkedHashSet<>();
                for (Map<String, Object> erreur : e.erreurs()) {
                    // Le message d'un contrôle est écrit par l'analyste ; ceux qui citent la valeur refusée se disent sans elle.
                    String sansValeur = "unique".equals(erreur.get("code")) ? "cette valeur est déjà utilisée"
                            : "format".equals(erreur.get("code")) ? "cette valeur n'est pas admise" : null;
                    messages.add(sansValeur == null ? String.valueOf(erreur.get("message"))
                            : nomDuChamp(etape.entite(), String.valueOf(erreur.get("path"))) + sansValeur);
                }
                return String.join(" ; ", messages);
            case "in-use":
                return "une fiche à supprimer est encore utilisée ailleurs";
            case "transition-not-available":
                Workflows.TransitionDe td = etape.corps().get("transition") == null ? null : workflows.transition(etape.entite(), etape.texte("transition"));
                Transition t = td == null ? null : td.transition();
                return t != null ? "« " + t.libelle() + " » n'est pas possible dans l'état actuel de la fiche visée" : "une fiche visée n'est pas dans l'état attendu";
            default:
                return "une fiche visée ne peut pas être changée";
        }
    }

    private String nomDuChamp(String entite, String chemin) {
        Entite e = entite == null ? null : moteur.modele().entites().get(entite);
        Membre m = e == null ? null : e.membre(chemin.split("\\.", -1)[0]);
        return m == null || m.libelle() == null ? "" : "« " + m.libelle() + " » : ";
    }

    // ---------------------------------------------------------------- lecture

    /**
     * Ce que lisent « self » et « found » : les fiches dans leur état du moment, {@code null} si l'une a disparu. La fiche
     * de départ se lit encore quand elle vient d'être supprimée en gardant sa trace : l'action part alors de sa suppression.
     */
    private Contexte.ActionEnCours contexte(EnCours cours) {
        Map<String, Object> trouvees = new LinkedHashMap<>();
        cours.trouvees().forEach((nom, fiche) -> trouvees.put(nom, vivante(fiche, false)));
        return new Contexte.ActionEnCours(vivante(cours.depart(), true), trouvees);
    }

    private Object vivante(Fiche fiche, boolean memeSupprimee) {
        Entite e = moteur.modele().entite(fiche.entite());
        Map<String, Object> enr = moteur.magasin().lire(e, fiche.id());
        return enr == null || !memeSupprimee && supprimee(enr) ? null : moteur.vue(e, enr, Session.SYSTEME);
    }

    private static boolean supprimee(Map<String, Object> enr) {
        return Boolean.TRUE.equals(enr.get(Magasin.SUPPRIME));
    }

    /** Fiches vivantes d'un objet qui remplissent la condition, dans l'ordre de leur création. */
    private List<Map<String, Object>> chercher(EnCours cours, String ref, Object condition) {
        Object liee = lier(condition, contexte(cours), false);
        List<Map<String, Object>> trouvees = new ArrayList<>(moteur.retenusParLaCondition(moteur.modele().entite(ref), liee));
        trouvees.sort(Comparator.comparing(Actions::creeeLe).thenComparing(enr -> (String) enr.get(Magasin.ID)));
        return trouvees;
    }

    private static String creeeLe(Map<String, Object> enr) {
        return enr.get(Magasin.AUDIT) instanceof Map<?, ?> audit && audit.get("createdAt") instanceof String instant ? instant : "";
    }

    /** Même recherche pour une structure, sinon pour celle du dessus, jusqu'à la racine ; une structure vide ne trouve rien. */
    private List<Map<String, Object>> chercherVersLeHaut(EnCours cours, String ref, Object condition, Map<String, Object> versLeHaut) {
        Organisation organisation = moteur.modele().organisation();
        Entite structures = moteur.modele().entite(organisation.entite());
        Set<Object> vues = new HashSet<>();
        Object structure = enValeur(auChemin(contexte(cours).depart(), (String) versLeHaut.get("from")));
        while (structure != null && vues.add(structure)) {
            Object ici = structure;
            List<Map<String, Object>> trouvees = chercher(cours, ref, Map.of("and", List.of(Map.of("==", List.of(Map.of("var", versLeHaut.get("field")), ici)), condition)));
            if (!trouvees.isEmpty()) {
                return trouvees;
            }
            Map<String, Object> enr = moteur.magasin().lire(structures, structure);
            structure = enr == null ? null : enr.get(organisation.parent());
        }
        return List.of();
    }

    /** Fiches visées par une étape, relevées avant d'écrire. */
    private List<Fiche> visees(EnCours cours, Etape etape) {
        if (etape.corps().get("on") == null) {
            return chercher(cours, etape.entite(), etape.corps().get("where")).stream().map(x -> new Fiche(etape.entite(), (String) x.get(Magasin.ID))).toList();
        }
        Fiche fiche = DEPART.equals(etape.corps().get("on")) ? cours.depart() : cours.trouvees().get(etape.texte("on"));
        return fiche == null ? List.of() : List.of(fiche);
    }

    /** Valeurs à écrire ; {@code donnees} : ce que lit « var », {@code null} pour la fiche de départ. */
    private Map<String, Object> valeurs(EnCours cours, Etape etape, Object donnees) {
        Contexte.ActionEnCours action = contexte(cours);
        Map<String, Object> valeurs = new LinkedHashMap<>();
        etape.valeurs().forEach((nom, expr) -> valeurs.put(nom, enValeur(moteur.evaluer(expr, donnees != null ? donnees : action.depart(), action))));
        return valeurs;
    }

    /** La fiche, relue ; {@code null} si une étape précédente l'a supprimée. */
    private Map<String, Object> relire(Fiche fiche) {
        Map<String, Object> enr = moteur.magasin().lire(moteur.modele().entite(fiche.entite()), fiche.id());
        return enr == null || supprimee(enr) ? null : enr;
    }

    private void exigerLibre(EnCours cours, String id) {
        if (enregistrements.get().containsKey(id)) {
            throw refus("« " + cours.action().libelle() + " » ne peut ni faire avancer ni supprimer la fiche qui est en train d'être enregistrée");
        }
    }

    // ---------------------------------------------------------------- étapes

    /** Joue une étape ; rend {@code false} si l'action s'arrête là. */
    private boolean faire(EnCours cours, Etape etape) {
        return switch (etape.sorte()) {
            case CHECK -> !verifiee(cours, etape) || suite(etape.corps().get("then"));
            case FIND -> trouver(cours, etape);
            case CREATE -> {
                moteur.ecriture().creerParLeSysteme(moteur.modele().entite(etape.entite()), valeurs(cours, etape, null));
                yield true;
            }
            case UPDATE -> {
                visees(cours, etape).forEach(fiche -> modifier(cours, etape, fiche));
                yield true;
            }
            case ADVANCE -> {
                visees(cours, etape).forEach(fiche -> avancer(cours, etape, fiche));
                yield true;
            }
            case DELETE -> {
                for (Fiche fiche : visees(cours, etape)) {
                    if (relire(fiche) != null) {
                        exigerLibre(cours, fiche.id());
                        moteur.ecriture().supprimerParLeSysteme(moteur.modele().entite(fiche.entite()), fiche.id());
                    }
                }
                yield true;
            }
        };
    }

    private static boolean suite(Object issue) {
        if (issue instanceof Map<?, ?> refuser) {
            throw refus((String) refuser.get("refuse"));
        }
        return false; // « stop »
    }

    private boolean verifiee(EnCours cours, Etape etape) {
        Contexte.ActionEnCours action = contexte(cours);
        if (etape.corps().get("exists") instanceof String ref) {
            return moteur.existeSelonLaCondition(moteur.modele().entite(ref), lier(etape.corps().get("where"), action, false));
        }
        return Valeurs.estVrai(moteur.evaluer(etape.si(), action.depart(), action));
    }

    private boolean trouver(EnCours cours, Etape etape) {
        Entite e = moteur.modele().entite(etape.entite());
        Object condition = etape.corps().get("where");
        for (int recherche = 1;; recherche++) {
            List<Map<String, Object>> trouvees = etape.corps().get("upward") instanceof Map<?, ?> versLeHaut
                    ? chercherVersLeHaut(cours, e.ref(), condition, Workflows.objet(versLeHaut)) : chercher(cours, e.ref(), condition);
            if (trouvees.isEmpty()) {
                return suite(etape.corps().get("orElse"));
            }
            if (trouvees.size() > 1) {
                throw refus("« " + cours.action().libelle() + " » cherche " + e.singulier().toLowerCase(Locale.ROOT) + " et en trouve " + trouvees.size()
                        + " : impossible de choisir parmi ces " + e.pluriel().toLowerCase(Locale.ROOT));
            }
            Map<String, Object> trouvee = trouvees.get(0);
            String id = (String) trouvee.get(Magasin.ID);
            // Verrouillée avant d'être jugée : si une saisie ordinaire l'a changée entre-temps, elle n'est peut-être plus celle qu'on cherche.
            if (((Number) trouvee.get(Magasin.VERSION)).intValue() == moteur.magasin().verrouiller(e, id)) {
                cours.trouvees().put(etape.texte("as"), new Fiche(e.ref(), id));
                return true;
            }
            if (recherche == RECHERCHES_MAX) {
                throw Magasin.conflit("« " + cours.action().libelle() + " » : la fiche cherchée change sans cesse");
            }
        }
    }

    private void modifier(EnCours cours, Etape etape, Fiche fiche) {
        Entite e = moteur.modele().entite(fiche.entite());
        Map<String, Object> enr = relire(fiche);
        if (enr == null) {
            return;
        }
        Map<String, Object> nouvelles = valeurs(cours, etape, moteur.vue(e, enr, Session.SYSTEME));
        Enregistrement enregistrement = enregistrements.get().get(fiche.id());
        if (enregistrement != null && enregistrement.ecrire() != null) {
            compter();
            enregistrement.ecrire().accept(moteur.ecriture().normaliserCalculee(e, nouvelles, Session.SYSTEME, fiche.id()));
        } else {
            moteur.ecriture().modifierParLeSysteme(e, fiche.id(), nouvelles);
        }
    }

    private void avancer(EnCours cours, Etape etape, Fiche fiche) {
        Map<String, Object> enr = relire(fiche);
        if (enr == null) {
            return;
        }
        exigerLibre(cours, fiche.id());
        compter();
        Map<String, Object> valeurs = valeurs(cours, etape, moteur.vue(moteur.modele().entite(fiche.entite()), enr, Session.SYSTEME));
        workflow.declencher(Session.SYSTEME, fiche.entite(), fiche.id(), etape.texte("transition"), Map.of("values", valeurs));
    }

    // ---------------------------------------------------------------- conditions

    /** Valeur écrite dans une requête ou dans une fiche : un enregistrement (ou un fichier) y est son identifiant. */
    private static Object enValeur(Object v) {
        if (v instanceof List<?> liste) {
            List<Object> valeurs = new ArrayList<>(liste.size());
            liste.forEach(x -> valeurs.add(enValeur(x)));
            return valeurs;
        }
        return v instanceof Map<?, ?> objet && objet.containsKey(Magasin.ID) ? objet.get(Magasin.ID) : v;
    }

    private static Object auChemin(Object depart, String chemin) {
        Object v = depart;
        for (String segment : chemin.split("\\.", -1)) {
            v = Valeurs.membre(v, segment);
            if (v == null) {
                break;
            }
        }
        return v;
    }

    /**
     * Condition d'une recherche, « self » et « found » remplacés par leur valeur : il n'y reste que « var », qui lit la
     * fiche cherchée. Une valeur vide ne correspond à rien : la comparaison, ou l'appel de règle, qui la cite ne retient
     * aucune fiche, même sous une négation. Il vaut donc faux, ou vrai sous un nombre impair de « ! » ({@code nie}).
     */
    private static Object lier(Object expr, Contexte.ActionEnCours action, boolean nie) {
        if (!Valeurs.estOperation(expr)) {
            return expr;
        }
        String op = Valeurs.operateur(expr);
        List<?> arguments = Operateurs.arguments(Valeurs.brut(expr));
        if (op.equals("and") || op.equals("or")) {
            return Map.of(op, arguments.stream().map(x -> lier(x, action, nie)).toList());
        }
        if (op.equals("!") || op.equals("!!")) {
            return Map.of(op, java.util.Collections.singletonList(lier(arguments.get(0), action, op.equals("!") != nie)));
        }
        boolean[] vide = {false};
        Object liee = remplacer(expr, action, vide);
        return vide[0] ? nie : liee;
    }

    private static Object remplacer(Object e, Contexte.ActionEnCours action, boolean[] vide) {
        if (e instanceof List<?> liste) {
            List<Object> sortie = new ArrayList<>(liste.size());
            liste.forEach(x -> sortie.add(remplacer(x, action, vide)));
            return sortie;
        }
        if (!(e instanceof Map<?, ?> objet)) {
            return e;
        }
        String op = Valeurs.estOperation(e) ? Valeurs.operateur(e) : null;
        if (Operateurs.SOI.equals(op) || Operateurs.TROUVEE.equals(op)) {
            String nom = (String) Operateurs.arguments(Valeurs.brut(e)).get(0);
            Object v = enValeur(auChemin(op.equals(Operateurs.SOI) ? action.depart() : action.trouvees(), nom));
            vide[0] |= v == null || "".equals(v);
            return v;
        }
        Map<String, Object> sortie = new LinkedHashMap<>();
        objet.forEach((cle, x) -> sortie.put((String) cle, remplacer(x, action, vide)));
        return sortie;
    }
}
