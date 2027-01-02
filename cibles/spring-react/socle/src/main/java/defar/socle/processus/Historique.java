package defar.socle.processus;

import static defar.socle.donnees.Nommage.citer;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Jointures;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.expressions.Temps;
import defar.socle.json.Json;
import defar.socle.modele.Entite;
import defar.socle.modele.Enumeration;
import defar.socle.modele.Membre;
import defar.socle.modele.NiveauAcces;
import defar.socle.modele.RoleModule;
import defar.socle.modele.SorteRelation;
import defar.socle.modele.SourceDesEtapes;
import defar.socle.moteur.Acces;
import defar.socle.moteur.Journal;
import defar.socle.moteur.Lecture;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Probleme;
import defar.socle.moteur.Session;
import defar.socle.processus.Workflows.Circuit;
import defar.socle.processus.Workflows.Transition;
import defar.socle.processus.Workflows.TransitionDe;
import defar.socle.processus.Workflows.Workflow;

/**
 * Historique des actes du cycle de vie (chantier 18 ; docs/execution.md, « Historique » ; portage de
 * {@code src/execution/historique.js}) : un journal en ajout seul, table {@code defar_historique}, par
 * enregistrement de toute entité qui a un cycle de vie. Création, transitions franchies, décisions d'étape et
 * clôtures de circuit y sont écrites <b>dans la transaction de l'acte</b> (annulées avec lui), avec la personne
 * (login et nom) et les libellés figés au moment de l'acte. Rien n'est écrit pendant un chargement de données.
 * Le journal n'est jamais purgé.
 *
 * <p>Colonnes : {@code sorte} ({@code created}, {@code transition}, {@code step}, {@code closed}),
 * {@code instant}, {@code par} et {@code par_libelle} (vide et « Système » pour le système), {@code transition}
 * (la transition franchie ; pour une clôture, ce qui l'a faite : une transition ou {@code deleted} ; pour une étape,
 * la transition du circuit, jamais servie, qui ne sert qu'à ordonner les valeurs d'un accord dans l'ordre de ses
 * {@code requires} : un nom de circuit ne désigne pas une seule transition, deux transitions pouvant partager un
 * circuit ; vide pour une étape reconstituée, qui n'a pas de valeurs),
 * {@code circuit}, {@code circuit_ouvert} (le {@code run}), {@code etape} (nom), {@code etape_rang} (à partir
 * de 1), {@code issue}, {@code etat_depart}, {@code etat_arrivee}, {@code etape_ouverte_le}, {@code libelles}
 * (libellés figés), {@code valeurs} (attributs exigés, tels qu'enregistrés), {@code source} ({@code engine}, ou
 * {@code reconstitue} pour une entrée reconstituée par la migration de la version 6 des tables du système).
 */
final class Historique {

    /** Taille de page par défaut et maximale de {@code GET …/{id}/_history} (docs/contrat-api.md, « Historique »). */
    static final int TAILLE_PAR_DEFAUT = 50;
    static final int TAILLE_MAXIMALE = 200;

    static final String CREATION = "created";
    static final String TRANSITION = "transition";
    static final String ETAPE = "step";
    static final String CLOTURE = "closed";
    /** Déplacement d'un état retiré par une mise à jour ; écrit par la migration ({@code EtatsDeplaces}), jamais par le moteur. */
    static final String DEPLACEMENT = "migrated";
    /** Sortes admises par le paramètre {@code kind} de la lecture, dans l'ordre du contrat. */
    static final List<String> SORTES = List.of(CREATION, TRANSITION, ETAPE, CLOTURE, DEPLACEMENT);
    /** Personne remplacée : clé servie, et clé gardée dans {@code libelles}. */
    private static final String POUR = "onBehalfOf";
    /** Rôles au titre desquels la personne a agi : clé servie, et clé gardée dans {@code libelles}. */
    private static final String ROLES = "roles";
    /** Ce qui a clos les circuits d'un enregistrement supprimé. */
    static final String SUPPRESSION = "deleted";

    private static final String TABLE = citer(Nommage.TABLE_HISTORIQUE);
    private static final String COLONNES = "\"id\", \"entite\", \"enregistrement\", \"sorte\", \"instant\", \"par\", \"par_libelle\", \"transition\", "
            + "\"circuit\", \"circuit_ouvert\", \"etape\", \"etape_rang\", \"issue\", \"etat_depart\", \"etat_arrivee\", \"etape_ouverte_le\", "
            + "\"libelles\", \"valeurs\", \"source\"";

    private final Moteur moteur;
    private final Workflows workflows;
    private final JdbcTemplate jdbc;

    Historique(Moteur moteur, Workflows workflows, JdbcTemplate jdbc) {
        this.moteur = moteur;
        this.workflows = workflows;
        this.jdbc = jdbc;
    }

    /** L'entité a-t-elle un cycle de vie (au moins un workflow) ? */
    boolean aUnCycleDeVie(String ref) {
        return !workflows.de(ref).isEmpty();
    }

    // ---------------------------------------------------------------- écriture

    /** Entrée à écrire : la sorte et ses champs propres ; l'instant, la personne et la source sont ajoutés à l'écriture. */
    private static final class Entree {
        final String sorte;
        String transition;
        String circuit;
        String run;
        String etape;
        Integer rang;
        String issue;
        String depart;
        String arrivee;
        String ouverteLe;
        final Map<String, Object> libelles = new LinkedHashMap<>();
        Map<String, Object> valeurs;

        Entree(String sorte) {
            this.sorte = sorte;
        }
    }

    /**
     * Ajoute une entrée au journal de l'enregistrement, dans la transaction en cours. Rien n'est écrit pendant un
     * chargement de données, ni pour une entité sans cycle de vie.
     */
    private void consigner(String ref, String id, Session session, Entree entree) {
        consigner(ref, id, session, entree, "engine");
    }

    private void consigner(String ref, String id, Session session, Entree entree, String source) {
        if (moteur.chargementEnCours() || !aUnCycleDeVie(ref)) {
            return;
        }
        boolean systeme = session.systeme() || session.login() == null;
        String par = systeme ? null : session.login();
        String libelle = systeme ? "Système" : moteur.nomDe(session.login());
        jdbc.update("INSERT INTO " + TABLE + " (" + COLONNES + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?)",
                Identifiants.uuid(Identifiants.nouveau()), ref, Identifiants.uuid(id), entree.sorte, instant(moteur.instant()), par,
                libelle == null ? "" : libelle, entree.transition, entree.circuit, Identifiants.uuid(entree.run), entree.etape, entree.rang, entree.issue,
                entree.depart, entree.arrivee, instant(entree.ouverteLe), Json.ecrire(entree.libelles),
                entree.valeurs == null ? null : Json.ecrire(entree.valeurs), source);
    }

    /**
     * Rôles au titre desquels la personne a agi (docs/conception-journal-probant.md, J7), figés avec leur libellé et
     * rangés par nom ; rien pour le système, ni si aucun rôle n'a permis l'acte (désignation par nom ou par règle).
     */
    private void figerLesRoles(Entree entree, Session session, Collection<String> roles) {
        if (session.systeme() || roles.isEmpty()) {
            return;
        }
        List<Map<String, Object>> figes = new ArrayList<>();
        for (String nom : new TreeSet<>(roles)) {
            RoleModule role = moteur.modele().rolesDeModule().get(nom);
            Map<String, Object> fige = new LinkedHashMap<>();
            fige.put("name", nom);
            fige.put("label", role == null || role.libelle() == null ? nom : role.libelle());
            figes.add(fige);
        }
        entree.libelles.put(ROLES, figes);
    }

    /** Rôles de l'entrée, dans l'ordre des clés du contrat ({@code jsonb} ne le garde pas). */
    private static void servirLesRoles(Map<String, Object> sortie, Ligne l) {
        if (l.libelles().get(ROLES) instanceof List<?> roles) {
            sortie.put(ROLES, roles.stream().map(x -> {
                Map<?, ?> role = (Map<?, ?>) x;
                Map<String, Object> servi = new LinkedHashMap<>();
                servi.put("name", role.get("name"));
                servi.put("label", role.get("label"));
                return servi;
            }).toList());
        }
    }

    /** Auteur d'une création ou d'une transition : faite par une action métier, elle la nomme et va à qui l'a lancée. */
    private Session auteur(Session session, Entree entree) {
        Journal.ActeDAction acte = moteur.journal().parUneAction(session);
        if (acte == null) {
            return session;
        }
        acte.tracer(entree.libelles);
        return acte.qui();
    }

    /** Action métier qui a fait l'acte, sur une création ou une transition. */
    private static void servirLAction(Map<String, Object> sortie, Ligne l) {
        for (String cle : List.of("action", "actionLabel")) {
            if (l.libelles().get(cle) != null) {
                sortie.put(cle, l.libelles().get(cle));
            }
        }
    }

    /** Création d'un enregistrement, par une personne ou le système ; {@code roles} : ceux qui la lui permettent. */
    void creation(String ref, String id, Session session, List<String> roles) {
        Entree entree = new Entree(CREATION);
        figerLesRoles(entree, session, roles);
        consigner(ref, id, auteur(session, entree), entree);
    }

    /**
     * Création par une reprise de données (docs/conception-reprise.md, section 8) : source {@code import}, reprise,
     * son libellé, le lot ({@code run}) et, pour une entité à cycle de vie, l'état écrit et son libellé. Reprise,
     * libellé et lot sont gardés dans {@code libelles}, l'état dans {@code etat_arrivee}.
     */
    void reprise(String ref, String id, Session session, String reprise, String libelle, String lot, List<String> roles) {
        Entree entree = new Entree(CREATION);
        figerLesRoles(entree, session, roles);
        Entite e = moteur.modele().entite(ref);
        List<Workflow> ws = workflows.de(ref);
        entree.libelles.put("import", reprise);
        entree.libelles.put("importLabel", libelle);
        entree.libelles.put("run", lot);
        if (!ws.isEmpty()) {
            Workflow w = ws.get(0);
            Map<String, Object> enr = moteur.magasin().lire(e, id);
            Object etat = enr == null ? null : enr.get(w.champEtat());
            entree.arrivee = etat instanceof String code ? code : null;
            entree.libelles.put("toLabel", entree.arrivee == null ? null : libelleEtat(e, w, entree.arrivee));
        }
        consigner(ref, id, session, entree, "import");
    }

    /** Nombre d'entrées par enregistrement d'une entité (identifiant → nombre), en une requête. */
    Map<String, Integer> nombresDEntrees(String ref) {
        Map<String, Integer> n = new java.util.HashMap<>();
        jdbc.query("SELECT \"enregistrement\", count(*) AS n FROM " + TABLE + " WHERE \"entite\" = ? GROUP BY \"enregistrement\"",
                (org.springframework.jdbc.core.RowCallbackHandler) r -> n.put(r.getString("enregistrement"), r.getInt("n")), ref);
        return n;
    }

    /** Transition franchie (y compris par le dernier accord ou par le système) : états, libellés, attributs exigés. */
    void transition(Session session, Entite e, Workflow w, Transition t, String depart, Map<String, Object> apres, String pour,
            Collection<String> roles) {
        Entree entree = new Entree(TRANSITION);
        entree.transition = t.id();
        entree.depart = depart;
        entree.arrivee = t.vers();
        entree.libelles.put("transitionLabel", t.libelle());
        entree.libelles.put("fromLabel", libelleEtat(e, w, depart));
        entree.libelles.put("toLabel", libelleEtat(e, w, t.vers()));
        remplacee(entree, pour);
        figerLesRoles(entree, session, roles);
        entree.valeurs = valeursExigees(t, apres);
        consigner(e.ref(), (String) apres.get(Magasin.ID), auteur(session, entree), entree);
    }

    /**
     * Décision d'une étape (rang {@code i} du circuit {@code a}) : {@code approved}, {@code rejected} ou {@code skipped}.
     * {@code ouverteLe} : instant où l'étape est devenue attendue. Une étape passée l'est par le système ; un accord
     * porte les attributs exigés de la transition du circuit, lus sur l'enregistrement. {@code pour} : la personne
     * remplacée par qui décide, ou {@code null}.
     */
    void etape(Session session, Approbation a, int i, String issue, String ouverteLe, String pour, Collection<String> roles) {
        TransitionDe td = workflows.transitionDe(a);
        Circuit circuit = td.workflow().circuits().get(a.circuit);
        Workflows.Etape def = circuit.etapes().get(i);
        Entree entree = new Entree(ETAPE);
        entree.circuit = circuit.id();
        entree.run = a.id;
        // Non servie pour une étape : elle ordonne les valeurs de l'accord (voir ordonner).
        entree.transition = a.transition;
        entree.etape = def.nom();
        entree.rang = i + 1;
        entree.issue = issue;
        entree.ouverteLe = ouverteLe;
        entree.libelles.put("circuitLabel", circuit.libelle());
        entree.libelles.put("stepLabel", def.libelle());
        remplacee(entree, pour);
        if (!Approbation.Etape.PASSEE.equals(issue)) {
            figerLesRoles(entree, session, roles);
        }
        if (Approbation.Etape.APPROUVEE.equals(issue)) {
            Map<String, Object> enr = moteur.magasin().lire(moteur.modele().entite(a.entite), a.enregistrement);
            entree.valeurs = enr == null ? null : valeursExigees(td.transition(), enr);
        }
        consigner(a.entite, a.enregistrement, Approbation.Etape.PASSEE.equals(issue) ? Session.SYSTEME : session, entree);
    }

    /** Personne remplacée par l'auteur d'une décision (docs/conception-remplacements.md, D11), figée avec son nom comme l'auteur. */
    private void remplacee(Entree entree, String login) {
        if (login != null) {
            Map<String, Object> personne = new LinkedHashMap<>();
            personne.put("login", login);
            personne.put("label", moteur.nomDe(login));
            entree.libelles.put(POUR, personne);
        }
    }

    private static void servirLaPersonneRemplacee(Map<String, Object> sortie, Ligne l) {
        if (l.libelles().get(POUR) != null) {
            sortie.put(POUR, l.libelles().get(POUR));
        }
    }

    /**
     * Clôture d'un circuit : {@code approved}, {@code rejected} ou {@code cancelled} ; {@code closedBy} : la transition, ou {@code deleted}.
     * {@code roles} : ceux de qui supprime l'enregistrement, seul acte sans entrée propre ; une transition porte déjà les siens.
     */
    void cloture(Session session, Approbation a, String issue, String closePar, List<String> roles) {
        Circuit circuit = workflows.transitionDe(a).workflow().circuits().get(a.circuit);
        Entree entree = new Entree(CLOTURE);
        entree.circuit = circuit.id();
        entree.run = a.id;
        entree.issue = issue;
        entree.transition = closePar;
        // Le libellé du circuit est figé ici aussi (décision 1) : une clôture n'a pas toujours d'entrée d'étape du même tour.
        entree.libelles.put("circuitLabel", circuit.libelle());
        figerLesRoles(entree, session, roles);
        consigner(a.entite, a.enregistrement, session, entree);
    }

    /** Valeurs de l'enregistrement pour les attributs exigés d'une transition, ou {@code null} s'il n'en exige aucun. */
    private static Map<String, Object> valeursExigees(Transition t, Map<String, Object> enr) {
        if (t.exige().isEmpty()) {
            return null;
        }
        Map<String, Object> valeurs = new LinkedHashMap<>();
        t.exige().forEach(nom -> valeurs.put(nom, enr.get(nom)));
        return valeurs;
    }

    /** Libellé d'un état (code d'énumération de l'attribut d'état), le code faute de libellé. */
    private String libelleEtat(Entite e, Workflow w, String code) {
        Membre m = e.membre(w.champEtat());
        Enumeration enumeration = m == null || m.enumeration() == null ? null : moteur.modele().enumerations().get(m.enumeration());
        if (enumeration != null) {
            for (Enumeration.Valeur valeur : enumeration.valeurs()) {
                if (valeur.code().equals(code)) {
                    return valeur.libelle();
                }
            }
        }
        return code;
    }

    // ---------------------------------------------------------------- lecture

    /** Ligne lue du journal. */
    private record Ligne(String sorte, String instant, String par, String parLibelle, String transition, String circuit, String run, String etape,
            Integer rang, String issue, String depart, String arrivee, String ouverteLe, Map<String, Object> libelles, Map<String, Object> valeurs,
            String source) {
    }

    private List<Ligne> lignes(String ref, String id) {
        if (Identifiants.uuid(id) == null) {
            return List.of();
        }
        return jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"enregistrement\" = ? AND \"entite\" = ? ORDER BY \"rang\"",
                (ligne, n) -> ligne(ligne), Identifiants.uuid(id), ref);
    }

    /**
     * Acte de l'historique lu par un document (sources {@code step} et {@code transition}, docs/execution.md,
     * « Documents ») : figé au moment de l'acte.
     *
     * @param instant    instant ISO
     * @param par        identifiant de connexion, ou {@code null} pour le système
     * @param parLibelle nom affiché de la personne au moment de l'acte
     * @param pourLibelle nom affiché de la personne remplacée, ou {@code null} si la décision a été prise en son propre nom
     * @param issue      issue d'une étape ({@code approved}, {@code rejected}, {@code skipped}), ou {@code null}
     */
    record Acte(String instant, String par, String parLibelle, String pourLibelle, String issue) {
    }

    /** Dernière entrée d'étape {@code etape} du tour {@code run} d'un circuit, ou {@code null} si l'étape n'y est pas décidée. */
    Acte derniereEtape(String ref, String id, String run, String etape) {
        if (Identifiants.uuid(id) == null || Identifiants.uuid(run) == null) {
            return null;
        }
        return premier(jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"enregistrement\" = ? AND \"entite\" = ? AND \"sorte\" = ? "
                + "AND \"circuit_ouvert\" = ? AND \"etape\" = ? ORDER BY \"rang\" DESC LIMIT 1", (ligne, n) -> ligne(ligne),
                Identifiants.uuid(id), ref, ETAPE, Identifiants.uuid(run), etape));
    }

    /** Dernière entrée de la transition {@code transition}, ou {@code null} si elle n'a jamais été franchie. */
    Acte derniereTransition(String ref, String id, String transition) {
        if (Identifiants.uuid(id) == null) {
            return null;
        }
        return premier(jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"enregistrement\" = ? AND \"entite\" = ? AND \"sorte\" = ? "
                + "AND \"transition\" = ? ORDER BY \"rang\" DESC LIMIT 1", (ligne, n) -> ligne(ligne), Identifiants.uuid(id), ref, TRANSITION, transition));
    }

    private static Acte premier(List<Ligne> lignes) {
        if (lignes.isEmpty()) {
            return null;
        }
        Ligne l = lignes.get(0);
        String pour = l.libelles().get(POUR) instanceof Map<?, ?> personne && personne.get("label") instanceof String nom ? nom : null;
        return new Acte(l.instant(), l.par(), l.parLibelle(), pour, l.issue());
    }

    /**
     * Journal servi à la session ({@code GET /api/data/{module}/{Entité}/{id}/_history}) : permis à qui lit
     * l'enregistrement, par la même règle que la fiche ({@link Lecture#visible} : 404, ou 403 sans aucun droit sur
     * l'entité), ancien approbateur et portée compris. Les valeurs sont filtrées par le niveau de lecture du
     * membre ; un enregistrement lié est servi comme le lien de la fiche ({@code { id, _display }}), même supprimé
     * depuis ; une plusieurs-plusieurs ne garde que ses cibles vivantes et visibles. Paginé (page à partir de 1,
     * {@code size} 50 par défaut, 200 au plus), le plus ancien d'abord sauf {@code order=desc} ; {@code kind} retient
     * certaines sortes, avant la pagination ; une valeur inconnue de l'un ou de l'autre est refusée (400) avant tout
     * contrôle d'accès. Les entrées {@code step} et {@code closed} portent le tour de leur circuit ({@code round}),
     * calculé à la lecture (docs/conception-suivi-contrat.md, E5 et E6).
     */
    Map<String, Object> lire(Session session, String ref, String id, String page, String taille, String ordre, String sortesLues) {
        Entite e = moteur.modele().entite(ref);
        if (!aUnCycleDeVie(ref)) {
            throw Probleme.introuvable("« " + e.nom() + " » n'a pas de cycle de vie, donc pas d'historique");
        }
        if (ordre != null && !"asc".equals(ordre) && !"desc".equals(ordre)) {
            throw Probleme.mauvaiseRequete("order admis : asc ou desc");
        }
        java.util.Set<String> sortes = null;
        if (sortesLues != null) {
            sortes = new java.util.HashSet<>();
            for (String x : sortesLues.split(",", -1)) {
                if (!x.trim().isEmpty()) {
                    sortes.add(x.trim());
                }
            }
            if (sortes.isEmpty() || !SORTES.containsAll(sortes)) {
                throw Probleme.mauvaiseRequete("kind admis : " + String.join(", ", SORTES) + ", séparés par des virgules");
            }
        }
        Lecture.Visible visible = moteur.lecture().visible(session, e, id);
        Acces acces = visible.acces();
        List<Map<String, Object>> toutes = new ArrayList<>();
        Map<String, Integer> tours = new Approbations(jdbc).tours(ref, id);
        for (Ligne ligne : lignes(ref, id)) {
            if (sortes != null && !sortes.contains(ligne.sorte())) {
                continue;
            }
            toutes.add(servir(e, ligne, tours, valeurs -> {
                Map<String, Object> sortie = new LinkedHashMap<>();
                valeurs.forEach((nom, v) -> {
                    Membre m = e.membre(nom);
                    if (m == null || m.cache() || acces.niveau(nom) == NiveauAcces.NONE) {
                        return;
                    }
                    sortie.put(nom, valeurServie(session, m, v, acces));
                });
                return sortie;
            }));
        }
        if ("desc".equals(ordre)) {
            java.util.Collections.reverse(toutes);
        }
        int size = Math.min(Math.max(Lecture.nombre(taille, TAILLE_PAR_DEFAUT), 1), TAILLE_MAXIMALE);
        int numero = Math.max(Lecture.nombre(page, 1), 1);
        long debut = Math.min((long) (numero - 1) * size, toutes.size());
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("items", toutes.subList((int) debut, (int) Math.min(debut + size, toutes.size())));
        sortie.put("page", numero);
        sortie.put("size", size);
        sortie.put("total", toutes.size());
        return sortie;
    }

    /** Valeur d'un membre telle que la fiche la sert : un lien {@code { id, _display }} pour une relation. */
    private Object valeurServie(Session session, Membre m, Object v, Acces acces) {
        if (!m.estRelation()) {
            return v;
        }
        Entite cible = moteur.modele().entite(m.cible());
        if (m.relation() != SorteRelation.MANY_TO_MANY) {
            Map<String, Object> enr = v == null ? null : moteur.magasin().lire(cible, identifiant(v));
            return enr == null ? null : lien(cible, enr, false);
        }
        // Plusieurs-plusieurs : cibles vivantes et visibles seulement (décision 9d du cloisonnement), comme dans la fiche.
        List<Object> liens = new ArrayList<>();
        for (Object x : v instanceof List<?> liste ? liste : List.of()) {
            Map<String, Object> enr = x == null ? null : moteur.magasin().lire(cible, identifiant(x));
            if (enr != null && !Boolean.TRUE.equals(enr.get(Magasin.SUPPRIME)) && moteur.cibleVisible(session, cible, enr, acces.roles())) {
                liens.add(lien(cible, enr, false));
            }
        }
        return liens;
    }

    /**
     * Journal observé à l'essai ({@code POST /api/essai/observer}, {@code history: true}), sans contrôle de droits :
     * toutes les entrées, même d'un enregistrement supprimé ; un enregistrement lié y figure comme
     * {@code { id, key, _display }}, comme dans {@code values}.
     */
    List<Map<String, Object>> observer(String ref, String id) {
        Entite e = moteur.modele().entite(ref);
        List<Map<String, Object>> sortie = new ArrayList<>();
        for (Ligne ligne : lignes(ref, id)) {
            sortie.add(servir(e, ligne, Map.of(), valeurs -> {
                Map<String, Object> lues = new LinkedHashMap<>();
                valeurs.forEach((nom, v) -> {
                    Membre m = e.membre(nom);
                    if (m == null || !m.estRelation()) {
                        lues.put(nom, v);
                        return;
                    }
                    Entite cible = moteur.modele().entite(m.cible());
                    if (m.relation() != SorteRelation.MANY_TO_MANY) {
                        Map<String, Object> enr = v == null ? null : moteur.magasin().lire(cible, identifiant(v));
                        lues.put(nom, enr == null ? null : lien(cible, enr, true));
                    } else {
                        List<Object> liens = new ArrayList<>();
                        for (Object x : v instanceof List<?> liste ? liste : List.of()) {
                            Map<String, Object> enr = x == null ? null : moteur.magasin().lire(cible, identifiant(x));
                            liens.add(enr == null ? null : lien(cible, enr, true));
                        }
                        lues.put(nom, liens);
                    }
                });
                return lues;
            }));
        }
        return sortie;
    }

    private static Object identifiant(Object v) {
        return v instanceof Map<?, ?> objet ? objet.get(Magasin.ID) : v;
    }

    private Map<String, Object> lien(Entite cible, Map<String, Object> enr, boolean avecCle) {
        Map<String, Object> lien = new LinkedHashMap<>();
        lien.put("id", enr.get(Magasin.ID));
        if (avecCle) {
            lien.put("key", cible.cle() == null ? null : enr.get(cible.cle()));
        }
        lien.put("_display", moteur.affichage(cible, enr));
        return lien;
    }

    /**
     * Forme servie d'une entrée (docs/contrat-api.md, « Historique ») : {@code kind}, ses champs propres, {@code values}
     * (mises en forme par {@code presenter}, omises s'il ne reste rien), puis {@code at}, {@code by}, {@code source}.
     */
    private Map<String, Object> servir(Entite e, Ligne l, Map<String, Integer> tours, java.util.function.Function<Map<String, Object>, Map<String, Object>> presenter) {
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("kind", l.sorte());
        switch (l.sorte()) {
            case TRANSITION -> {
                servirLAction(sortie, l);
                sortie.put("transition", l.transition());
                sortie.put("transitionLabel", l.libelles().get("transitionLabel"));
                sortie.put("from", l.depart());
                sortie.put("fromLabel", l.libelles().get("fromLabel"));
                sortie.put("to", l.arrivee());
                sortie.put("toLabel", l.libelles().get("toLabel"));
                servirLaPersonneRemplacee(sortie, l);
                servirLesRoles(sortie, l);
            }
            case DEPLACEMENT -> {
                sortie.put("from", l.depart());
                sortie.put("fromLabel", l.libelles().get("fromLabel"));
                sortie.put("to", l.arrivee());
                sortie.put("toLabel", l.libelles().get("toLabel"));
            }
            case ETAPE -> {
                sortie.put("circuit", l.circuit());
                sortie.put("circuitLabel", l.libelles().get("circuitLabel"));
                sortie.put("run", l.run());
                if (tours.containsKey(l.run())) {
                    sortie.put("round", tours.get(l.run()));
                }
                if (l.etape() != null) {
                    sortie.put("step", l.etape());
                }
                sortie.put("rank", l.rang());
                sortie.put("stepLabel", l.libelles().get("stepLabel"));
                sortie.put("openedAt", l.ouverteLe());
                sortie.put("outcome", l.issue());
                servirLaPersonneRemplacee(sortie, l);
                servirLesRoles(sortie, l);
            }
            case CLOTURE -> {
                sortie.put("circuit", l.circuit());
                sortie.put("circuitLabel", l.libelles().get("circuitLabel"));
                sortie.put("run", l.run());
                if (tours.containsKey(l.run())) {
                    sortie.put("round", tours.get(l.run()));
                }
                sortie.put("outcome", l.issue());
                if (l.transition() != null) {
                    sortie.put("closedBy", l.transition());
                }
                servirLesRoles(sortie, l);
            }
            default -> {
                // created : l'action qui l'a faite et ses rôles, sauf pour une création par une reprise (source import)
                if ("import".equals(l.source())) {
                    sortie.put("import", l.libelles().get("import"));
                    sortie.put("importLabel", l.libelles().get("importLabel"));
                    sortie.put("run", l.libelles().get("run"));
                    if (l.libelles().containsKey("toLabel")) {
                        sortie.put("to", l.arrivee());
                        sortie.put("toLabel", l.libelles().get("toLabel"));
                    }
                }
                servirLAction(sortie, l);
                servirLesRoles(sortie, l);
            }
        }
        if (l.valeurs() != null) {
            Map<String, Object> lues = presenter.apply(ordonner(e, l));
            if (!lues.isEmpty()) {
                sortie.put("values", lues);
            }
        }
        sortie.put("at", l.instant());
        Map<String, Object> par = new LinkedHashMap<>();
        par.put("login", l.par());
        par.put("label", l.parLibelle());
        sortie.put("by", par);
        sortie.put("source", l.source());
        return sortie;
    }

    /**
     * Valeurs d'une entrée dans l'ordre des attributs exigés de sa transition (pour un accord, celle du circuit,
     * gardée dans la colonne {@code transition}), comme la référence les écrit ; {@code jsonb} ne garde pas l'ordre
     * des clés. Les autres suivent. La recherche par le nom du circuit ne sert qu'aux lignes sans transition
     * (étapes reconstituées, qui n'ont pas de valeurs).
     */
    private Map<String, Object> ordonner(Entite e, Ligne l) {
        Transition t = null;
        if ((TRANSITION.equals(l.sorte()) || ETAPE.equals(l.sorte())) && l.transition() != null) {
            TransitionDe td = workflows.transition(e.ref(), l.transition());
            t = td == null ? null : td.transition();
        } else if (ETAPE.equals(l.sorte()) && l.circuit() != null) {
            for (Workflow w : workflows.de(e.ref())) {
                for (Transition candidate : w.transitions()) {
                    if (l.circuit().equals(candidate.circuit()) && t == null) {
                        t = candidate;
                    }
                }
            }
        }
        Map<String, Object> ordonnees = new LinkedHashMap<>();
        if (t != null) {
            t.exige().stream().filter(l.valeurs()::containsKey).forEach(nom -> ordonnees.put(nom, l.valeurs().get(nom)));
        }
        l.valeurs().forEach(ordonnees::putIfAbsent);
        return ordonnees;
    }

    // ---------------------------------------------------------------- étapes décidées (délais par étape)

    /**
     * Étapes décidées (accord ou refus) des circuits de l'entité : une ligne par décision, à joindre à l'enregistrement
     * (docs/execution.md, « Délais par étape »). Une étape passée n'a attendu personne et n'y est pas. Une étape nommée
     * porte son libellé d'aujourd'hui, les autres celui de l'historique ; le tour se compte sur les circuits ouverts de
     * même nom. {@code null} pour une entité sans circuit.
     */
    Jointures.Elements etapesDecidees(String ref) {
        List<Circuit> circuits = workflows.de(ref).stream().flatMap(w -> w.circuits().values().stream()).toList();
        if (circuits.isEmpty()) {
            return null;
        }
        StringBuilder etapes = new StringBuilder();
        StringBuilder noms = new StringBuilder();
        Set<String> vus = new HashSet<>();
        for (Circuit c : circuits) {
            if (!vus.add(c.id())) {
                continue;
            }
            if (c.libelle() != null) {
                noms.append(" WHEN h.\"circuit\" = ").append(litteral(c.id())).append(" THEN ").append(litteral(c.libelle()));
            }
            c.etapes().stream().filter(e -> e.nom() != null && e.libelle() != null).forEach(e -> etapes.append(" WHEN h.\"circuit\" = ").append(litteral(c.id()))
                    .append(" AND h.\"etape\" = ").append(litteral(e.nom())).append(" THEN ").append(litteral(e.libelle())));
        }
        String sql = "SELECT h.\"enregistrement\", h.\"rang\", "
                + selon(etapes, "h.\"libelles\" ->> 'stepLabel'") + " AS \"step\", "
                + selon(noms, "COALESCE(h.\"libelles\" ->> 'circuitLabel', h.\"circuit\")") + " AS \"circuit\", "
                + "CASE h.\"issue\" WHEN 'approved' THEN " + litteral(SourceDesEtapes.ACCORD) + " ELSE " + litteral(SourceDesEtapes.REFUS) + " END AS \"outcome\", "
                + "(SELECT t.\"tour\" FROM (SELECT a.\"id\", CAST(row_number() OVER (PARTITION BY a.\"workflow\", a.\"circuit\" ORDER BY a.\"rang\") AS integer) AS \"tour\" FROM "
                + citer(Nommage.TABLE_APPROBATIONS) + " a WHERE a.\"entite\" = h.\"entite\" AND a.\"enregistrement\" = h.\"enregistrement\") t WHERE t.\"id\" = h.\"circuit_ouvert\") AS \"round\", "
                + "h.\"etape_ouverte_le\" AS \"openedAt\", h.\"instant\" AS \"decidedAt\", "
                + "ROUND(CAST(EXTRACT(EPOCH FROM (h.\"instant\" - h.\"etape_ouverte_le\")) AS numeric) / 3600, 2) AS \"duration\" "
                + "FROM " + TABLE + " h WHERE h.\"entite\" = " + litteral(ref) + " AND h.\"sorte\" = '" + ETAPE + "' AND h.\"issue\" IN ('approved', 'rejected')";
        return new Jointures.Elements(sql, SourceDesEtapes.MEMBRES);
    }

    /** Les étapes décidées de ces enregistrements, par identifiant, dans l'ordre des décisions. */
    Map<String, List<Map<String, Object>>> lireLesEtapesDecidees(String ref, List<String> ids) {
        Map<String, List<Map<String, Object>>> lues = new LinkedHashMap<>();
        Jointures.Elements etapes = etapesDecidees(ref);
        if (etapes == null || ids.isEmpty()) {
            return lues;
        }
        jdbc.query("SELECT * FROM (" + etapes.sql() + ") e WHERE e.\"enregistrement\" = ANY (CAST(? AS uuid[])) ORDER BY e.\"rang\"",
                (org.springframework.jdbc.core.RowCallbackHandler) r -> {
                    Map<String, Object> etape = new LinkedHashMap<>();
                    for (String texte : List.of("step", "circuit", "outcome")) {
                        etape.put(texte, r.getString(texte));
                    }
                    etape.put("round", r.getBigDecimal("round"));
                    etape.put("openedAt", iso(r, "openedAt"));
                    etape.put("decidedAt", iso(r, "decidedAt"));
                    etape.put("duration", r.getBigDecimal("duration"));
                    lues.computeIfAbsent(r.getString("enregistrement"), id -> new ArrayList<>()).add(etape);
                }, Identifiants.tableau(ids));
        return lues;
    }

    private static String selon(StringBuilder cas, String sinon) {
        return cas.isEmpty() ? sinon : "CASE" + cas + " ELSE " + sinon + " END";
    }

    /** Texte du modèle (nom ou libellé) écrit dans la requête. */
    private static String litteral(String texte) {
        return "'" + texte.replace("'", "''") + "'";
    }

    private static OffsetDateTime instant(String iso) {
        return iso == null ? null : Temps.lireInstant(iso, ZoneOffset.UTC).atOffset(ZoneOffset.UTC);
    }

    private static String iso(ResultSet ligne, String colonne) throws SQLException {
        OffsetDateTime instant = ligne.getObject(colonne, OffsetDateTime.class);
        return instant == null ? null : Temps.iso(instant.toInstant());
    }

    private static Ligne ligne(ResultSet r) throws SQLException {
        Object rang = r.getObject("etape_rang");
        String valeurs = r.getString("valeurs");
        return new Ligne(r.getString("sorte"), iso(r, "instant"), r.getString("par"), r.getString("par_libelle"), r.getString("transition"),
                r.getString("circuit"), r.getString("circuit_ouvert"), r.getString("etape"), rang == null ? null : ((Number) rang).intValue(),
                r.getString("issue"), r.getString("etat_depart"), r.getString("etat_arrivee"), iso(r, "etape_ouverte_le"),
                Workflows.objet(Json.lire(r.getString("libelles"))), valeurs == null ? null : Workflows.objet(Json.lire(valeurs)), r.getString("source"));
    }
}
