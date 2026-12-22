package defar.socle.processus;

import static defar.socle.donnees.Nommage.citer;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Nommage;
import defar.socle.expressions.Temps;
import defar.socle.json.Json;
import defar.socle.modele.RoleModule;
import defar.socle.moteur.Lecture;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Probleme;
import defar.socle.moteur.Session;

/**
 * Remplacement d'un approbateur absent (docs/conception-remplacements.md ; docs/execution.md, « Remplacements ») :
 * portage de {@code src/execution/remplacements.js}, mêmes réponses, mêmes refus, mêmes messages.
 *
 * <p>Une ligne de {@code defar_remplacement} : une personne est remplacée par une autre du jour {@code du} au jour
 * {@code au} compris, dans le fuseau de l'application, pour tous les modules ({@code modules} vide) ou pour ceux qu'elle
 * cite. La ligne ne se modifie ni ne se supprime : on l'arrête. Rien n'en est recopié dans les circuits :
 * {@link MoteurDeWorkflow} demande ici, à chaque requête, qui remplace qui (décision D3).
 *
 * <p>Les lignes en cours sont lues une fois par transaction. Une décision verrouille celles qui désignent son auteur
 * ({@link #verrouiller}) : un arrêt simultané attend qu'elle soit écrite, ou l'empêche.
 */
final class Remplacements {

    static final String CAPACITE = "delegation/1";
    /** Durée maximale : la fin est au plus 366 jours après le début (décision D6). */
    private static final int JOURS_MAX = 366;
    /** Recherche d'une personne : lettres exigées et nombre de résultats rendus. */
    private static final int LETTRES_MIN = 2;
    private static final int CANDIDATS_MAX = 20;

    private static final String TABLE = citer(Nommage.TABLE_REMPLACEMENTS);
    private static final String COLONNES = "\"id\", \"rang\", \"absent\", \"remplacant\", \"du\", \"au\", \"modules\", \"cree_par\", \"cree_le\", "
            + "\"arrete_par\", \"arrete_le\", \"annonce\"";
    private static final String EN_COURS = "\"arrete_le\" IS NULL AND \"du\" <= CAST(? AS date) AND \"au\" >= CAST(? AS date)";
    /** Clé de la lecture des lignes en cours dans la transaction. */
    private static final Object ACTIFS = new Object();
    private static final Pattern MARQUES = Pattern.compile("\\p{M}");
    private static final List<String> CHAMPS = List.of("absent", "replacement", "from", "to", "modules");

    private final Moteur moteur;
    private final Notifications notifications;
    private final JdbcTemplate jdbc;
    private final boolean presents;
    /** Circuits qui admettent un remplaçant : module → rôle exigé de chacun ({@code null} : tout utilisateur), dans l'ordre du modèle. */
    private final Map<String, List<String>> admis;
    private MoteurDeWorkflow workflow;

    /** Remplacement enregistré ; {@code modules} vaut {@code null} pour tous les modules. */
    private record Ligne(String id, String absent, String remplacant, String du, String au, List<String> modules, String creePar, String creeLe,
            String arretePar, String arreteLe, boolean annonce) {

        boolean vise(String module) {
            return modules == null || modules.contains(module);
        }

        boolean chevauche(Ligne autre) {
            return du.compareTo(autre.au) <= 0 && autre.du.compareTo(au) <= 0
                    && (modules == null || autre.modules == null || modules.stream().anyMatch(autre.modules::contains));
        }
    }

    Remplacements(Moteur moteur, Workflows workflows, Notifications notifications) {
        this.moteur = moteur;
        this.notifications = notifications;
        this.jdbc = moteur.magasin().jdbc();
        this.presents = moteur.modele().capacites().contains(CAPACITE);
        this.admis = workflows.remplacantsAdmis();
    }

    void brancher(MoteurDeWorkflow workflow) {
        this.workflow = workflow;
    }

    /** Un circuit du modèle admet-il un remplaçant (routes, clé de {@code /api/meta/app}, chemins de l'OpenAPI) ? */
    boolean presents() {
        return presents;
    }

    /** Modules pour lesquels la session déclare et arrête les remplacements d'autrui (rubrique {@code replacements} d'un rôle). */
    private List<String> modulesGeres(Session session) {
        Set<String> geres = new LinkedHashSet<>();
        for (String role : session.roles()) {
            RoleModule r = moteur.modele().rolesDeModule().get(role);
            if (r != null && r.remplacements()) {
                geres.add(r.module());
            }
        }
        return admis.keySet().stream().filter(geres::contains).toList();
    }

    /** Clé {@code replacements} de {@code /api/meta/app} : modules où un remplacement a un effet, et ceux que l'utilisateur gère. */
    Map<String, Object> meta(Session session) {
        List<Map<String, Object>> modules = new ArrayList<>();
        for (String nom : admis.keySet()) {
            Map<String, Object> definition = moteur.modele().modules().get(nom);
            Map<String, Object> module = new LinkedHashMap<>();
            module.put("name", nom);
            module.put("label", definition == null || definition.get("label") == null ? nom : definition.get("label"));
            modules.add(module);
        }
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("modules", modules);
        sortie.put("managed", modulesGeres(session));
        return sortie;
    }

    // ---------------------------------------------------------------- qui remplace qui

    private List<Ligne> lire(String suite, Object... parametres) {
        return jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " " + suite, (ligne, n) -> ligne(ligne), parametres);
    }

    /** Remplacements en cours aujourd'hui, dans l'ordre des déclarations. */
    private List<Ligne> actifs() {
        if (!presents) {
            return List.of();
        }
        return moteur.magasin().constante(ACTIFS, () -> lire("WHERE " + EN_COURS + " ORDER BY \"rang\"", moteur.aujourdhui(), moteur.aujourdhui()));
    }

    /** Remplaçants d'une personne aujourd'hui, pour les circuits d'un module, dans l'ordre des déclarations. */
    List<String> remplacantsDe(String absent, String module) {
        return actifs().stream().filter(x -> x.absent().equals(absent) && x.vise(module)).map(Ligne::remplacant).distinct().toList();
    }

    /** Personnes que cet utilisateur remplace aujourd'hui, tous modules confondus. */
    List<String> absentsDe(String login) {
        return actifs().stream().filter(x -> x.remplacant().equals(login)).map(Ligne::absent).distinct().toList();
    }

    /**
     * Cet utilisateur a-t-il été nommé remplaçant un jour ? Sinon, aucune décision n'a pu être prise par lui à la place
     * d'autrui. Lu même si le modèle n'admet plus de remplaçant : qui a décidé une demande la lit encore (D10).
     */
    boolean aEteNomme(String login) {
        return moteur.magasin().constante("remplacant/" + login, () -> Boolean.TRUE.equals(
                jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM " + TABLE + " WHERE \"remplacant\" = ?)", Boolean.class, login)));
    }

    /**
     * Avant une décision : relit les remplacements en cours qui nomment cet utilisateur, et les garde en l'état jusqu'à la
     * fin de la transaction. Un arrêt déjà écrit est vu ; un arrêt qui arrive ensuite attend la décision.
     */
    void verrouiller(String login) {
        if (presents) {
            moteur.magasin().oublierConstante(ACTIFS);
            lire("WHERE \"remplacant\" = ? AND " + EN_COURS + " ORDER BY \"rang\" FOR SHARE", login, moteur.aujourdhui(), moteur.aujourdhui());
        }
    }

    // ---------------------------------------------------------------- lecture

    private String statut(Ligne x) {
        if (x.arreteLe() != null) {
            return "stopped";
        }
        if (moteur.aujourdhui().compareTo(x.du()) < 0) {
            return "upcoming";
        }
        return moteur.aujourdhui().compareTo(x.au()) <= 0 ? "active" : "ended";
    }

    private boolean ouvert(Ligne x) {
        return List.of("active", "upcoming").contains(statut(x));
    }

    /** La session gère-t-elle un module que vise la ligne ? */
    private boolean gere(Session session, Ligne x) {
        return modulesGeres(session).stream().anyMatch(x::vise);
    }

    private static boolean concerne(Session session, Ligne x) {
        return x.absent().equals(session.login()) || x.remplacant().equals(session.login());
    }

    /** Remplacements qui ne sont ni arrêtés ni terminés, dont la personne absente est l'une de celles-ci. */
    private List<Ligne> ouvertsDe(List<String> absents) {
        return absents.isEmpty() ? List.of() : lire("WHERE \"arrete_le\" IS NULL AND \"au\" >= CAST(? AS date) AND \"absent\" = ANY (?)",
                moteur.aujourdhui(), absents.toArray(String[]::new));
    }

    private List<Map<String, Object>> presenter(Session session, List<Ligne> lignes) {
        List<Ligne> duRemplacant = ouvertsDe(lignes.stream().filter(this::ouvert).map(Ligne::remplacant).distinct().toList());
        List<Map<String, Object>> sortie = new ArrayList<>();
        for (Ligne x : lignes) {
            boolean ouvert = ouvert(x);
            Map<String, Object> servi = new LinkedHashMap<>();
            servi.put("id", x.id());
            servi.put("absent", nommer(x.absent()));
            servi.put("replacement", nommer(x.remplacant()));
            servi.put("from", x.du());
            servi.put("to", x.au());
            servi.put("modules", x.modules());
            servi.put("status", statut(x));
            // Le remplaçant est lui-même remplacé sur une partie de la période : il n'y a pas de chaîne (décision D7).
            servi.put("replacementAbsent", ouvert && duRemplacant.stream().anyMatch(y -> y.absent().equals(x.remplacant()) && x.chevauche(y)));
            servi.put("createdBy", nommer(x.creePar()));
            servi.put("createdAt", x.creeLe());
            if (x.arreteLe() != null) {
                servi.put("stoppedBy", nommer(x.arretePar()));
                servi.put("stoppedAt", x.arreteLe());
            }
            servi.put("canStop", ouvert && (concerne(session, x) || gere(session, x)));
            sortie.add(servi);
        }
        return sortie;
    }

    private Map<String, Object> nommer(String login) {
        Map<String, Object> personne = new LinkedHashMap<>();
        personne.put("login", login);
        personne.put("label", moteur.nomDe(login));
        return personne;
    }

    /**
     * {@code GET /api/replacements} : ceux de la personne, donnés et reçus ; {@code scope=managed} : ceux qui touchent les
     * modules qu'elle gère. Les plus récents d'abord : par date de début, puis par ordre de déclaration.
     */
    Map<String, Object> lister(Session session, Map<String, String> requete) {
        String portee = requete.get("scope");
        if (portee != null && !"managed".equals(portee)) {
            throw Probleme.mauvaiseRequete("scope admis : managed");
        }
        List<String> geres = modulesGeres(session);
        if (portee != null && geres.isEmpty()) {
            throw Probleme.interdit("vous ne gérez les remplacements d'aucun module");
        }
        String condition = portee != null ? "WHERE (\"modules\" IS NULL OR jsonb_exists_any(\"modules\", ?))" : "WHERE (\"absent\" = ? OR \"remplacant\" = ?)";
        List<Object> parametres = new ArrayList<>(portee != null ? List.of((Object) geres.toArray(String[]::new)) : Arrays.asList(session.login(), session.login()));
        Integer total = jdbc.queryForObject("SELECT count(*) FROM " + TABLE + " " + condition, Integer.class, parametres.toArray());
        int taille = Math.min(Math.max(Lecture.nombre(requete.get("size"), 20), 1), 200);
        int page = Math.max(Lecture.nombre(requete.get("page"), 1), 1);
        parametres.add(taille);
        parametres.add((long) (page - 1) * taille);
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("items", presenter(session, lire(condition + " ORDER BY \"du\" DESC, \"rang\" DESC LIMIT ? OFFSET ?", parametres.toArray())));
        sortie.put("page", page);
        sortie.put("size", taille);
        sortie.put("total", total == null ? 0 : total);
        return sortie;
    }

    /** Le remplaçant aurait-il un effet : l'un des modules a-t-il un circuit qui l'admet (tout utilisateur, ou le rôle exigé) ? */
    private boolean admisQuelquePart(String login, List<String> modules) {
        List<String> exiges = new ArrayList<>();
        admis.forEach((module, roles) -> {
            if (modules == null || modules.contains(module)) {
                exiges.addAll(roles);
            }
        });
        if (exiges.contains(null)) {
            return true;
        }
        Session session = exiges.isEmpty() ? null : moteur.sessionConnue(login);
        return session != null && exiges.stream().anyMatch(session.roles()::contains);
    }

    /** Texte comparé sans accents ni majuscules. */
    private static String simplifier(String texte) {
        return texte == null ? "" : MARQUES.matcher(Normalizer.normalize(texte, Normalizer.Form.NFD)).replaceAll("").toLowerCase(Locale.ROOT);
    }

    /**
     * {@code GET /api/replacements/candidates?q=} : personnes de l'annuaire dont le nom ou l'identifiant contient le texte
     * cherché, nom et identifiant seulement. Celles qu'aucun circuit des modules visés n'admettrait n'y sont pas.
     * {@code role=absent} (réservé au gestionnaire) : la personne à remplacer, donc tout l'annuaire.
     */
    Map<String, Object> candidats(Session session, Map<String, String> requete) {
        String role = requete.getOrDefault("role", "replacement");
        if (!List.of("replacement", "absent").contains(role)) {
            throw Probleme.mauvaiseRequete("role admis : replacement ou absent");
        }
        boolean absent = "absent".equals(role);
        if (absent && modulesGeres(session).isEmpty()) {
            throw Probleme.interdit("vous ne gérez les remplacements d'aucun module");
        }
        String visees = requete.get("modules");
        List<String> modules = visees == null || visees.isEmpty() ? null : Arrays.stream(visees.split(",")).map(String::strip).filter(m -> !m.isEmpty()).toList();
        String cherche = simplifier(requete.get("q")).strip();
        List<Map<String, Object>> items = new ArrayList<>();
        if (cherche.length() >= LETTRES_MIN) {
            moteur.nomsDesPersonnes().entrySet().stream()
                    .filter(p -> simplifier(p.getValue()).contains(cherche) || simplifier(p.getKey()).contains(cherche))
                    .sorted(Comparator.comparing((Map.Entry<String, String> p) -> simplifier(p.getValue())).thenComparing(Map.Entry::getKey))
                    .filter(p -> absent || !p.getKey().equals(session.login()) && admisQuelquePart(p.getKey(), modules))
                    .limit(CANDIDATS_MAX).forEach(p -> {
                        Map<String, Object> personne = new LinkedHashMap<>();
                        personne.put("login", p.getKey());
                        personne.put("label", p.getValue());
                        items.add(personne);
                    });
        }
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("items", items);
        return sortie;
    }

    // ---------------------------------------------------------------- déclaration et arrêt

    /** Erreurs de la période (décision D6), dans l'ordre des champs. */
    private List<Map<String, Object>> erreursDePeriode(Object du, Object au) {
        List<Map<String, Object>> erreurs = new ArrayList<>();
        LocalDate debut = dateLue(erreurs, "from", du, "la date de début");
        LocalDate fin = dateLue(erreurs, "to", au, "la date de fin");
        if (debut == null || fin == null) {
            return erreurs;
        }
        if (((String) du).compareTo(moteur.aujourdhui()) < 0) {
            erreurs.add(Probleme.erreur("from", "notInPast", "un remplacement commence aujourd'hui ou plus tard"));
        }
        if (fin.isBefore(debut)) {
            erreurs.add(Probleme.erreur("to", "after", "la fin ne peut pas précéder le début"));
        } else if (ChronoUnit.DAYS.between(debut, fin) > JOURS_MAX) {
            erreurs.add(Probleme.erreur("to", "max", "un remplacement dure au plus " + JOURS_MAX + " jours"));
        }
        return erreurs;
    }

    private static LocalDate dateLue(List<Map<String, Object>> erreurs, String champ, Object valeur, String nom) {
        if (valeur == null || "".equals(valeur)) {
            erreurs.add(Probleme.erreur(champ, "required", nom + " est obligatoire"));
            return null;
        }
        LocalDate lue = valeur instanceof String ? Temps.lireDate(valeur) : null;
        if (lue == null) {
            erreurs.add(Probleme.erreur(champ, "format", nom + " s'écrit AAAA-MM-JJ"));
        }
        return lue;
    }

    /** Modules demandés : {@code null} pour tous ; refusés s'ils ne sont pas une liste non vide de noms. */
    private static List<String> modulesDemandes(Object recus) {
        if (recus == null) {
            return null;
        }
        if (!(recus instanceof List<?> liste) || liste.isEmpty() || !liste.stream().allMatch(String.class::isInstance)) {
            throw Probleme.mauvaiseRequete("modules : liste non vide de noms de modules");
        }
        return liste.stream().map(String.class::cast).toList();
    }

    /**
     * {@code POST /api/replacements} {@code { absent?, replacement, from, to, modules? }} : la personne nomme son
     * remplaçant ; {@code absent}, réservé au gestionnaire, le nomme pour une autre, dans les seuls modules qu'il gère et
     * jamais à son propre profit (décision D5).
     */
    Map<String, Object> declarer(Session session, Object recu) {
        if (!(recu instanceof Map<?, ?> corps)) {
            throw Probleme.mauvaiseRequete("le corps de la requête est un objet JSON");
        }
        for (Object nom : corps.keySet()) {
            if (!CHAMPS.contains(nom)) {
                throw Probleme.mauvaiseRequete("« " + nom + " » n'est pas attendu par un remplacement");
            }
        }
        Object absent = corps.get("absent") == null ? session.login() : corps.get("absent");
        boolean pourAutrui = !absent.equals(session.login());
        List<String> geres = modulesGeres(session);
        if (pourAutrui && geres.isEmpty()) {
            throw Probleme.interdit("vous ne pouvez nommer un remplaçant que pour vous-même");
        }
        List<String> demandes = modulesDemandes(corps.get("modules"));
        if (pourAutrui && demandes != null && demandes.stream().anyMatch(m -> admis.containsKey(m) && !geres.contains(m))) {
            throw Probleme.interdit("vous ne gérez pas les remplacements de tous ces modules");
        }
        List<String> inconnus = demandes == null ? List.of() : demandes.stream().filter(m -> !admis.containsKey(m)).toList();
        List<String> modules = demandes != null ? admis.keySet().stream().filter(demandes::contains).toList() : pourAutrui ? geres : null;

        List<Map<String, Object>> erreurs = new ArrayList<>();
        if (!connue(absent)) {
            erreurs.add(Probleme.erreur("absent", "reference", "cette personne n'est pas connue de l'application"));
        }
        Object remplacant = corps.get("replacement");
        if (remplacant == null || "".equals(remplacant)) {
            erreurs.add(Probleme.erreur("replacement", "required", "le remplaçant est obligatoire"));
        } else if (!connue(remplacant)) {
            erreurs.add(Probleme.erreur("replacement", "reference", "cette personne n'est pas connue de l'application"));
        } else if (remplacant.equals(absent)) {
            erreurs.add(Probleme.erreur("replacement", "self", "une personne ne se remplace pas elle-même"));
        } else if (pourAutrui && remplacant.equals(session.login())) {
            erreurs.add(Probleme.erreur("replacement", "self", "vous ne pouvez pas vous nommer vous-même remplaçant d'une autre personne"));
        }
        if (!inconnus.isEmpty()) {
            erreurs.add(Probleme.erreur("modules", "reference", "aucun circuit n'admet de remplaçant dans : " + String.join(", ", inconnus)));
        }
        erreurs.addAll(erreursDePeriode(corps.get("from"), corps.get("to")));
        if (!erreurs.isEmpty()) {
            throw Probleme.invalide(erreurs);
        }
        Ligne x = new Ligne(Identifiants.nouveau(), (String) absent, (String) remplacant, (String) corps.get("from"), (String) corps.get("to"), modules,
                session.login(), moteur.instant(), null, null, false);
        if (!admisQuelquePart(x.remplacant(), modules)) {
            throw Probleme.invalide(List.of(Probleme.erreur("replacement", "noEffect", "aucun circuit n'admet cette personne comme remplaçant : il lui manque le rôle exigé")));
        }
        // Deux déclarations simultanées pour la même personne se suivent : la seconde voit la première.
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))", (org.springframework.jdbc.core.RowCallbackHandler) ligne -> {
        }, Nommage.TABLE_REMPLACEMENTS, x.absent());
        if (ouvertsDe(List.of(x.absent())).stream().anyMatch(y -> y.remplacant().equals(x.remplacant()) && x.chevauche(y))) {
            throw Probleme.invalide(List.of(Probleme.erreur("replacement", "unique", "cette personne est déjà nommée sur une période qui chevauche celle-ci")));
        }
        jdbc.update("INSERT INTO " + TABLE + " (\"id\", \"absent\", \"remplacant\", \"du\", \"au\", \"modules\", \"cree_par\", \"cree_le\")"
                + " VALUES (?, ?, ?, CAST(? AS date), CAST(? AS date), CAST(? AS jsonb), ?, ?)", Identifiants.uuid(x.id()), x.absent(), x.remplacant(), x.du(), x.au(),
                modules == null ? null : Json.ecrire(modules), x.creePar(), instant(x.creeLe()));
        moteur.magasin().oublierConstante(ACTIFS);
        boolean commence = "active".equals(statut(x));
        // Le remplaçant qui commence aujourd'hui n'est prévenu qu'une fois, par replacement-started.
        if (pourAutrui) {
            prevenirDuGeste(x, session, "Déclaré", commence ? List.of(x.absent()) : List.of(x.absent(), x.remplacant()));
        }
        if (commence) {
            annoncer(x);
        }
        return presenter(session, List.of(x)).get(0);
    }

    private boolean connue(Object login) {
        return login instanceof String texte && moteur.sessionConnue(texte) != null;
    }

    /** {@code POST /api/replacements/{id}/stop} : la personne absente, son remplaçant ou un gestionnaire d'un module visé y met fin. */
    Map<String, Object> arreter(Session session, String id) {
        Ligne x = Identifiants.uuid(id) == null ? null : lire("WHERE \"id\" = ? FOR UPDATE", Identifiants.uuid(id)).stream().findFirst().orElse(null);
        if (x == null || !(concerne(session, x) || gere(session, x))) {
            throw Probleme.introuvable("remplacement inconnu");
        }
        if (!ouvert(x)) {
            throw new Probleme(409, "conflict", "ce remplacement est déjà terminé");
        }
        Ligne arrete = new Ligne(x.id(), x.absent(), x.remplacant(), x.du(), x.au(), x.modules(), x.creePar(), x.creeLe(), session.login(), moteur.instant(), x.annonce());
        jdbc.update("UPDATE " + TABLE + " SET \"arrete_par\" = ?, \"arrete_le\" = ? WHERE \"id\" = ?", arrete.arretePar(), instant(arrete.arreteLe()), Identifiants.uuid(id));
        moteur.magasin().oublierConstante(ACTIFS);
        prevenirDuGeste(arrete, session, "Arrêté", List.of(x.absent(), x.remplacant()));
        return presenter(session, List.of(arrete)).get(0);
    }

    // ---------------------------------------------------------------- notifications (décision D12)

    private Map<String, Object> variables(Ligne x) {
        Map<String, Object> variables = new LinkedHashMap<>();
        variables.put("_absent", moteur.nomDe(x.absent()));
        variables.put("_replacement", moteur.nomDe(x.remplacant()));
        variables.put("_from", x.du());
        variables.put("_to", x.au());
        return variables;
    }

    /** {@code replacement-changed} : aux personnes concernées par un geste, sauf à qui l'a fait. */
    private void prevenirDuGeste(Ligne x, Session session, String geste, List<String> logins) {
        Map<String, Object> variables = variables(x);
        variables.put("_change", geste);
        variables.put("_by", moteur.nomDe(session.login()));
        logins.stream().filter(login -> !login.equals(session.login()))
                .forEach(login -> notifications.notifier(login, "replacement-changed", Map.of(), null, null, variables));
    }

    /** {@code replacement-started} : au remplaçant, une seule fois, le premier jour ; dit combien de demandes l'attendent déjà. */
    private void annoncer(Ligne x) {
        Session session = moteur.sessionConnue(x.remplacant());
        long attendues = session == null ? 0 : workflow.taches(session).stream()
                .filter(t -> t.get("onBehalfOf") instanceof Map<?, ?> pour && x.absent().equals(pour.get("login"))).count();
        jdbc.update("UPDATE " + TABLE + " SET \"annonce\" = true WHERE \"id\" = ?", Identifiants.uuid(x.id()));
        Map<String, Object> variables = variables(x);
        variables.put("_pending", attendues);
        notifications.notifier(x.remplacant(), "replacement-started", Map.of(), null, null, variables);
    }

    /** Remplacements entrés dans leur période et pas encore annoncés ; chacun s'annonce à part ({@link #annoncerLeDebut}). */
    List<String> debutsAAnnoncer() {
        return !presents ? List.of() : lire("WHERE NOT \"annonce\" AND " + EN_COURS + " ORDER BY \"rang\"", moteur.aujourdhui(), moteur.aujourdhui())
                .stream().map(Ligne::id).toList();
    }

    /** Annonce un début, dans la transaction en cours ; laissé si une autre instance le tient ou l'a annoncé. */
    void annoncerLeDebut(String id) {
        lire("WHERE \"id\" = ? AND NOT \"annonce\" AND \"arrete_le\" IS NULL FOR UPDATE SKIP LOCKED", Identifiants.uuid(id)).forEach(this::annoncer);
    }

    // ---------------------------------------------------------------- lignes

    private static OffsetDateTime instant(String iso) {
        return Temps.lireInstant(iso, ZoneOffset.UTC).atOffset(ZoneOffset.UTC);
    }

    private static String iso(ResultSet ligne, String colonne) throws SQLException {
        OffsetDateTime instant = ligne.getObject(colonne, OffsetDateTime.class);
        return instant == null ? null : Temps.iso(instant.toInstant());
    }

    private static Ligne ligne(ResultSet r) throws SQLException {
        String modules = r.getString("modules");
        return new Ligne(r.getString("id"), r.getString("absent"), r.getString("remplacant"), Objects.toString(r.getObject("du", LocalDate.class)),
                Objects.toString(r.getObject("au", LocalDate.class)), modules == null ? null : Workflows.textes(Json.lire(modules)), r.getString("cree_par"),
                iso(r, "cree_le"), r.getString("arrete_par"), iso(r, "arrete_le"), r.getBoolean("annonce"));
    }
}
