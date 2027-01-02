package defar.socle.processus;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

import defar.socle.donnees.Fragment;
import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Requete;
import defar.socle.expressions.Expression;
import defar.socle.expressions.Temps;
import defar.socle.expressions.Valeurs;
import defar.socle.json.Json;
import defar.socle.modele.Entite;
import defar.socle.modele.Enumeration;
import defar.socle.modele.Membre;
import defar.socle.modele.NiveauAcces;
import defar.socle.modele.Regle;
import defar.socle.moteur.Acces;
import defar.socle.moteur.Lecture;
import defar.socle.moteur.Journal;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Probleme;
import defar.socle.moteur.Session;
import defar.socle.moteur.Vue;
import defar.socle.processus.Workflows.Circuit;
import defar.socle.processus.Workflows.Transition;
import defar.socle.processus.Workflows.TransitionDe;
import defar.socle.processus.Workflows.Workflow;

/**
 * Workflow : transitions, circuits d'approbation et échéances (portage de
 * {@code src/execution/workflow.js}, mêmes contrôles dans le même ordre, mêmes messages). Un circuit
 * s'ouvre quand un enregistrement entre dans l'état de départ d'une transition soumise à approbation ;
 * il vit dans {@code defar_approbation}.
 */
final class MoteurDeWorkflow {

    /** Au-delà, des transitions franchies par approbation s'enchaînent sans fin. */
    private static final int MAX_TRANSITIONS_AUTOMATIQUES = 20;
    private static final String DEMANDE = "approval-requested";
    private static final String RELANCE = "approval-reminder";
    private static final Notifications.Complement EN_REMPLACEMENT = new Notifications.Complement("_onBehalfOf", "En remplacement de {{_onBehalfOf}}.");

    private final Moteur moteur;
    private final Workflows workflows;
    private final Approbations approbations;
    private final Evenements evenements;
    private final Notifications notifications;
    private final Documents documents;
    private final Historique historique;
    private final Remplacements remplacements;
    private final Actions actions;

    MoteurDeWorkflow(Moteur moteur, Workflows workflows, Approbations approbations, Evenements evenements, Notifications notifications,
            Historique historique, Documents documents, Remplacements remplacements, Actions actions) {
        this.moteur = moteur;
        this.actions = actions;
        this.documents = documents;
        this.workflows = workflows;
        this.approbations = approbations;
        this.evenements = evenements;
        this.notifications = notifications;
        this.historique = historique;
        this.remplacements = remplacements;
    }

    /** Définitions d'un circuit enregistré : son workflow, sa transition, son circuit. */
    private record Definition(Workflow w, Transition t, Circuit circuit) {
    }

    private Definition definition(Approbation a) {
        TransitionDe td = workflows.transitionDe(a);
        return new Definition(td.workflow(), td.transition(), td.workflow().circuits().get(a.circuit));
    }

    private static String login(Session session) {
        return session.systeme() ? null : session.login();
    }

    // ---------------------------------------------------------------- lecture

    /**
     * Identifiants des enregistrements qui attendent une décision de l'utilisateur : ceux dont il est approbateur désigné, et
     * ceux qu'il peut décider en remplacement ; moins ceux où il ne peut plus décider dans ce tour (D9).
     */
    List<String> enAttenteDe(Session session) {
        String login = login(session);
        if (login == null) {
            return List.of();
        }
        if (!remplacements.aEteNomme(login)) {
            return approbations.enAttenteDe(login);
        }
        return circuitsADecider(login).stream().filter(a -> java.util.stream.IntStream.range(0, a.etapes.size()).anyMatch(i -> a.etapes.get(i).attend(login)
                ? a.etapes.stream().noneMatch(s -> login.equals(s.par) && s.pour != null) : attend(session, a, i)))
                .map(a -> a.enregistrement).distinct().toList();
    }

    /**
     * Circuits ouverts dont une étape ouverte désigne l'utilisateur, ou une personne qu'il remplace aujourd'hui ; leurs
     * enregistrements sont lus ensemble.
     */
    private List<Approbation> circuitsADecider(String login) {
        List<String> logins = new ArrayList<>(List.of(login));
        logins.addAll(remplacements.absentsDe(login));
        return precharges(approbations.ouvertesPour(logins));
    }

    private List<Approbation> precharges(List<Approbation> circuits) {
        circuits.stream().collect(Collectors.groupingBy(a -> a.entite))
                .forEach((ref, liste) -> prechargerAvecStructures(moteur.modele().entite(ref), liste.stream().map(a -> a.enregistrement).toList()));
        return circuits;
    }

    /** Enregistrements d'une entité que l'utilisateur ne lit que parce qu'il en remplace aujourd'hui un approbateur (D10). */
    private List<String> attendusEnRemplacement(Session session, String login, String entite) {
        List<String> absents = remplacements.absentsDe(login);
        return absents.isEmpty() ? List.of() : precharges(approbations.ouvertesPour(absents).stream().filter(a -> a.entite.equals(entite)).toList())
                .stream().filter(a -> attend(session, a)).map(a -> a.enregistrement).distinct().toList();
    }

    /**
     * L'utilisateur est-il, ou a-t-il été, approbateur désigné d'un circuit de cet enregistrement (de cette entité) ? Un
     * remplaçant lit la demande tant qu'une étape l'attend, puis celles qu'il a décidées (D10).
     */
    boolean estApprobateur(Session session, String entite, String id) {
        String login = login(session);
        if (login == null) {
            return false;
        }
        boolean aRemplace = remplacements.aEteNomme(login);
        return approbations.estApprobateur(login, entite, id, aRemplace)
                || aRemplace && approbations.ouvertes(id, false).stream().anyMatch(a -> a.entite.equals(entite) && attend(session, a));
    }

    /** Condition SQL « l'utilisateur est approbateur d'un circuit de cette ligne », ou {@code null} s'il ne l'est d'aucune. */
    Fragment conditionApprobateur(Session session, Requete requete) {
        String login = login(session);
        if (login == null) {
            return null;
        }
        boolean aRemplace = remplacements.aEteNomme(login);
        List<Fragment> conditions = new ArrayList<>();
        if (approbations.estApprobateurSur(login, requete.entite().ref(), aRemplace)) {
            conditions.add(approbations.conditionApprobateur(login, requete, false, aRemplace));
        }
        ajouterLesRemplacements(session, requete, aRemplace, conditions);
        return conditions.isEmpty() ? null : conditions.size() == 1 ? conditions.get(0) : Fragment.ou(conditions);
    }

    private void ajouterLesRemplacements(Session session, Requete requete, boolean aRemplace, List<Fragment> conditions) {
        List<String> attendus = aRemplace ? attendusEnRemplacement(session, login(session), requete.entite().ref()) : List.of();
        if (!attendus.isEmpty()) {
            conditions.add(Approbations.parmi(attendus, requete));
        }
    }

    /** Voir {@link defar.socle.moteur.Processus#conditionApprobateurLigneALigne}. */
    Fragment conditionApprobateurLigneALigne(Session session, Requete requete) {
        boolean aRemplace = remplacements.aEteNomme(login(session));
        List<Fragment> conditions = new ArrayList<>(List.of(approbations.conditionApprobateur(login(session), requete, true, aRemplace)));
        ajouterLesRemplacements(session, requete, aRemplace, conditions);
        return conditions.size() == 1 ? conditions.get(0) : Fragment.ou(conditions);
    }

    /** Identifiants de connexion dont une décision est attendue sur l'enregistrement, dans l'ordre alphabétique. */
    List<String> attendus(String id) {
        Set<String> logins = new TreeSet<>();
        for (Approbation a : approbations.ouvertes(id, false)) {
            a.etapes.stream().filter(e -> Approbation.Etape.OUVERTE.equals(e.statut)).forEach(e -> logins.addAll(e.approbateurs));
        }
        return List.copyOf(logins);
    }

    /** Refus de la garde d'une transition, ou {@code null} si elle est satisfaite. */
    private Probleme garde(Session session, Entite e, Map<String, Object> enr, Transition t) {
        if (t.quand() == null || Valeurs.estVrai(moteur.evaluer(t.quand(), moteur.vue(e, enr, session), session, null))) {
            return null;
        }
        Regle regle = regleNommee(t.quand().arbre());
        String message = regle != null && regle.message() != null ? regle.message()
                : regle != null && regle.libelle() != null ? "« " + t.libelle() + " » n'est pas possible. Condition à remplir : " + regle.libelle()
                : "les conditions de « " + t.libelle() + " » ne sont pas réunies";
        List<Map<String, Object>> erreurs = new ArrayList<>();
        if (regle != null) {
            Map<String, Object> erreur = new LinkedHashMap<>();
            erreur.put("path", "");
            erreur.put("code", "rule");
            erreur.put("rule", regle.ref());
            erreur.put("message", message);
            erreurs.add(erreur);
        }
        return new Probleme(409, "transition-not-available", message, erreurs);
    }

    /** Règle nommée qui sert de garde ({@code { "rule": "nom" }}), ou {@code null}. */
    private Regle regleNommee(Object expr) {
        if (!(expr instanceof Map<?, ?> objet) || objet.size() != 1 || !objet.containsKey("rule")) {
            return null;
        }
        Object ref = objet.get("rule") instanceof List<?> appel && !appel.isEmpty() ? appel.get(0) : objet.get("rule");
        return ref instanceof String nom ? moteur.modele().regles().get(nom) : null;
    }

    /**
     * L'utilisateur a-t-il le droit de déclencher la transition ?
     * <ul>
     * <li>transition soumise à approbation : les approbateurs de l'étape en cours, eux seuls ;</li>
     * <li>transition de refus d'un circuit ouvert : aussi les approbateurs de l'étape en cours ;</li>
     * <li>transition avec rôles : un de ces rôles, s'il donne à l'utilisateur accès à cet enregistrement ;</li>
     * <li>sinon : le droit de modifier l'enregistrement.</li>
     * </ul>
     */
    private boolean autorise(Session session, Workflow w, Transition t, Acces acces, List<Approbation> enCours) {
        if (session.systeme()) {
            return true;
        }
        if (t.systeme()) {
            return false; // réservée au système : refusée à tout utilisateur
        }
        if (t.circuit() != null) {
            return enCours.stream().anyMatch(a -> a.transition.equals(t.id()) && attend(session, a));
        }
        if (enCours.stream().anyMatch(a -> w.circuits().containsKey(a.circuit) && t.id().equals(w.circuits().get(a.circuit).refus()) && attend(session, a))) {
            return true;
        }
        if (!t.roles().isEmpty()) {
            return acces.roles().stream().anyMatch(r -> t.roles().contains(r.role()));
        }
        return acces.modification();
    }

    /**
     * Le circuit attend-il une décision de l'utilisateur ? Une de ses étapes ouvertes le compte parmi ses
     * approbateurs ({@link Approbation.Etape#attend}) <b>et</b> il porte encore un rôle qui l'y désigne.
     */
    private boolean attend(Session session, Approbation a) {
        for (int i = 0; i < a.etapes.size(); i++) {
            if (attend(session, a, i)) {
                return true;
            }
        }
        return false;
    }

    /**
     * L'étape {@code i} du circuit attend-elle une décision de l'utilisateur, en son nom ? La liste de ses approbateurs est
     * figée à son ouverture, et en production les membres d'un rôle viennent de l'annuaire (le dernier jeton
     * de chacun, si ancien soit-il) : quelqu'un qui a perdu le rôle dans le fournisseur d'identité sans s'être
     * reconnecté peut donc y figurer. Quand l'étape ne désigne ses approbateurs que par des rôles
     * ({@code approver: { role }} et, après escalade, {@code escalateTo: { role }}), l'utilisateur doit porter
     * l'un d'eux dans sa session (son jeton du moment) ; une désignation nominative ou par règle ne se
     * revérifie pas, sauf pour une personne que le circuit écarte ({@code excludeApprovers}). À l'essai, les rôles des personas ne changent pas : rien ne change.
     */
    private boolean attendEnPropre(Session session, Approbation a, int i) {
        Approbation.Etape etape = a.etapes.get(i);
        if (!etape.attend(login(session))) {
            return false;
        }
        Circuit circuit = definition(a).circuit();
        Workflows.Etape def = circuit.etapes().get(i);
        boolean autreDesignation = false;
        Map<String, Object> enr = null;
        // Personne écartée (excludeApprovers), relue à chaque décision : le champ a pu changer depuis l'ouverture de l'étape.
        if (!circuit.ecartees().isEmpty()) {
            Entite e = moteur.modele().entite(a.entite);
            enr = moteur.magasin().lire(e, a.enregistrement);
            if (exclus(circuit, moteur.vue(e, enr, Session.SYSTEME)).contains(login(session))) {
                return false;
            }
        }
        for (Map<String, Object> source : etape.escaladee ? Arrays.asList(def.approbateur(), def.escaladeVers()) : Arrays.asList(def.approbateur())) {
            if (source == null) {
                continue;
            }
            if (source.get("role") instanceof String role) {
                if (!session.roles().contains(role)) {
                    continue;
                }
                // Entité cloisonnée (décision 9c) : la portée du rôle doit encore couvrir l'enregistrement.
                Entite e = moteur.modele().entite(a.entite);
                if (enr == null) {
                    enr = moteur.magasin().lire(e, a.enregistrement);
                }
                if (moteur.couvre(session, role, e, enr)) {
                    return true;
                }
            } else {
                autreDesignation = true;
            }
        }
        return autreDesignation;
    }

    /**
     * L'utilisateur peut-il décider l'étape {@code i} à la place de {@code absent}, un de ses approbateurs, qu'il remplace
     * aujourd'hui (docs/conception-remplacements.md, D3, D4 et D8) ? Le circuit doit l'admettre, et le remplaçant porter le
     * rôle exigé, sa portée couvrant l'enregistrement. L'auteur et les personnes écartées le restent. La personne absente
     * doit pouvoir décider elle-même : un remplacement ne donne jamais plus que ce qu'elle avait, et il n'y a pas de
     * chaîne (D7).
     */
    private boolean peutRemplacer(Session session, Approbation a, int i, String absent) {
        Definition d = definition(a);
        Circuit circuit = d.circuit();
        String moi = session.login();
        if (circuit.remplacants() == null || absent.equals(moi) || !remplacements.remplacantsDe(absent, d.w().module()).contains(moi)) {
            return false;
        }
        if (!circuit.autoApprobation() && (moi.equals(a.ouvertePar) || moi.equals(a.auteurDeclare))) {
            return false;
        }
        Entite e = moteur.modele().entite(a.entite);
        Map<String, Object> enr = moteur.magasin().lire(e, a.enregistrement);
        if (!circuit.ecartees().isEmpty() && exclus(circuit, moteur.vue(e, enr, Session.SYSTEME)).contains(moi)) {
            return false;
        }
        String role = circuit.remplacants().role();
        if (role != null && !(session.roles().contains(role) && moteur.couvre(session, role, e, enr))) {
            return false;
        }
        Session deLAbsent = moteur.sessionConnue(absent);
        return deLAbsent != null && attendEnPropre(deLAbsent, a, i);
    }

    /**
     * À quel titre l'utilisateur est-il attendu à une étape ?
     *
     * @param pour   personne qu'il remplace, ou {@code null} : en son nom
     * @param bloque il a déjà décidé une étape de ce tour et ne peut pas en décider celle-ci (D9)
     */
    private record Titre(String pour, Blocage bloque) {
    }

    /** Pourquoi une personne attendue ne décide plus dans ce tour : elle a déjà décidé en remplacement, ou en son nom. */
    private enum Blocage {
        REMPLACEMENT("Vous avez déjà décidé une étape de cette demande en remplacement"),
        NOM("Vous avez déjà décidé une étape de cette demande : vous ne pouvez plus en décider une autre en remplacement");

        private final String message;

        Blocage(String message) {
            this.message = message;
        }
    }

    /**
     * Titre auquel l'étape {@code i} attend l'utilisateur, ou {@code null} si elle ne l'attend pas. Son nom propre
     * l'emporte ; une seule décision par tour pour qui remplace.
     */
    private Titre titre(Session session, Approbation a, int i) {
        String login = login(session);
        Approbation.Etape etape = a.etapes.get(i);
        if (login == null || !Approbation.Etape.OUVERTE.equals(etape.statut)) {
            return null;
        }
        List<Approbation.Etape> siennes = a.etapes.stream().filter(s -> login.equals(s.par)).toList();
        boolean aRemplace = siennes.stream().anyMatch(s -> s.pour != null);
        if (attendEnPropre(session, a, i)) {
            return new Titre(null, aRemplace ? Blocage.REMPLACEMENT : null);
        }
        String absent = etape.approbateurs.stream().filter(x -> peutRemplacer(session, a, i, x)).findFirst().orElse(null);
        if (absent == null) {
            return null;
        }
        return new Titre(absent, siennes.isEmpty() ? null : aRemplace ? Blocage.REMPLACEMENT : Blocage.NOM);
    }

    /** L'étape {@code i} du circuit attend-elle une décision de l'utilisateur, en son nom ou en remplacement ? */
    private boolean attend(Session session, Approbation a, int i) {
        Titre titre = titre(session, a, i);
        return titre != null && titre.bloque() == null;
    }

    /**
     * Étapes que décide un geste de l'utilisateur (accord ou refus), et à quel titre : rang → personne remplacée, ou
     * {@code null}. En séquence, une seule étape est en cours ; en parallèle, une décision en son nom vaut pour toutes ses
     * étapes, une décision en remplacement pour une seule (D9).
     */
    private Map<Integer, String> etapesDecidees(Session session, Approbation a) {
        Map<Integer, String> enPropre = new LinkedHashMap<>();
        Map<Integer, String> enRemplacement = new LinkedHashMap<>();
        for (int i = 0; i < a.etapes.size(); i++) {
            Titre titre = titre(session, a, i);
            if (titre != null && titre.bloque() == null) {
                (titre.pour() == null ? enPropre : enRemplacement).put(i, titre.pour());
            }
        }
        if (!enPropre.isEmpty() && definition(a).circuit().parallele()) {
            return enPropre;
        }
        Map<Integer, String> premiere = new LinkedHashMap<>();
        (enPropre.isEmpty() ? enRemplacement : enPropre).entrySet().stream().limit(1).forEach(x -> premiere.put(x.getKey(), x.getValue()));
        return premiere;
    }

    /**
     * Rôles exercés dans une décision (docs/conception-journal-probant.md, J7) : rang → rôles qui désignent qui décide,
     * ou la personne qu'il remplace, à cette étape ; à lire avant toute écriture. Une liste vide : la personne est
     * désignée par son nom ou par une règle.
     */
    private Map<Integer, List<String>> rolesDesDecisions(Session session, Approbation a, Map<Integer, String> decidees) {
        Map<Integer, List<String>> parRang = new LinkedHashMap<>();
        if (decidees.isEmpty()) {
            return parRang;
        }
        Circuit circuit = definition(a).circuit();
        Entite e = moteur.modele().entite(a.entite);
        Map<String, Object> enr = moteur.magasin().lire(e, a.enregistrement);
        decidees.forEach((i, pour) -> {
            Workflows.Etape def = circuit.etapes().get(i);
            Session decideur = pour == null ? session : moteur.sessionConnue(pour);
            List<String> roles = new ArrayList<>();
            for (Map<String, Object> source : a.etapes.get(i).escaladee ? Arrays.asList(def.approbateur(), def.escaladeVers()) : Arrays.asList(def.approbateur())) {
                if (source != null && source.get("role") instanceof String role && decideur.roles().contains(role) && moteur.couvre(decideur, role, e, enr)) {
                    roles.add(role);
                }
            }
            parRang.put(i, roles);
        });
        return parRang;
    }

    /**
     * Rôles au titre desquels l'utilisateur déclenche une transition permise (docs/conception-journal-probant.md, J7) : le
     * premier titre que {@link #autorise} reconnaît, dans le même ordre. Une transition soumise à approbation tient les
     * siens de la décision qui l'achève ({@link #approuver}).
     */
    private List<String> rolesExerces(Session session, Workflow w, Transition t, Acces acces, List<Approbation> enCours) {
        if (session.systeme() || t.circuit() != null) {
            return List.of();
        }
        List<Approbation> refuses = enCours.stream()
                .filter(a -> w.circuits().containsKey(a.circuit) && t.id().equals(w.circuits().get(a.circuit).refus()) && attend(session, a)).toList();
        if (!refuses.isEmpty()) {
            return refuses.stream().flatMap(a -> rolesDesDecisions(session, a, etapesDecidees(session, a)).values().stream().flatMap(List::stream)).toList();
        }
        return acces.roles().stream().filter(r -> t.roles().isEmpty() ? r.droits().modifier() : t.roles().contains(r.role())).map(Acces.RoleSur::role).toList();
    }

    /** Personne que l'utilisateur remplace dans la décision qu'il prend, ou {@code null}. */
    private static String remplaceDans(Map<Integer, String> decidees) {
        return decidees.values().stream().filter(java.util.Objects::nonNull).findFirst().orElse(null);
    }

    /** Pourquoi l'utilisateur, attendu à une étape, ne peut plus décider dans ce tour (D9) ; {@code null} sinon. */
    private String messageDuCumul(Session session, Approbation a) {
        for (int i = 0; i < a.etapes.size(); i++) {
            Titre titre = titre(session, a, i);
            if (titre != null && titre.bloque() != null) {
                return titre.bloque().message;
            }
        }
        return null;
    }

    /** Remplaçants qui peuvent décider l'étape {@code i} à la place de cet approbateur aujourd'hui. */
    private List<String> remplacantsPossibles(Approbation a, int i, String absent) {
        Definition d = definition(a);
        if (d.circuit().remplacants() == null) {
            return List.of();
        }
        return remplacements.remplacantsDe(absent, d.w().module()).stream().filter(login -> {
            Session session = moteur.sessionConnue(login);
            Titre titre = session == null ? null : titre(session, a, i);
            return titre != null && titre.bloque() == null && titre.pour() != null && peutRemplacer(session, a, i, absent);
        }).toList();
    }

    /** Circuits lus d'avance par {@link #prechargerLesCircuits} : enregistrement → circuits ouverts, et circuit → tour. */
    private record CircuitsPrecharges(Map<String, List<Approbation>> tous, Map<String, Integer> tours) {
    }

    private static final String CIRCUITS_PRECHARGES = "circuits-precharges";

    /** Voir {@link defar.socle.moteur.Processus#prechargerLesCircuits}. */
    void prechargerLesCircuits(List<String> ids) {
        Map<String, List<Approbation>> ouverts = approbations.ouvertesDe(ids);
        List<String> enCours = ids.stream().filter(id -> !ouverts.get(id).isEmpty()).toList();
        CircuitsPrecharges precharges = circuitsPrecharges();
        precharges.tous().putAll(ouverts);
        if (!enCours.isEmpty()) {
            precharges.tours().putAll(approbations.toursDe(enCours));
        }
    }

    /** Gardés dans la mémoire de la transaction, qu'une écriture du magasin vide ; hors transaction, rien n'est gardé. */
    private CircuitsPrecharges circuitsPrecharges() {
        return moteur.magasin().memoriser(CIRCUITS_PRECHARGES, () -> new CircuitsPrecharges(new java.util.HashMap<>(), new java.util.HashMap<>()));
    }

    /** Circuits ouverts sur un enregistrement, pour le présenter. */
    private List<Approbation> enCoursSur(String id) {
        List<Approbation> precharges = circuitsPrecharges().tous().get(id);
        return precharges != null ? precharges : approbations.ouvertes(id, false);
    }

    /**
     * Transitions de l'enregistrement pour l'utilisateur : celles qu'il peut déclencher maintenant
     * ({@code transitions}) et, pour chacune des autres, le motif ({@code unavailable}).
     */
    Map<String, Object> transitionsPermises(Session session, String ref, Map<String, Object> enr, Acces acces) {
        List<String> possibles = new ArrayList<>();
        Map<String, Object> indisponibles = new LinkedHashMap<>();
        List<Workflow> deLEntite = workflows.de(ref);
        if (!deLEntite.isEmpty()) {
            Entite e = moteur.modele().entite(ref);
            List<Approbation> enCours = session.systeme() ? List.of() : enCoursSur((String) enr.get(Magasin.ID));
            for (Workflow w : workflows.de(ref, enCours)) {
                for (Transition t : w.transitions()) {
                    if (t.systeme() && !session.systeme()) {
                        continue; // absente de _allowed : ni permise, ni motif
                    }
                    Map<String, Object> motif = indisponibilite(session, e, enr, w, t, acces, enCours);
                    if (motif == null) {
                        possibles.add(t.id());
                    } else {
                        indisponibles.putIfAbsent(t.id(), motif);
                    }
                }
            }
        }
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("transitions", possibles);
        sortie.put("unavailable", indisponibles);
        return sortie;
    }

    /**
     * Motif pour lequel l'utilisateur ne peut pas déclencher la transition maintenant ({@code { code,
     * message, rule? }}), ou {@code null} s'il le peut. Les contrôles suivent l'ordre de {@link #declencher} ;
     * la garde n'est évaluée que pour qui a le droit de déclencher (docs/contrat-api.md, « Enregistrement ») :
     * {@code state}, {@code approval}, {@code forbidden}, {@code condition}.
     */
    private Map<String, Object> indisponibilite(Session session, Entite e, Map<String, Object> enr, Workflow w, Transition t, Acces acces,
            List<Approbation> enCours) {
        Map<String, Object> motif = new LinkedHashMap<>();
        if (!t.depuis().contains(enr.get(w.champEtat()))) {
            boolean lisible = session.systeme() || acces.niveau(w.champEtat()) != NiveauAcces.NONE;
            motif.put("code", "state");
            motif.put("message", lisible ? "Impossible dans l'état « " + libelleEtat(e, w, enr) + " »" : "Impossible dans l'état actuel");
            return motif;
        }
        if (!autorise(session, w, t, acces, enCours)) {
            Approbation circuit = t.circuit() == null ? null : enCours.stream().filter(a -> a.transition.equals(t.id())).findFirst().orElse(null);
            String cumul = circuit == null ? null : messageDuCumul(session, circuit);
            if (cumul != null) {
                motif.put("code", "approval");
                motif.put("message", cumul);
            } else if (circuit != null) {
                List<String> etapes = circuit.etapes.stream().filter(s -> Approbation.Etape.OUVERTE.equals(s.statut)).map(s -> "« " + s.libelle + " »").toList();
                motif.put("code", "approval");
                motif.put("message", etapes.isEmpty() ? "En attente d'approbation" : "En attente d'approbation : " + String.join(", ", etapes));
            } else {
                motif.put("code", "forbidden");
                motif.put("message", "Vous ne pouvez pas déclencher « " + t.libelle() + " »");
            }
            return motif;
        }
        Probleme refus = garde(session, e, enr, t);
        if (refus == null) {
            return null;
        }
        String message = refus.getMessage();
        motif.put("code", "condition");
        motif.put("message", message == null || message.isEmpty() ? message : Character.toUpperCase(message.charAt(0)) + message.substring(1));
        if (!refus.erreurs().isEmpty() && refus.erreurs().get(0).get("rule") != null) {
            motif.put("rule", refus.erreurs().get(0).get("rule"));
        }
        return motif;
    }

    /**
     * Échéance d'une étape attendue qui déclare un délai (docs/conception-suivi-contrat.md, E3) : {@code dueAt}
     * (ouverture + délai, durée fixe) et {@code late} (échéance atteinte à l'horloge de l'application) ; vide sans délai.
     */
    private Map<String, Object> echeance(Object delaiDeclare, String ouverteLe) {
        Map<String, Object> sortie = new LinkedHashMap<>();
        Long delai = Temps.dureeEnMs(delaiDeclare);
        if (delai == null || delai <= 0 || ouverteLe == null) {
            return sortie;
        }
        long due = Instant.parse(ouverteLe).toEpochMilli() + delai;
        sortie.put("dueAt", Temps.iso(Instant.ofEpochMilli(due)));
        sortie.put("late", moteur.maintenant().toEpochMilli() >= due);
        return sortie;
    }

    /** Circuit d'approbation en cours sur l'enregistrement, tel que le voit l'utilisateur ({@code _approval}), ou {@code null}. */
    Map<String, Object> approbationEnCours(Session session, String ref, Map<String, Object> enr) {
        String id = (String) enr.get(Magasin.ID);
        List<Approbation> ouvertes = enCoursSur(id);
        if (ouvertes.isEmpty()) {
            return null;
        }
        Approbation a = ouvertes.get(0);
        Definition d = definition(a);
        List<Map<String, Object>> etapes = new ArrayList<>();
        Vue vue = null;
        for (int i = 0; i < a.etapes.size(); i++) {
            Approbation.Etape s = a.etapes.get(i);
            boolean ouverte = Approbation.Etape.OUVERTE.equals(s.statut);
            Map<String, Object> etape = new LinkedHashMap<>();
            etape.put("label", s.libelle);
            etape.put("status", s.statut);
            // Une étape à venir que l'enregistrement, tel qu'il est, ferait passer : elle le saura à son tour (ouvrir).
            Expression quand = i < d.circuit().etapes().size() ? d.circuit().etapes().get(i).quand() : null;
            if (quand != null && Approbation.Etape.EN_ATTENTE.equals(s.statut)) {
                vue = vue != null ? vue : moteur.vue(moteur.modele().entite(ref), enr, Session.SYSTEME);
                if (!Valeurs.estVrai(moteur.evaluer(quand, vue, Session.SYSTEME, null))) {
                    etape.put("expected", false);
                }
            }
            if (s.par != null) {
                etape.put("by", utilisateur(s.par));
            }
            if (s.pour != null) {
                etape.put("onBehalfOf", utilisateur(s.pour));
            }
            if (s.le != null) {
                etape.put("at", s.le);
            }
            if (ouverte) {
                etape.put("since", s.ouverteLe);
                etape.putAll(echeance(d.circuit().etapes().get(i).delai(), s.ouverteLe));
                int rang = i;
                etape.put("approvers", s.approbateurs.stream().map(login -> {
                    Map<String, Object> approbateur = utilisateur(login);
                    // À qui s'adresser en son absence ; ni dates, ni modules (D11).
                    List<String> remplacants = remplacantsPossibles(a, rang, login);
                    if (!remplacants.isEmpty()) {
                        approbateur.put("replacedBy", remplacants.stream().map(this::utilisateur).toList());
                    }
                    return approbateur;
                }).toList());
            }
            etapes.add(etape);
        }
        Map<String, Object> approbation = new LinkedHashMap<>();
        approbation.put("transition", a.transition);
        approbation.put("transitionLabel", d.t().libelle());
        approbation.put("circuit", a.circuit);
        approbation.put("label", d.circuit().libelle());
        approbation.put("run", a.id);
        Integer precharge = circuitsPrecharges().tours().get(a.id);
        Integer tour = precharge != null ? precharge : approbations.tours(a.entite, a.enregistrement).get(a.id);
        if (tour != null) {
            approbation.put("round", tour);
        }
        approbation.put("since", a.ouverteLe);
        approbation.put("steps", etapes);
        approbation.put("canDecide", !session.systeme() && attend(session, a));
        // Circuit ouvert par une reprise de données avec un auteur d'origine déclaré, écarté des approbateurs.
        if (a.auteurDeclare != null) {
            approbation.put("declaredAuthor", utilisateur(a.auteurDeclare));
        }
        return approbation;
    }

    private Map<String, Object> utilisateur(String login) {
        Map<String, Object> utilisateur = new LinkedHashMap<>();
        utilisateur.put("login", login);
        utilisateur.put("label", moteur.nomDe(login));
        return utilisateur;
    }

    /** Écran qui montre un enregistrement de l'entité, parmi ceux auxquels l'utilisateur a accès ; {@code null} sinon. */
    private String ecranDe(Session session, String ref) {
        Set<String> fonctionnalites = moteur.fonctionnalitesDe(session);
        return moteur.modele().ecrans().entrySet().stream()
                .filter(ecran -> ref.equals(ecran.getValue().get("entity")) && fonctionnalites.contains(ecran.getValue().get("feature")))
                .min(Comparator.comparingInt(ecran -> rang(ecran.getValue().get("template"))))
                .map(Map.Entry::getKey).orElse(null);
    }

    /**
     * Rang d'un écran pour ouvrir un enregistrement (docs/execution.md, « Écran d'un enregistrement ») :
     * {@code form} et {@code detail} 0, {@code masterDetail} 1, {@code wizard} 2, {@code list} 3, tous les
     * autres ({@code dashboard}, {@code calendar}) 4 ; à rang égal, l'ordre du modèle.
     */
    private static int rang(Object gabarit) {
        return switch (String.valueOf(gabarit)) {
            case "form", "detail" -> 0;
            case "masterDetail" -> 1;
            case "wizard" -> 2;
            case "list" -> 3;
            default -> 4;
        };
    }

    /**
     * Circuits qui attendent une décision de l'utilisateur, dans l'ordre d'ouverture. La base retient ceux dont une étape
     * ouverte compte parmi ses approbateurs l'utilisateur ou une personne qu'il remplace, leurs enregistrements sont lus ensemble, puis {@link #attend} juge.
     */
    private List<Approbation> attendentUneDecisionDe(Session session) {
        String login = login(session);
        if (login == null) {
            return List.of();
        }
        return circuitsADecider(login).stream().filter(a -> {
            Map<String, Object> enr = moteur.magasin().lire(moteur.modele().entite(a.entite), a.enregistrement);
            return enr != null && !Boolean.TRUE.equals(enr.get(Magasin.SUPPRIME)) && attend(session, a);
        }).toList();
    }

    /** Nombre d'étapes d'approbation qui attendent une décision de l'utilisateur ({@code GET /api/tasks/count}). */
    int nombreDeTaches(Session session) {
        return attendentUneDecisionDe(session).stream()
                .mapToInt(a -> (int) java.util.stream.IntStream.range(0, a.etapes.size()).filter(i -> attend(session, a, i)).count()).sum();
    }

    /** Étapes d'approbation qui attendent une décision de l'utilisateur ({@code GET /api/tasks}), les plus anciennes d'abord. */
    List<Map<String, Object>> taches(Session session) {
        List<Map<String, Object>> liste = new ArrayList<>();
        List<Approbation> attendus = attendentUneDecisionDe(session);
        attendus.stream().collect(Collectors.groupingBy(a -> a.entite)).forEach((ref, circuits) -> {
            Entite e = moteur.modele().entite(ref);
            moteur.prechargerLesLiens(e, circuits.stream().map(a -> moteur.magasin().lire(e, a.enregistrement)).toList(), null);
        });
        for (Approbation a : attendus) {
            Entite e = moteur.modele().entite(a.entite);
            Map<String, Object> enr = moteur.magasin().lire(e, a.enregistrement);
            Definition d = definition(a);
            for (int i = 0; i < a.etapes.size(); i++) {
                Approbation.Etape s = a.etapes.get(i);
                Titre titre = titre(session, a, i);
                if (titre == null || titre.bloque() != null) {
                    continue;
                }
                Map<String, Object> enregistrement = new LinkedHashMap<>();
                enregistrement.put("id", enr.get(Magasin.ID));
                enregistrement.put("_display", moteur.affichage(e, enr));
                Map<String, Object> tache = new LinkedHashMap<>();
                tache.put("id", a.id + "." + i);
                tache.put("entity", a.entite);
                tache.put("record", enregistrement);
                tache.put("transition", a.transition);
                tache.put("transitionLabel", d.t().libelle());
                tache.put("reject", d.circuit().refus());
                tache.put("step", s.libelle);
                if (titre.pour() != null) {
                    tache.put("onBehalfOf", utilisateur(titre.pour()));
                }
                tache.put("since", s.ouverteLe);
                Map<String, Object> echeance = echeance(d.circuit().etapes().get(i).delai(), s.ouverteLe);
                if (echeance.containsKey("dueAt")) {
                    tache.put("dueAt", echeance.get("dueAt"));
                }
                tache.put("late", echeance.getOrDefault("late", false));
                tache.put("screen", ecranDe(session, a.entite));
                liste.add(tache);
            }
        }
        liste.sort(Comparator.comparing(tache -> (String) tache.get("since")));
        return liste;
    }

    /**
     * Structure de chaque tâche d'une page (docs/conception-structure-des-taches.md), quand la session la lit ; ajoutée
     * après la pagination, pour ne lire que les enregistrements servis, ensemble : le nombre de requêtes ne dépend pas de
     * la longueur de la page.
     */
    List<Map<String, Object>> avecStructures(Session session, List<Map<String, Object>> taches) {
        taches.stream().filter(t -> moteur.estCloisonnee((String) t.get("entity"))).collect(Collectors.groupingBy(t -> (String) t.get("entity"),
                Collectors.mapping(MoteurDeWorkflow::enregistrementDe, Collectors.toList())))
                .forEach((ref, ids) -> prechargerAvecStructures(moteur.modele().entite(ref), ids));
        List<Map<String, Object>> sortie = new ArrayList<>();
        for (Map<String, Object> tache : taches) {
            Entite e = moteur.modele().entite((String) tache.get("entity"));
            Moteur.StructureLue lue = null;
            if (moteur.estCloisonnee(e.ref())) {
                lue = moteur.structureLisible(session, e, moteur.magasin().lire(e, enregistrementDe(tache)));
            }
            if (lue == null) {
                sortie.add(tache);
                continue;
            }
            Map<String, Object> complete = new LinkedHashMap<>(tache);
            complete.put("structure", lue.lien());
            sortie.add(complete);
        }
        return sortie;
    }

    /** Lit ensemble des enregistrements et, pour une entité cloisonnée, le chemin qui mène à leur structure (portée, structure d'une tâche). */
    private void prechargerAvecStructures(Entite e, List<String> ids) {
        moteur.magasin().precharger(e, ids);
        if (moteur.estCloisonnee(e.ref())) {
            moteur.prechargerLesStructures(e, ids.stream().map(id -> moteur.magasin().lire(e, id)).filter(java.util.Objects::nonNull).toList());
        }
    }

    private static String enregistrementDe(Map<String, Object> tache) {
        return (String) ((Map<?, ?>) tache.get("record")).get("id");
    }

    // ---------------------------------------------------------------- circuits d'approbation

    /** Identifiants de connexion désignés par un approbateur : rôle du module, personne nommée ou règle {@code approver}. */
    private List<String> resoudreApprobateurs(Map<String, Object> approbateur, Vue vue) {
        if (approbateur == null) {
            return List.of();
        }
        if (approbateur.get("role") instanceof String role) {
            // Réduits aux porteurs dont la portée couvre l'enregistrement du circuit (décision 9c).
            return moteur.membresDuRole(role, vue == null ? null : moteur.modele().entites().get(vue.entite()), vue);
        }
        if (approbateur.get("user") instanceof String utilisateur) {
            return List.of(utilisateur);
        }
        Map<String, Object> params = new LinkedHashMap<>();
        Workflows.objet(approbateur.get("with")).forEach((nom, v) ->
                params.put(nom, v instanceof String texte ? texte : moteur.evaluer(Expression.de(v), vue, Session.SYSTEME, null)));
        Object designes = moteur.appelerRegle((String) approbateur.get("rule"), params, vue, Session.SYSTEME);
        Set<String> logins = new TreeSet<>();
        for (Object designe : Notifications.enListe(designes)) {
            String login = moteur.loginDe(designe);
            if (login != null) {
                logins.add(login);
            }
        }
        return List.copyOf(logins);
    }

    /**
     * Approbateurs désignés.
     *
     * @param logins          ceux qui restent, l'auteur et les personnes écartées retirés
     * @param videParExclusion il n'en reste aucun, et une personne désignée est écartée par {@code excludeApprovers} (fût-elle
     *                         aussi l'auteur : l'option l'emporte)
     */
    private record Designation(List<String> logins, boolean videParExclusion) {
    }

    /**
     * Personnes que désignent les relations {@code excludeApprovers} du circuit sur l'enregistrement (le bénéficiaire
     * d'une demande faite pour lui ; docs/conception-exclusion-approbateurs.md), par identifiant de connexion.
     * L'auto-approbation ne les rétablit pas ; un champ vide n'écarte personne.
     */
    private Set<String> exclus(Circuit circuit, Vue vue) {
        Set<String> logins = new LinkedHashSet<>();
        for (String nom : circuit.ecartees()) {
            String login = vue == null ? null : moteur.loginDe(vue.get(nom));
            if (login != null) {
                logins.add(login);
            }
        }
        return logins;
    }

    /**
     * Approbateurs que désigne {@code approver} ou {@code escalateTo}, moins l'auteur de la demande et l'auteur déclaré
     * d'une reprise (sauf auto-approbation permise) et les personnes écartées par le circuit.
     */
    private Designation designer(Circuit circuit, Map<String, Object> approbateur, String ouvertePar, String auteurDeclare, Vue vue) {
        List<String> designes = resoudreApprobateurs(approbateur, vue);
        Set<String> exclus = exclus(circuit, vue);
        List<String> logins = designes.stream().filter(login -> !exclus.contains(login)
                && (circuit.autoApprobation() || !login.equals(ouvertePar) && !login.equals(auteurDeclare))).toList();
        return new Designation(logins, logins.isEmpty() && designes.stream().anyMatch(exclus::contains));
    }

    private Designation designer(Circuit circuit, Map<String, Object> approbateur, Approbation a, Vue vue) {
        return designer(circuit, approbateur, a.ouvertePar, a.auteurDeclare, vue);
    }

    /**
     * Reprise de données (docs/conception-reprise.md, section 0.2, décision 6) : les circuits que l'ouverture d'une
     * reprise ouvrirait sur l'enregistrement peuvent-ils s'ouvrir sans passage automatique ? Rend {@code null}, ou le code
     * du refus de la ligne : {@code circuit-franchi} (une étape à ouvrir ne s'applique pas), {@code circuit-sans-approbateur}
     * (une étape à ouvrir n'a aucun approbateur, l'opérateur et l'auteur déclaré écartés). Comme
     * {@code previsionDesCircuits} de {@code src/execution/workflow.js}.
     */
    String previsionDesCircuits(String ref, Map<String, Object> enr, String ouvertePar, String auteurDeclare) {
        Entite e = moteur.modele().entite(ref);
        Vue vue = moteur.vue(e, enr, Session.SYSTEME);
        for (Workflow w : workflows.de(ref)) {
            for (Transition t : w.transitions()) {
                if (t.circuit() == null || !t.depuis().contains(enr.get(w.champEtat()))) {
                    continue;
                }
                Circuit circuit = w.circuits().get(t.circuit());
                List<Workflows.Etape> ouvertes = circuit.parallele() ? circuit.etapes() : circuit.etapes().subList(0, Math.min(1, circuit.etapes().size()));
                for (Workflows.Etape def : ouvertes) {
                    if (def.quand() != null && !Valeurs.estVrai(moteur.evaluer(def.quand(), vue, Session.SYSTEME, null))) {
                        return "circuit-franchi";
                    }
                    if (designer(circuit, def.approbateur(), ouvertePar, auteurDeclare, vue).logins().isEmpty()) {
                        return "circuit-sans-approbateur";
                    }
                }
            }
        }
        return null;
    }

    /**
     * Demande une décision aux approbateurs donnés d'une étape, puis à ceux qui les remplacent aujourd'hui (D12) : même
     * modèle, une seule fois par personne, avec {@code {{_onBehalfOf}}} ; un modèle qui ne le cite pas est complété d'une
     * phrase.
     */
    private void demander(Approbation a, Approbation.Etape etape, Map<String, Object> enr, List<String> logins, String modele) {
        Entite e = moteur.modele().entite(a.entite);
        Map<String, Object> extra = new LinkedHashMap<>();
        extra.put("_step", etape.libelle);
        extra.put("_entity", e.singulier());
        extra.put("_since", etape.ouverteLe);
        extra.put("_onBehalfOf", null);
        for (String login : logins) {
            notifications.notifier(login, modele, moteur.vue(e, enr, Session.SYSTEME), a.entite, (String) enr.get(Magasin.ID), extra);
        }
        int rang = a.etapes.indexOf(etape);
        Set<String> prevenus = new LinkedHashSet<>();
        for (String absent : logins) {
            for (String login : remplacantsPossibles(a, rang, absent)) {
                if (prevenus.add(login)) {
                    extra.put("_onBehalfOf", moteur.nomDe(absent));
                    notifications.notifier(login, modele, moteur.vue(e, enr, Session.SYSTEME), a.entite, (String) enr.get(Magasin.ID), extra, EN_REMPLACEMENT);
                }
            }
        }
    }

    /**
     * Ouvre les circuits des transitions soumises à approbation qui partent de l'état de l'enregistrement.
     *
     * @param session      l'utilisateur dont l'action a fait entrer l'enregistrement dans cet état (l'auteur
     *                     de la demande, écarté des approbateurs) ; le système n'écarte personne
     * @param chargement   chargement de données : pas de notification
     * @param auteurImpose l'auteur est {@code auteur}, et non l'utilisateur de la session
     */
    void ouvrirCircuits(String ref, String id, Session session, boolean chargement, int profondeur, boolean auteurImpose, String auteur) {
        ouvrirCircuits(ref, id, session, chargement, profondeur, auteurImpose, auteur, null);
    }

    /** @param auteurDeclare auteur d'origine déclaré par le fichier d'une reprise de données, écarté des approbateurs */
    void ouvrirCircuits(String ref, String id, Session session, boolean chargement, int profondeur, boolean auteurImpose, String auteur, String auteurDeclare) {
        Entite e = moteur.modele().entite(ref);
        for (Workflow w : workflows.de(ref)) {
            for (Transition t : w.transitions()) {
                Map<String, Object> enr = moteur.magasin().lire(e, id);
                if (enr == null || Boolean.TRUE.equals(enr.get(Magasin.SUPPRIME))) {
                    return;
                }
                if (t.circuit() == null || !t.depuis().contains(enr.get(w.champEtat()))
                        || approbations.ouvertes(id, false).stream().anyMatch(a -> a.transition.equals(t.id()))) {
                    continue;
                }
                Circuit circuit = w.circuits().get(t.circuit());
                List<Approbation.Etape> etapes = new ArrayList<>();
                circuit.etapes().forEach(etape -> etapes.add(new Approbation.Etape(etape.libelle())));
                Approbation a = new Approbation(Identifiants.nouveau(), ref, id, w.id(), t.id(), circuit.id(), Approbation.OUVERTE,
                        auteurImpose ? auteur : login(session), moteur.instant(), null, null, etapes);
                a.auteurDeclare = auteurDeclare;
                approbations.inserer(a);
                avancer(a.id, session, chargement, profondeur, null, List.of());
            }
        }
    }

    /**
     * Fait avancer un circuit : ouvre l'étape suivante (ou toutes, en parallèle), passe celles qui ne
     * s'appliquent pas, et franchit la transition quand le circuit est complet.
     *
     * @param pour personne remplacée par qui vient de donner son accord, ou {@code null}
     * @param roles rôles au titre desquels cet accord est donné
     */
    private void avancer(String idApprobation, Session session, boolean silencieux, int profondeur, String pour, List<String> roles) {
        Approbation a = approbations.lirePourModifier(idApprobation);
        Definition d = definition(a);
        Circuit circuit = d.circuit();
        Entite e = moteur.modele().entite(a.entite);
        Map<String, Object> enr = moteur.magasin().lire(e, a.enregistrement);
        Vue vue = moteur.vue(e, enr, Session.SYSTEME);
        List<Approbation.Etape> nouvelles = new ArrayList<>();
        boolean complet;
        if (circuit.parallele()) {
            for (int i = 0; i < a.etapes.size(); i++) {
                if (Approbation.Etape.EN_ATTENTE.equals(a.etapes.get(i).statut)) {
                    ouvrir(a, circuit, i, vue, nouvelles, session);
                }
            }
            List<Approbation.Etape> enAttente = a.etapes.stream().filter(s -> Approbation.Etape.OUVERTE.equals(s.statut)).toList();
            boolean unAccord = a.etapes.stream().anyMatch(s -> Approbation.Etape.APPROUVEE.equals(s.statut));
            complet = circuit.unSuffit() ? unAccord || enAttente.isEmpty() : enAttente.isEmpty();
            if (complet) {
                for (Approbation.Etape s : enAttente) {
                    s.statut = Approbation.Etape.PASSEE;
                    historique.etape(session, a, a.etapes.indexOf(s), Approbation.Etape.PASSEE, s.ouverteLe, null, List.of());
                }
            }
        } else {
            while (a.etapes.stream().noneMatch(s -> Approbation.Etape.OUVERTE.equals(s.statut))) {
                int i = premiereEnAttente(a);
                if (i == -1) {
                    break;
                }
                ouvrir(a, circuit, i, vue, nouvelles, session);
            }
            complet = a.etapes.stream().allMatch(s -> Approbation.Etape.APPROUVEE.equals(s.statut) || Approbation.Etape.PASSEE.equals(s.statut));
        }
        approbations.enregistrer(a);
        if (complet) {
            franchir(session, e, enr, d.w(), d.t(), Map.of(), true, profondeur + 1, a.ouvertePar, pour, roles);
        } else if (!silencieux) {
            nouvelles.forEach(etape -> demander(a, etape, enr, etape.approbateurs, DEMANDE));
        }
    }

    private static int premiereEnAttente(Approbation a) {
        for (int i = 0; i < a.etapes.size(); i++) {
            if (Approbation.Etape.EN_ATTENTE.equals(a.etapes.get(i).statut)) {
                return i;
            }
        }
        return -1;
    }

    /**
     * Ouvre une étape : passée si sa condition ne tient pas, ou faute d'approbateur quand le circuit le permet. Une
     * étape passée à son ouverture l'est à l'instant où elle est devenue attendue (historique : {@code openedAt}).
     */
    private void ouvrir(Approbation a, Circuit circuit, int i, Vue vue, List<Approbation.Etape> nouvelles, Session session) {
        Workflows.Etape definition = circuit.etapes().get(i);
        Approbation.Etape etape = a.etapes.get(i);
        if (definition.quand() != null && !Valeurs.estVrai(moteur.evaluer(definition.quand(), vue, Session.SYSTEME, null))) {
            passer(a, i, session);
            return;
        }
        Designation designation = designer(circuit, definition.approbateur(), a, vue);
        // Une étape vidée par excludeApprovers attend un autre approbateur : la passer ferait valider sans accord (décision 5).
        if (designation.logins().isEmpty() && circuit.passerSansApprobateur() && !designation.videParExclusion()) {
            passer(a, i, session);
            return;
        }
        etape.statut = Approbation.Etape.OUVERTE;
        etape.approbateurs = new ArrayList<>(designation.logins());
        etape.ouverteLe = moteur.instant();
        nouvelles.add(etape);
    }

    private void passer(Approbation a, int i, Session session) {
        a.etapes.get(i).statut = Approbation.Etape.PASSEE;
        historique.etape(session, a, i, Approbation.Etape.PASSEE, moteur.instant(), null, List.of());
    }

    /** Accord d'un approbateur : son étape est approuvée (en parallèle, toutes les siennes), puis le circuit avance. */
    private void approuver(Session session, Entite e, Map<String, Object> enr, Workflow w, Transition t, Map<String, Object> valeurs) {
        Approbation a = approbations.ouvertes((String) enr.get(Magasin.ID), true).stream().filter(x -> x.transition.equals(t.id())).findFirst()
                .orElseThrow(() -> Magasin.conflit("circuit clos entre-temps : " + enr.get(Magasin.ID))); // rejoué, l'acte dit l'état où est la fiche
        Map<Integer, String> decidees = etapesDecidees(session, a);
        if (decidees.isEmpty()) {
            // Décidée par quelqu'un d'autre entre le contrôle des droits et le verrou du circuit.
            throw interditeA(e, enr, t);
        }
        Map<Integer, List<String>> roles = rolesDesDecisions(session, a, decidees);
        decidees.forEach((i, pour) -> {
            Approbation.Etape etape = a.etapes.get(i);
            etape.statut = Approbation.Etape.APPROUVEE;
            etape.par = session.login();
            etape.pour = pour;
            etape.le = moteur.instant();
        });
        approbations.enregistrer(a);
        if (!valeurs.isEmpty()) {
            Map<String, Object> courant = moteur.ecriture().ecrireParLeProcessus(session, e, enr, valeurs);
            moteur.journal().modification(e, enr, courant, session, Journal.Acte.transition(t.id(), t.libelle(), null, remplaceDans(decidees),
                    roles.values().stream().flatMap(List::stream).toList()));
            actions.pendant((String) enr.get(Magasin.ID), null, () -> evenements.cycleDeVie(e.ref(), "updated", enr, courant, session));
        }
        // Historique : chaque étape approuvée, avec les valeurs de l'accord (attributs exigés, lus sur l'enregistrement).
        decidees.forEach((i, pour) -> historique.etape(session, a, i, Approbation.Etape.APPROUVEE, a.etapes.get(i).ouverteLe, pour, roles.get(i)));
        avancer(a.id, session, false, 0, remplaceDans(decidees), roles.values().stream().flatMap(List::stream).toList());
    }

    /**
     * Ferme les circuits ouverts d'un enregistrement (suppression, sortie de l'état).
     *
     * @param statut     issue imposée, ou {@code null} : franchie, la transition du circuit est approuvée ; sa
     *                   transition de refus, rejetée ; toute autre, annulée
     * @param transition transition franchie, ou {@code null}
     * @param suppression la session de qui supprime l'enregistrement, ou {@code null} : l'historique dit alors
     *                    {@code closedBy} « deleted », à son nom
     * @param rolesDeSuppression rôles qui lui permettent de supprimer
     */
    void fermerCircuits(String id, String statut, String transition, Session session, Session suppression, List<String> rolesDeSuppression) {
        String login = login(session);
        for (Approbation a : approbations.ouvertes(id, true)) {
            Circuit circuit = definition(a).circuit();
            String issue = statut != null ? statut
                    : a.transition.equals(transition) ? Approbation.Etape.APPROUVEE
                    : transition != null && transition.equals(circuit.refus()) ? Approbation.Etape.REJETEE : Approbation.Etape.ANNULEE;
            String maintenant = moteur.instant();
            a.statut = issue;
            a.closePar = login;
            a.closeLe = maintenant;
            List<Integer> decidees = new ArrayList<>(); // étapes passées ou rejetées à la clôture, pour l'historique
            List<String> ouvertesLe = new ArrayList<>();
            Map<Integer, String> refusees = issue.equals(Approbation.Etape.REJETEE) ? etapesDecidees(session, a) : Map.of();
            Map<Integer, List<String>> rolesDesRefus = rolesDesDecisions(session, a, refusees);
            for (int i = 0; i < a.etapes.size(); i++) {
                Approbation.Etape s = a.etapes.get(i);
                if (!s.enCours()) {
                    continue;
                }
                if (issue.equals(Approbation.Etape.APPROUVEE)) {
                    decidees.add(i);
                    ouvertesLe.add(s.ouverteLe);
                    s.statut = Approbation.Etape.PASSEE;
                } else if (refusees.containsKey(i)) {
                    decidees.add(i);
                    ouvertesLe.add(s.ouverteLe);
                    s.statut = Approbation.Etape.REJETEE;
                    s.par = login;
                    s.pour = refusees.get(i);
                    s.le = maintenant;
                } else {
                    s.statut = Approbation.Etape.ANNULEE;
                }
            }
            approbations.enregistrer(a);
            // Historique : les étapes décidées à la clôture (refus, étapes passées), puis la clôture et ce qui l'a faite.
            for (int k = 0; k < decidees.size(); k++) {
                Approbation.Etape s = a.etapes.get(decidees.get(k));
                historique.etape(session, a, decidees.get(k), s.statut, ouvertesLe.get(k), s.pour, rolesDesRefus.getOrDefault(decidees.get(k), List.of()));
            }
            historique.cloture(suppression != null ? suppression : session, a, issue, suppression != null ? Historique.SUPPRESSION : transition, rolesDeSuppression);
        }
    }

    // ---------------------------------------------------------------- transitions

    /** Personne que l'utilisateur remplace en refusant par la transition {@code t} un circuit ouvert de l'enregistrement, ou {@code null}. */
    private String remplaceEnRefusant(Session session, Workflow w, Transition t, String id) {
        if (session.systeme() || w.circuits().values().stream().noneMatch(c -> c.remplacants() != null && t.id().equals(c.refus()))) {
            return null;
        }
        return approbations.ouvertes(id, false).stream().filter(a -> w.circuits().containsKey(a.circuit) && t.id().equals(w.circuits().get(a.circuit).refus()))
                .findFirst().map(a -> remplaceDans(etapesDecidees(session, a))).orElse(null);
    }

    /** Change l'état de l'enregistrement, exécute les actions de la transaction et ouvre les circuits du nouvel état. */
    private void franchir(Session session, Entite e, Map<String, Object> enr, Workflow w, Transition t, Map<String, Object> valeurs,
            boolean parApprobation, int profondeur, String auteur, String pour, List<String> roles) {
        if (profondeur > MAX_TRANSITIONS_AUTOMATIQUES) {
            throw new IllegalStateException("workflow « " + w.id() + " » : les transitions s'enchaînent sans fin");
        }
        String id = (String) enr.get(Magasin.ID);
        // Refus en remplacement (transition de refus d'un circuit ouvert) : la transition porte aussi le nom remplacé (D11).
        String enRemplacement = parApprobation ? pour : remplaceEnRefusant(session, w, t, id);
        Map<String, Object> changements = new LinkedHashMap<>(valeurs);
        changements.put(w.champEtat(), t.vers());
        Map<String, Object> courant = moteur.ecriture().ecrireParLeProcessus(session, e, enr, changements);
        // Historique : la transition (avec ses attributs exigés, dont le motif d'un refus), puis la clôture des circuits.
        historique.transition(session, e, w, t, (String) enr.get(w.champEtat()), courant, enRemplacement, roles);
        fermerCircuits(id, null, t.id(), session, null, List.of());
        for (Map<String, Object> action : t.aLaFin()) {
            if (action.get("set") instanceof Map<?, ?> set) {
                Object valeur = moteur.evaluer(Expression.de(set.get("value")), moteur.vue(e, courant, session), session, null);
                Map<String, Object> champ = new LinkedHashMap<>();
                champ.put((String) set.get("field"), valeur);
                courant = moteur.ecriture().ecrireParLeProcessus(session, e, courant, moteur.ecriture().normaliserCalculee(e, champ, session, id));
            } else if (action.get("notify") instanceof Map<?, ?> notify) {
                Vue vue = moteur.vue(e, courant, session);
                for (String login : notifications.destinataires(notify.get("to"), vue, session)) {
                    notifications.notifier(login, (String) notify.get("template"), vue, e.ref(), id, Map.of());
                }
            } else if (action.get("emit") instanceof String || action.get("run") instanceof String) {
                // Une action, ou un abonné en tout ou rien, qui change cette fiche le fait ici même : le changement est de la transition.
                AtomicReference<Map<String, Object>> fiche = new AtomicReference<>(courant);
                actions.pendant(id, recus -> fiche.set(moteur.ecriture().ecrireParLeProcessus(session, e, fiche.get(), recus)), () -> {
                    if (action.get("emit") instanceof String evenement) {
                        evenements.emettreDepuis(evenement, e, fiche.get(), session);
                    } else {
                        actions.lancer((String) action.get("run"), e.ref(), id, session);
                    }
                });
                courant = fiche.get();
            } else if (action.get("assign") instanceof String nom) {
                // Référence séquentielle (docs/execution.md, « Références séquentielles ») : un numéro si l'attribut est
                // vide ; un numéro déjà attribué est gardé (un refus suivi d'une nouvelle soumission le garde).
                String numero = moteur.attribuer(e, courant, nom);
                if (numero != null) {
                    Map<String, Object> champ = new LinkedHashMap<>();
                    champ.put(nom, numero);
                    courant = moteur.ecriture().ecrireParLeProcessus(session, e, courant, champ);
                }
            } else if (action.get("produce") instanceof Map<?, ?> produce) {
                // Document figé (docs/execution.md, « Documents ») : produit dans la transaction, après les actions qui le
                // précèdent, attaché à l'attribut attachTo ; un échec de rendu fait échouer la transition.
                @SuppressWarnings("unchecked")
                Map<String, Object> p = (Map<String, Object>) produce;
                Map<String, Object> champ = new LinkedHashMap<>();
                champ.put((String) p.get("attachTo"), documents.produire(e, courant, p));
                courant = moteur.ecriture().ecrireParLeProcessus(session, e, courant, champ);
            }
        }
        // Cloisonnement (section 6) : une transition ordinaire ne sort pas l'enregistrement de la portée des rôles qui la
        // permettent (son set, ou ses valeurs, changent sa structure). Le système et les approbateurs ne changent pas.
        if (!session.systeme() && !parApprobation && moteur.avecCloisonnement()) {
            Map<String, Object> apres = courant;
            List<Acces.RoleSur> permettent = moteur.rolesSur(session, e.ref()).stream()
                    .filter(r -> t.roles().isEmpty() ? r.droits().modifier() : t.roles().contains(r.role())).toList();
            if (!permettent.isEmpty() && permettent.stream().noneMatch(r -> moteur.couvre(session, r.role(), e, apres))) {
                throw Probleme.interdit("cet enregistrement sortirait de votre périmètre");
            }
        }
        // Journal des modifications : les valeurs saisies ou posées par la transition ; l'historique dit déjà l'état.
        moteur.journal().modification(e, enr, courant, session, Journal.Acte.transition(t.id(), t.libelle(), w.champEtat(), enRemplacement, roles));
        Map<String, Object> ecrit = courant;
        actions.pendant(id, null, () -> evenements.cycleDeVie(e.ref(), "updated", enr, ecrit, session));
        // L'auteur de la demande est celui qui fait entrer l'enregistrement dans l'état par une transition
        // ordinaire. Un accord d'approbation ne fait pas de l'approbateur l'auteur : le circuit suivant garde
        // l'auteur du circuit qui vient d'aboutir, qui reste écarté de ses approbateurs.
        ouvrirCircuits(e.ref(), id, parApprobation ? Session.SYSTEME : session, false, profondeur, parApprobation, auteur);
    }

    /**
     * Déclenche une transition ({@code POST …/transitions/{transition}}, corps {@code { values, _version }}),
     * dans la transaction en cours. Contrôles, dans l'ordre : enregistrement visible, transition connue,
     * état de départ, droit de déclencher, version, garde, attributs exigés. Une transition soumise à
     * approbation enregistre l'accord de l'approbateur ; l'état ne change qu'au dernier accord.
     */
    void declencher(Session session, String ref, String id, String idTransition, Map<String, Object> corps) {
        Entite e = moteur.entite(ref);
        if (login(session) != null && remplacements.aEteNomme(login(session))) {
            // Deux gestes simultanés d'un remplaçant se suivent (une seule décision par tour), et l'arrêt de son remplacement
            // attend la fin de sa décision ou l'empêche.
            approbations.ouvertes(id, true);
            remplacements.verrouiller(login(session));
        }
        Lecture.Visible visible = moteur.lecture().visible(session, e, id);
        Map<String, Object> enr = visible.enr();
        List<Approbation> ouvertes = approbations.ouvertes(id, false);
        TransitionDe td = workflows.transition(ref, idTransition, ouvertes);
        if (td == null) {
            throw Probleme.introuvable("« " + idTransition + " » n'est pas une transition de « " + e.nom() + " »");
        }
        Workflow w = td.workflow();
        Transition t = td.transition();
        if (!t.depuis().contains(enr.get(w.champEtat()))) {
            // L'état n'est nommé que pour qui lit l'attribut d'état (même motif que _allowed.unavailable).
            boolean lisible = session.systeme() || visible.acces().niveau(w.champEtat()) != NiveauAcces.NONE;
            throw new Probleme(409, "transition-not-available", "« " + t.libelle() + " » n'est pas possible dans l'état "
                    + (lisible ? "« " + libelleEtat(e, w, enr) + " »" : "actuel"));
        }
        List<Approbation> enCours = session.systeme() ? List.of() : ouvertes;
        if (!autorise(session, w, t, visible.acces(), enCours)) {
            throw interditeA(e, enr, t);
        }
        if (corps.containsKey(Magasin.VERSION) && e.comportements().verrouOptimiste()
                && !Json.ecrire(corps.get(Magasin.VERSION)).equals(Json.ecrire(enr.get(Magasin.VERSION)))) {
            throw new Probleme(409, "conflict", "cet enregistrement a été modifié entre-temps : rechargez-le");
        }
        Probleme refus = garde(session, e, enr, t);
        if (refus != null) {
            throw refus;
        }
        Map<String, Object> valeurs = moteur.ecriture().normaliser(e, corps.get("values") == null ? Map.of() : corps.get("values"), session,
                (String) enr.get(Magasin.ID));
        for (String nom : valeurs.keySet()) {
            if (!t.exige().contains(nom)) {
                throw Probleme.mauvaiseRequete("« " + nom + " » n'est pas attendu par la transition « " + t.libelle() + " »");
            }
        }
        List<Map<String, Object>> manquants = new ArrayList<>();
        for (String nom : t.exige()) {
            Object valeur = valeurs.containsKey(nom) ? valeurs.get(nom) : enr.get(nom);
            if (vide(valeur)) {
                Membre m = e.membre(nom);
                manquants.add(Probleme.erreur(nom, "required", "« " + (m != null ? m.libelle() : nom) + " » est obligatoire pour « " + t.libelle() + " »"));
            }
        }
        if (!manquants.isEmpty()) {
            throw Probleme.invalide(manquants);
        }
        // Le système franchit une transition soumise à approbation sans attendre les approbateurs.
        if (t.circuit() != null && !session.systeme()) {
            approuver(session, e, enr, w, t, valeurs);
        } else {
            franchir(session, e, enr, w, t, valeurs, false, 0, null, null, rolesExerces(session, w, t, visible.acces(), enCours));
        }
    }

    private Probleme interditeA(Entite e, Map<String, Object> enr, Transition t) {
        return new Probleme(403, "transition-forbidden", "vous ne pouvez pas déclencher « " + t.libelle() + " » sur « " + moteur.affichage(e, enr) + " »");
    }

    /** La transition appartient-elle à un workflow de l'entité ? */
    boolean estTransition(String ref, String idTransition) {
        return workflows.transition(ref, idTransition) != null;
    }

    /**
     * Permissions d'un enregistrement neuf, à l'état initial ({@code _allowed} de {@code GET …/defaults}) :
     * transitions qui partent de l'état initial de leur workflow, sans approbation (un circuit ne s'ouvre
     * que sur un enregistrement qui existe), que les rôles de l'utilisateur permettent (un des rôles de la
     * transition parmi ceux qu'il a sur l'entité, ou à défaut le droit de modifier l'entité). Les gardes ne
     * sont pas évaluées. Pour chacune des autres, dans l'ordre des workflows : {@code state} ou
     * {@code forbidden} (portage de {@code transitionsALaCreation} de la référence).
     */
    Map<String, Object> transitionsALaCreation(Session session, String ref) {
        List<String> possibles = new ArrayList<>();
        Map<String, Object> indisponibles = new LinkedHashMap<>();
        List<Workflow> deLEntite = workflows.de(ref);
        if (!deLEntite.isEmpty()) {
            Entite e = moteur.modele().entite(ref);
            List<Acces.RoleSur> roles = session.systeme() ? List.of() : moteur.rolesSur(session, ref);
            for (Workflow w : deLEntite) {
                boolean lisible = session.systeme() || moteur.niveauEntite(session, ref, w.champEtat()) != NiveauAcces.NONE;
                for (Transition t : w.transitions()) {
                    if (t.systeme() && !session.systeme()) {
                        continue; // réservée au système : absente de _allowed
                    }
                    if (!t.depuis().contains(w.initial())) {
                        Map<String, Object> motif = new LinkedHashMap<>();
                        motif.put("code", "state");
                        motif.put("message", lisible ? "Impossible dans l'état « " + libelleEtat(e, w, Map.of(w.champEtat(), String.valueOf(w.initial()))) + " »"
                                : "Impossible dans l'état actuel");
                        indisponibles.putIfAbsent(t.id(), motif);
                        continue;
                    }
                    boolean permise = session.systeme() || (t.circuit() == null && (!t.roles().isEmpty()
                            ? roles.stream().anyMatch(r -> t.roles().contains(r.role()))
                            : roles.stream().anyMatch(r -> r.droits().modifier())));
                    if (permise) {
                        possibles.add(t.id());
                    } else {
                        Map<String, Object> motif = new LinkedHashMap<>();
                        motif.put("code", "forbidden");
                        motif.put("message", "Vous ne pouvez pas déclencher « " + t.libelle() + " »");
                        indisponibles.putIfAbsent(t.id(), motif);
                    }
                }
            }
        }
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("transitions", possibles);
        sortie.put("unavailable", indisponibles);
        return sortie;
    }

    /**
     * Transition déclenchée sur un enregistrement qui vient d'être créé, dans la transaction de la création
     * ({@code POST …?transition=t}, docs/contrat-api.md, « Création suivie d'une transition ») : état de
     * départ ({@code 409}), puis transition à approbation refusée ({@code 403} : son circuit ne peut pas
     * s'ouvrir sur un enregistrement qui n'existait pas), puis les contrôles et les effets de
     * {@link #declencher}. Les événements ne sont pas livrés ici : la création les livre après la transaction.
     */
    void declencherALaCreation(Session session, String ref, Map<String, Object> enr, String idTransition) {
        TransitionDe td = workflows.transition(ref, idTransition);
        Entite e = moteur.entite(ref);
        if (td == null) {
            throw Probleme.mauvaiseRequete("« " + idTransition + " » n'est pas une transition de « " + e.nom() + " »");
        }
        Transition t = td.transition();
        if (!t.depuis().contains(enr.get(td.workflow().champEtat()))) {
            throw new Probleme(409, "transition-not-available", "« " + t.libelle() + " » n'est pas possible à la création");
        }
        if (t.circuit() != null && !session.systeme()) {
            throw new Probleme(403, "transition-forbidden", "« " + t.libelle() + " » est soumise à approbation : elle ne se déclenche pas à la création");
        }
        declencher(session, ref, (String) enr.get(Magasin.ID), idTransition, Map.of());
    }

    private String libelleEtat(Entite e, Workflow w, Map<String, Object> enr) {
        Object etat = enr.get(w.champEtat());
        Membre m = e.membre(w.champEtat());
        Enumeration enumeration = m == null || m.enumeration() == null ? null : moteur.modele().enumerations().get(m.enumeration());
        if (enumeration != null) {
            for (Enumeration.Valeur valeur : enumeration.valeurs()) {
                if (valeur.code().equals(etat)) {
                    return valeur.libelle();
                }
            }
        }
        return String.valueOf(etat);
    }

    private static boolean vide(Object valeur) {
        return valeur == null || "".equals(valeur) || (valeur instanceof List<?> liste && liste.isEmpty());
    }

    // ---------------------------------------------------------------- échéances

    /** Identifiants des circuits ouverts, dans l'ordre d'ouverture : chacun se traite à part ({@link #echeance}). */
    List<String> circuitsOuverts() {
        return approbations.identifiantsOuverts();
    }

    /**
     * Traite les échéances d'un circuit, dans la transaction en cours : relances ({@code remind}) à chaque délai
     * écoulé, escalade ({@code escalate}) au premier, et nouvelle recherche d'approbateurs pour une étape qui n'en
     * avait trouvé aucun. Un circuit clos depuis, ou qu'une autre transaction tient, est laissé (au passage suivant).
     */
    void echeance(String id) {
        Approbation a = approbations.ouverteSansAttente(id);
        if (a == null) {
            return;
        }
        long maintenant = moteur.maintenant().toEpochMilli();
        Entite e = moteur.modele().entite(a.entite);
        Map<String, Object> enr = moteur.magasin().lire(e, a.enregistrement);
        if (enr == null || Boolean.TRUE.equals(enr.get(Magasin.SUPPRIME))) {
            return;
        }
        Circuit circuit = definition(a).circuit();
        Vue vue = moteur.vue(e, enr, Session.SYSTEME);
        boolean change = false;
        for (int i = 0; i < a.etapes.size(); i++) {
            Approbation.Etape etape = a.etapes.get(i);
            if (!Approbation.Etape.OUVERTE.equals(etape.statut)) {
                continue;
            }
            Workflows.Etape def = circuit.etapes().get(i);
            if (etape.approbateurs.isEmpty()) {
                List<String> trouves = designer(circuit, def.approbateur(), a, vue).logins();
                if (!trouves.isEmpty()) {
                    etape.approbateurs = new ArrayList<>(trouves);
                    change = true;
                    demander(a, etape, enr, trouves, DEMANDE);
                }
                continue;
            }
            Long delai = Temps.dureeEnMs(def.delai());
            if (delai == null || delai == 0) {
                continue;
            }
            long ecoulees = Math.floorDiv(maintenant - Instant.parse(etape.ouverteLe).toEpochMilli(), delai);
            if ("remind".equals(def.aEcheance())) {
                while (etape.relances < ecoulees) {
                    etape.relances++;
                    change = true;
                    demander(a, etape, enr, etape.approbateurs, RELANCE);
                }
            } else if ("escalate".equals(def.aEcheance()) && ecoulees >= 1 && !etape.escaladee) {
                // L'escalade ajoute des approbateurs : ceux de départ peuvent toujours décider.
                Set<String> deja = new LinkedHashSet<>(etape.approbateurs);
                List<String> ajoutes = designer(circuit, def.escaladeVers(), a, vue).logins().stream().filter(login -> !deja.contains(login)).toList();
                etape.escaladee = true;
                etape.approbateurs.addAll(ajoutes);
                change = true;
                demander(a, etape, enr, ajoutes, DEMANDE);
            }
        }
        if (change) {
            approbations.enregistrer(a);
        }
    }
}
