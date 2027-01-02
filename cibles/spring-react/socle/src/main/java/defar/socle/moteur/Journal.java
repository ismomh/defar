package defar.socle.moteur;

import static defar.socle.donnees.Nommage.citer;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.BiPredicate;
import java.util.function.Supplier;

import org.slf4j.MDC;

import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.expressions.Temps;
import defar.socle.json.Json;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.NiveauAcces;
import defar.socle.modele.RoleModule;
import defar.socle.moteur.Acces.RoleSur;

/**
 * Journal des modifications (docs/conception-journal-probant.md, J1 à J6 et J9 ; docs/execution.md, « Journal des
 * modifications » ; portage de {@code src/execution/journal.js}) : table {@code defar_modification}, en ajout seul et
 * jamais purgée, pour les entités suivies ({@code behaviors.history}) et leurs compositions. Une entrée par écriture
 * acceptée, <b>dans la transaction de l'écriture</b> (annulée avec elle) : création, modification (les seuls attributs
 * changés, avant et après), suppression ; plus une entrée par export. La personne, ses rôles, les libellés et la clé
 * métier y sont figés. Rien n'est écrit pendant un chargement de données.
 *
 * <p>Colonnes : {@code sorte} ({@code created}, {@code updated}, {@code deleted}, {@code exported}), {@code contenants}
 * (enregistrements qui contiennent celui-ci, du plus proche au plus lointain, cherchés par un index),
 * {@code transition}, {@code valeurs} (liste ordonnée des valeurs changées), {@code contenu} (ce que l'acte a de propre,
 * figé), {@code source} et {@code requete} (référence de la requête, qui mène au journal technique).
 */
public final class Journal {

    /** Taille de page par défaut et maximale, celles de l'historique (docs/contrat-api.md). */
    private static final int TAILLE_PAR_DEFAUT = 50;
    private static final int TAILLE_MAXIMALE = 200;

    private static final String CREATION = "created";
    private static final String MODIFICATION = "updated";
    private static final String SUPPRESSION = "deleted";
    private static final String EXPORT = "exported";
    /** Sortes qu'un enregistrement sert, puis celles que sert la route de l'entité. */
    private static final List<String> SORTES = List.of(CREATION, MODIFICATION, SUPPRESSION);
    private static final List<String> SORTES_DE_L_ENTITE = List.of(SUPPRESSION, EXPORT);

    private static final String TABLE = citer(Nommage.TABLE_MODIFICATIONS);
    private static final String COLONNES = "\"id\", \"entite\", \"enregistrement\", \"sorte\", \"instant\", \"par\", \"par_libelle\", \"contenants\", "
            + "\"transition\", \"valeurs\", \"contenu\", \"source\", \"requete\"";
    /** Clés de {@code contenu} servies telles quelles, dans l'ordre du contrat ({@code jsonb} ne le garde pas). */
    private static final List<String> PROPRES = List.of("transitionLabel", "onBehalfOf", "roles", "screen", "screenLabel", "format", "lines", "filters", "search");
    private static final List<String> PROPRES_DE_LA_SOURCE = List.of("import", "importLabel", "run", "subscription", "action", "actionLabel");
    private static final String SYSTEME = "system";

    private final Moteur moteur;
    /** Entrées mises de côté : celles des enregistrements contenus, tant que leur parent n'a pas écrit la sienne. */
    private final ThreadLocal<List<Entree>> differees = new ThreadLocal<>();
    /** Abonnement dont la réaction est en cours : la source de ce que le système écrit. */
    private final ThreadLocal<String> reaction = new ThreadLocal<>();
    /** Action métier en cours : la source de ce que le système écrit, au nom de la personne dont le geste l'a lancée. */
    private final ThreadLocal<ActeDAction> action = new ThreadLocal<>();

    Journal(Moteur moteur) {
        this.moteur = moteur;
    }

    /** Le journal suit-il l'entité ({@code behaviors.history}, étendu à ses compositions par la résolution) ? */
    public boolean estSuivie(String ref) {
        Entite e = moteur.modele.entites().get(ref);
        return e != null && e.comportements().historique();
    }

    // ---------------------------------------------------------------- écriture

    /**
     * Circonstances d'une écriture.
     *
     * @param auteur     personne au nom de qui le système écrit un enregistrement contenu, ou {@code null}
     * @param roles      rôles qui permettent l'acte
     * @param transition transition qui change ces valeurs, ou {@code null}
     * @param libelle    libellé de cette transition
     * @param etat       attribut d'état qu'elle change : l'historique le dit déjà ; {@code null} si elle ne le change pas
     * @param pour       personne remplacée par qui décide, ou {@code null}
     * @param reprise    reprise de données qui écrit, ou {@code null}
     */
    public record Acte(Session auteur, Collection<String> roles, String transition, String libelle, String etat, String pour, LotDeReprise reprise) {

        public static Acte de(Session auteur, Collection<String> roles) {
            return new Acte(auteur, roles, null, null, null, null, null);
        }

        public static Acte transition(String id, String libelle, String etat, String pour, Collection<String> roles) {
            return new Acte(null, roles, id, libelle, etat, pour, null);
        }

        static Acte reprise(String id, String libelle, String lot, Collection<String> roles) {
            return new Acte(null, roles, null, null, null, null, new LotDeReprise(id, libelle, lot));
        }
    }

    /** Lot d'une reprise de données : la reprise, son libellé et le lot. */
    public record LotDeReprise(String id, String libelle, String lot) {
    }

    /**
     * Acte fait par une action métier en phrases (docs/conception-actions-metier.md, A11).
     *
     * @param ref     référence qualifiée de l'action
     * @param libelle son libellé
     * @param auteur  la personne dont le geste l'a lancée, ou {@code null} pour l'application
     */
    public record ActeDAction(String ref, String libelle, Session auteur) {

        /** Qui a agi : la personne, sinon le système. */
        public Session qui() {
            return auteur != null ? auteur : Session.SYSTEME;
        }

        /** Ce que l'historique et le journal disent de l'action. */
        public void tracer(Map<String, Object> contenu) {
            contenu.put("action", ref);
            contenu.put("actionLabel", libelle);
        }
    }

    private record Entree(String entite, String enregistrement, String sorte, String instant, String par, String parLibelle, List<Map<String, Object>> contenants,
            String transition, List<Map<String, Object>> valeurs, Map<String, Object> contenu, String source, String requete) {
    }

    public void creation(Entite e, Map<String, Object> enr, Session session, Acte acte) {
        consigner(e, CREATION, null, enr, session, acte);
    }

    /** Une modification qui ne change aucune valeur n'écrit rien. */
    public void modification(Entite e, Map<String, Object> avant, Map<String, Object> apres, Session session, Acte acte) {
        consigner(e, MODIFICATION, avant, apres, session, acte);
    }

    void suppression(Entite e, Map<String, Object> enr, Session session, Acte acte) {
        consigner(e, SUPPRESSION, enr, null, session, acte);
    }

    private void consigner(Entite e, String sorte, Map<String, Object> avant, Map<String, Object> apres, Session session, Acte acte) {
        if (moteur.chargementEnCours() || !e.comportements().historique()) {
            return;
        }
        List<Map<String, Object>> valeurs = null;
        if (sorte.equals(MODIFICATION)) {
            valeurs = differences(e, avant, apres, acte.etat());
            if (valeurs.isEmpty()) {
                return;
            }
        } else if (sorte.equals(SUPPRESSION) && !e.comportements().suppressionLogique()) {
            valeurs = differences(e, avant, null, null);
        }
        Map<String, Object> enr = apres != null ? apres : avant;
        ActeDAction parUneAction = parUneAction(session);
        Session qui = session.systeme() && acte.auteur() != null && !acte.auteur().systeme() ? acte.auteur() : parUneAction != null ? parUneAction.qui() : session;
        Map<String, Object> contenu = new LinkedHashMap<>();
        Membre cle = e.cle() == null ? null : e.membre(e.cle());
        contenu.put("key", cle == null || valeursTues(cle) ? null : enr.get(e.cle()));
        contenu.put("label", libelle(e, enr));
        if (acte.transition() != null) {
            contenu.put("transitionLabel", acte.libelle());
        }
        if (acte.pour() != null) {
            contenu.put("onBehalfOf", personne(acte.pour(), moteur.nomDe(acte.pour())));
        }
        figerLesRoles(contenu, qui, acte.roles());
        String source = "user";
        if (acte.reprise() != null) {
            source = "import";
            contenu.put("import", acte.reprise().id());
            contenu.put("importLabel", acte.reprise().libelle());
            contenu.put("run", acte.reprise().lot());
        } else if (parUneAction != null) {
            source = "action";
            parUneAction.tracer(contenu);
        } else if (qui.systeme()) {
            source = reaction.get() == null ? SYSTEME : "reaction";
            if (reaction.get() != null) {
                contenu.put("subscription", reaction.get());
            }
        }
        ecrire(List.of(new Entree(e.ref(), (String) enr.get(Magasin.ID), sorte, moteur.instant(), login(qui), nom(qui), contenants(e, enr),
                acte.transition(), valeurs, contenu, source, MDC.get(Probleme.CLE_DE_REQUETE))));
    }

    /**
     * Consigne un export d'un tableau de l'entité (J9) : la personne, l'écran, le format, le nombre de lignes et les
     * attributs filtrés, sans leurs valeurs. Dans sa propre transaction : l'export, lui, est lu en lecture seule.
     */
    void exportation(String ref, Session session, String ecran, String titre, String format, int lignes, List<Map<String, Object>> filtres, boolean recherche) {
        if (!estSuivie(ref)) {
            return;
        }
        Map<String, Object> contenu = new LinkedHashMap<>();
        figerLesRoles(contenu, session, moteur.rolesSur(session, ref).stream().map(RoleSur::role).toList());
        contenu.put("screen", ecran);
        contenu.put("screenLabel", titre);
        contenu.put("format", format);
        contenu.put("lines", lignes);
        contenu.put("filters", filtres);
        contenu.put("search", recherche);
        moteur.transaction(() -> {
            ecrire(List.of(new Entree(ref, null, EXPORT, moteur.instant(), login(session), nom(session), List.of(), null, null, contenu, "user",
                    MDC.get(Probleme.CLE_DE_REQUETE))));
            return null;
        });
    }

    /** Écrit des entrées, ou les met de côté si une écriture qui les contient n'a pas encore écrit la sienne. */
    private void ecrire(List<Entree> entrees) {
        List<Entree> attente = differees.get();
        if (attente != null) {
            attente.addAll(entrees);
            return;
        }
        for (Entree x : entrees) {
            moteur.magasin.jdbc().update("INSERT INTO " + TABLE + " (" + COLONNES + ") VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?, CAST(? AS jsonb), CAST(? AS jsonb), ?, ?)",
                    Identifiants.uuid(Identifiants.nouveau()), x.entite(), Identifiants.uuid(x.enregistrement()), x.sorte(),
                    Temps.lireInstant(x.instant(), ZoneOffset.UTC).atOffset(ZoneOffset.UTC), x.par(), x.parLibelle(), Json.ecrire(x.contenants()), x.transition(),
                    x.valeurs() == null ? null : Json.ecrire(x.valeurs()), Json.ecrire(x.contenu()), x.source(), x.requete());
        }
    }

    /** Entrées des enregistrements contenus, mises de côté, et ce que l'écriture a rendu. */
    record Contenus<T>(T resultat, List<Entree> entrees) {
    }

    /** Exécute l'écriture des enregistrements contenus en mettant leurs entrées de côté : à écrire après celle du parent. */
    <T> Contenus<T> differer(Supplier<T> action) {
        List<Entree> precedentes = differees.get();
        List<Entree> contenues = new ArrayList<>();
        differees.set(contenues);
        try {
            return new Contenus<>(action.get(), contenues);
        } finally {
            if (precedentes == null) {
                differees.remove();
            } else {
                differees.set(precedentes);
            }
        }
    }

    /** Écrit les entrées mises de côté par {@link #differer}. */
    void ecrireLesContenus(Contenus<?> contenus) {
        ecrire(contenus.entrees());
    }

    /** Exécute la réaction d'un abonnement : ce que le système y écrit la cite. */
    public void pendantLaReaction(String abonnement, Runnable action) {
        String precedent = reaction.get();
        reaction.set(abonnement);
        try {
            action.run();
        } finally {
            if (precedent == null) {
                reaction.remove();
            } else {
                reaction.set(precedent);
            }
        }
    }

    /** Exécute une action métier : ce que le système y écrit la cite. */
    public void pendantLAction(ActeDAction acte, Runnable etapes) {
        ActeDAction precedente = action.get();
        action.set(acte);
        try {
            etapes.run();
        } finally {
            if (precedente == null) {
                action.remove();
            } else {
                action.set(precedente);
            }
        }
    }

    /** L'action métier qui fait ce que la session écrit ; {@code null} hors d'une action, ou pour une personne. */
    public ActeDAction parUneAction(Session session) {
        return session.systeme() ? action.get() : null;
    }

    // ---------------------------------------------------------------- valeurs figées

    private static boolean texteTu(Membre m) {
        return Boolean.TRUE.equals(m.option("renderOnly")) || Boolean.FALSE.equals(m.option("historyValues"));
    }

    /** L'attribut tait-il ses valeurs (J4) : masqué, spécimen de signature, ou marqué {@code historyValues: false} ? */
    private static boolean valeursTues(Membre m) {
        return m.cache() || texteTu(m);
    }

    /** Libellé d'un enregistrement au moment de l'acte ; {@code null} s'il donnerait à lire une valeur tue, lui-même ou par son calcul. */
    private String libelle(Entite e, Map<String, Object> enr) {
        if (e.affichage() != null && e.membre(e.affichage()) != null) {
            for (String nom : Validation.dependances(e, e.affichage())) {
                Membre m = e.membre(nom);
                if (m != null ? texteTu(m) : e.membres().values().stream().anyMatch(Journal::texteTu)) {
                    return null;
                }
            }
        }
        return moteur.affichage(e, enr);
    }

    /** Valeur gardée : un lien avec son libellé du moment ; un fichier par son nom et son empreinte ; sinon telle quelle. */
    private Object figer(Membre m, Object v) {
        if (v == null) {
            return null;
        }
        if (m.estRelation()) {
            return v instanceof List<?> liste ? liste.stream().map(id -> lien(m, id)).toList() : lien(m, v);
        }
        if (m.type().estFichier()) {
            Map<?, ?> fichier = (Map<?, ?>) v;
            Map<String, Object> fige = new LinkedHashMap<>();
            fige.put("name", fichier.get("name"));
            Magasin.Fichier depose = moteur.magasin.contenuDuFichier(fichier.get(Magasin.ID));
            fige.put("sha256", depose == null || depose.contenu() == null ? null : sha256(depose.contenu()));
            return fige;
        }
        return v;
    }

    private Map<String, Object> lien(Membre m, Object id) {
        Entite cible = moteur.modele.entite(m.cible());
        Map<String, Object> enr = moteur.magasin.lire(cible, id);
        Map<String, Object> lien = new LinkedHashMap<>();
        lien.put("id", id);
        lien.put("label", enr == null ? null : libelle(cible, enr));
        return lien;
    }

    private static String sha256(byte[] octets) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(octets));
        } catch (NoSuchAlgorithmException absent) {
            throw new IllegalStateException(absent);
        }
    }

    /** Valeurs changées entre deux états, dans l'ordre du modèle ; {@code apres} {@code null} : les dernières valeurs d'une suppression. */
    private List<Map<String, Object>> differences(Entite e, Map<String, Object> avant, Map<String, Object> apres, String sauf) {
        List<Map<String, Object>> valeurs = new ArrayList<>();
        Set<String> change = Validation.changements(e, avant, apres == null ? Map.of() : apres);
        for (Membre m : e.membres().values()) {
            if (!change.contains(m.nom()) || m.nom().equals(sauf)) {
                continue;
            }
            Map<String, Object> valeur = new LinkedHashMap<>();
            valeur.put("name", m.nom());
            valeur.put("label", m.libelle() == null ? m.nom() : m.libelle());
            if (valeursTues(m)) {
                valeur.put("concealed", true);
            } else {
                valeur.put("before", figer(m, avant.get(m.nom())));
                if (apres != null) {
                    valeur.put("after", figer(m, apres.get(m.nom())));
                }
            }
            valeurs.add(valeur);
        }
        return valeurs;
    }

    /** Enregistrements qui contiennent celui-ci, du plus proche au plus lointain, avec la composition ({@code member}) qui le porte. */
    private List<Map<String, Object>> contenants(Entite e, Map<String, Object> enr) {
        List<Map<String, Object>> trouves = new ArrayList<>();
        Entite courante = e;
        Map<String, Object> enCours = enr;
        while (courante != null) {
            Entite suivante = null;
            Map<String, Object> parent = null;
            for (Entite source : moteur.modele.entites().values()) {
                for (Membre m : source.membres().values()) {
                    if (parent != null || !m.estRelation() || !m.composition() || m.inverse() == null || !courante.ref().equals(m.cible())
                            || enCours.get(m.inverse()) == null) {
                        continue;
                    }
                    parent = moteur.magasin.lire(source, enCours.get(m.inverse()));
                    if (parent != null) {
                        Map<String, Object> contenant = new LinkedHashMap<>();
                        contenant.put("entity", source.ref());
                        contenant.put("id", parent.get(Magasin.ID));
                        contenant.put("label", libelle(source, parent));
                        contenant.put("member", m.nom());
                        trouves.add(contenant);
                        suivante = source;
                    }
                }
            }
            courante = suivante;
            enCours = parent;
        }
        return trouves;
    }

    private static String login(Session session) {
        return session.systeme() ? null : session.login();
    }

    private String nom(Session session) {
        String nom = login(session) == null ? "Système" : moteur.nomDe(session.login());
        return nom == null ? "" : nom;
    }

    private static Map<String, Object> personne(String login, String libelle) {
        Map<String, Object> personne = new LinkedHashMap<>();
        personne.put("login", login);
        personne.put("label", libelle);
        return personne;
    }

    /** Rôles au titre desquels la personne a agi (J7), figés avec leur libellé et rangés par nom ; rien pour le système. */
    private void figerLesRoles(Map<String, Object> contenu, Session session, Collection<String> roles) {
        if (session.systeme() || roles.isEmpty()) {
            return;
        }
        contenu.put("roles", new TreeSet<>(roles).stream().map(nom -> {
            RoleModule role = moteur.modele.rolesDeModule().get(nom);
            return nomme(nom, role == null || role.libelle() == null ? nom : role.libelle());
        }).toList());
    }

    private static Map<String, Object> nomme(Object nom, Object libelle) {
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("name", nom);
        sortie.put("label", libelle);
        return sortie;
    }

    // ---------------------------------------------------------------- lecture

    /** Un rôle de la session lit-il les modifications de l'entité (droit {@code history}) ? */
    public boolean lecteur(Session session, String ref) {
        return estSuivie(ref) && (session.systeme() || moteur.rolesSur(session, ref).stream().anyMatch(r -> r.droits().modifications()));
    }

    /** Paramètres {@code order} et {@code kind}, contrôlés avant tout accès : les sortes retenues. */
    private static Set<String> sortes(String ordre, String recues, List<String> admises) {
        if (ordre != null && !"asc".equals(ordre) && !"desc".equals(ordre)) {
            throw Probleme.mauvaiseRequete("order admis : asc ou desc");
        }
        Set<String> sortes = new LinkedHashSet<>();
        for (String x : recues == null ? admises : List.of(recues.split(",", -1))) {
            if (!x.trim().isEmpty()) {
                sortes.add(x.trim());
            }
        }
        if (sortes.isEmpty() || !admises.containsAll(sortes)) {
            throw Probleme.mauvaiseRequete("kind admis : " + String.join(", ", admises) + ", séparés par des virgules");
        }
        return sortes;
    }

    private void exigerSuivie(Entite e) {
        if (!e.comportements().historique()) {
            throw Probleme.introuvable("les modifications de « " + e.nom() + " » ne sont pas suivies");
        }
    }

    private static Map<String, Object> page(List<Map<String, Object>> items, int numero, int taille, long total) {
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("items", items);
        sortie.put("page", numero);
        sortie.put("size", taille);
        sortie.put("total", total);
        return sortie;
    }

    private static int taille(String recue) {
        return Math.min(Math.max(Lecture.nombre(recue, TAILLE_PAR_DEFAUT), 1), TAILLE_MAXIMALE);
    }

    private static int numero(String recu) {
        return Math.max(Lecture.nombre(recu, 1), 1);
    }

    /** Entrées d'un enregistrement et de ceux qu'il contient, dans l'ordre des écritures. */
    private List<Entree> entreesDe(String ref, String id) {
        if (Identifiants.uuid(id) == null) {
            return List.of();
        }
        String contenant = Json.ecrire(List.of(Map.of("id", Identifiants.uuid(id).toString())));
        return moteur.magasin.jdbc().query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"enregistrement\" = ? OR \"contenants\" @> CAST(? AS jsonb) ORDER BY \"rang\"",
                (ligne, n) -> lue(ligne), Identifiants.uuid(id), contenant).stream()
                .filter(x -> x.entite().equals(ref) && id.equals(x.enregistrement()) || contenant(x, ref, id) != null).toList();
    }

    private static Map<String, Object> contenant(Entree x, String ref, String id) {
        return x.contenants().stream().filter(p -> ref.equals(p.get("entity")) && id.equals(p.get("id"))).findFirst().orElse(null);
    }

    /**
     * {@code GET …/{id}/_changes} : l'enregistrement est lu comme sa fiche (404, ou 403 sans aucun droit sur l'entité), et
     * un des rôles qui le montrent à la personne lui donne le droit {@code history} (403 sinon, ancien approbateur compris).
     */
    public Map<String, Object> lire(Session session, String ref, String id, String page, String size, String ordre, String kind) {
        Entite e = moteur.entite(ref);
        exigerSuivie(e);
        Set<String> sortes = sortes(ordre, kind, SORTES);
        return moteur.transaction(() -> {
            Acces acces = moteur.lecture().visible(session, e, id).acces();
            if (!session.systeme() && acces.roles().stream().noneMatch(r -> r.droits().modifications())) {
                throw Probleme.interdit("vous ne pouvez pas lire les modifications de cet enregistrement");
            }
            // Ce qu'il contient se lit par la composition qui le porte : illisible pour la personne, elle l'est ici aussi.
            List<Entree> entrees = new ArrayList<>(entreesDe(ref, id).stream().filter(x -> sortes.contains(x.sorte())
                    && (x.entite().equals(ref) || acces.niveau((String) contenant(x, ref, id).get("member")) != NiveauAcces.NONE)).toList());
            if ("desc".equals(ordre)) {
                Collections.reverse(entrees);
            }
            int taille = taille(size);
            int numero = numero(page);
            int debut = (int) Math.min((long) (numero - 1) * taille, entrees.size());
            return page(entrees.subList(debut, Math.min(debut + taille, entrees.size())).stream()
                    .map(x -> servir(session, x, (entite, nom) -> !entite.equals(ref) || acces.niveau(nom) != NiveauAcces.NONE, acces.roles())).toList(),
                    numero, taille, entrees.size());
        });
    }

    /**
     * {@code GET /api/data/{module}/{Entité}/_changes?kind=deleted,exported} : les suppressions, dont la portée ne se
     * calcule plus, et les exports (J6, J9). Exige un rôle qui a le droit {@code history} sans filtre et, pour une entité
     * cloisonnée, sur toutes les structures. Paginé en base : cette liste ne cesse de grandir.
     */
    public Map<String, Object> lireDeLEntite(Session session, String ref, String page, String size, String ordre, String kind) {
        Entite e = moteur.entite(ref);
        exigerSuivie(e);
        if (kind == null) {
            throw Probleme.mauvaiseRequete("kind est obligatoire : " + String.join(", ", SORTES_DE_L_ENTITE) + " ; les autres entrées se lisent par enregistrement");
        }
        Set<String> sortes = sortes(ordre, kind, SORTES_DE_L_ENTITE);
        List<RoleSur> droits = moteur.rolesSur(session, ref);
        if (!session.systeme() && droits.isEmpty()) {
            throw moteur.sansAcces(e);
        }
        List<RoleSur> roles = sansLimite(e, droits);
        if (!session.systeme() && roles.isEmpty()) {
            throw Probleme.interdit("vous ne pouvez pas lire les suppressions ni les exports de cette entité");
        }
        int taille = taille(size);
        int numero = numero(page);
        return moteur.transaction(() -> {
            String ou = " FROM " + TABLE + " WHERE \"entite\" = ? AND \"sorte\" IN (" + String.join(", ", Collections.nCopies(sortes.size(), "?")) + ")";
            List<Object> parametres = new ArrayList<>();
            parametres.add(ref);
            parametres.addAll(sortes);
            Long total = moteur.magasin.jdbc().queryForObject("SELECT count(*)" + ou, Long.class, parametres.toArray());
            parametres.add(taille);
            parametres.add((long) (numero - 1) * taille);
            List<Entree> entrees = moteur.magasin.jdbc().query("SELECT " + COLONNES + ou + " ORDER BY \"rang\"" + ("desc".equals(ordre) ? " DESC" : "") + " LIMIT ? OFFSET ?",
                    (ligne, n) -> lue(ligne), parametres.toArray());
            return page(entrees.stream().map(x -> servir(session, x,
                    (entite, nom) -> session.systeme() || roles.stream().anyMatch(r -> Acces.niveauDe(r.droits(), nom) != NiveauAcces.NONE), roles)).toList(),
                    numero, taille, total == null ? 0 : total);
        });
    }

    /** Rôles qui lisent les modifications de toute l'entité : droit {@code history}, sans filtre, sur toutes les structures. */
    private List<RoleSur> sansLimite(Entite e, List<RoleSur> droits) {
        return droits.stream().filter(r -> r.droits().modifications() && r.droits().filtre() == null && (e.cloisonnement() == null || porteeEntiere(r.role()))).toList();
    }

    /** La session lit-elle les suppressions et les exports de l'entité ({@code entityChanges} de {@code /api/meta/app}) ? */
    public boolean lecteurDeLEntite(Session session, String ref) {
        return estSuivie(ref) && (session.systeme() || !sansLimite(moteur.entite(ref), moteur.rolesSur(session, ref)).isEmpty());
    }

    private boolean porteeEntiere(String role) {
        RoleModule.Portee portee = moteur.modele.rolesDeModule().get(role).portee();
        return portee != null && portee.tout();
    }

    /** Forme servie (docs/contrat-api.md, « Journal des modifications ») ; {@code admise} : le lecteur lit-il ce membre ? */
    private Map<String, Object> servir(Session session, Entree x, BiPredicate<String, String> admise, List<RoleSur> roles) {
        Entite e = moteur.modele.entites().get(x.entite());
        List<Map<String, Object>> valeurs = x.valeurs() == null ? null : new ArrayList<>();
        if (valeurs != null) {
            for (Map<String, Object> v : x.valeurs()) {
                Membre m = e.membre((String) v.get("name"));
                if (m != null && !m.cache() && admise.test(x.entite(), m.nom())) {
                    valeurs.add(valeur(v, valeur -> visibles(session, m, valeur, roles)));
                }
            }
        }
        Map<String, Object> sortie = presenter(x, valeurs);
        if (x.requete() != null) {
            sortie.put("request", x.requete());
        }
        return sortie;
    }

    /** Une plusieurs-plusieurs ne cite que ses cibles vivantes et visibles, comme la fiche (décision 9d du cloisonnement). */
    private Object visibles(Session session, Membre m, Object v, List<RoleSur> roles) {
        if (!m.estRelation() || !(v instanceof List<?> liens)) {
            return v;
        }
        Entite cible = moteur.modele.entite(m.cible());
        return liens.stream().filter(x -> {
            Map<String, Object> enr = moteur.magasin.lire(cible, ((Map<?, ?>) x).get("id"));
            return enr != null && !Moteur.supprime(enr) && moteur.cibleVisible(session, cible, enr, roles);
        }).toList();
    }

    private static Map<String, Object> valeur(Map<String, Object> v, java.util.function.UnaryOperator<Object> presenter) {
        Map<String, Object> sortie = nomme(v.get("name"), v.get("label"));
        if (v.containsKey("concealed")) {
            sortie.put("concealed", true);
            return sortie;
        }
        sortie.put("before", presenter.apply(v.get("before")));
        if (v.containsKey("after")) {
            sortie.put("after", presenter.apply(v.get("after")));
        }
        return sortie;
    }

    private static Map<String, Object> presenter(Entree x, List<Map<String, Object>> valeurs) {
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("kind", x.sorte());
        sortie.put("entity", x.entite());
        if (x.enregistrement() != null) {
            Map<String, Object> enregistrement = new LinkedHashMap<>();
            enregistrement.put("id", x.enregistrement());
            enregistrement.put("key", x.contenu().get("key"));
            enregistrement.put("label", x.contenu().get("label"));
            sortie.put("record", enregistrement);
        }
        if (!x.contenants().isEmpty()) {
            Map<String, Object> parent = new LinkedHashMap<>();
            for (String cle : List.of("entity", "id", "label")) {
                parent.put(cle, x.contenants().get(0).get(cle));
            }
            sortie.put("parent", parent);
        }
        if (x.transition() != null) {
            sortie.put("transition", x.transition());
        }
        PROPRES.stream().filter(x.contenu()::containsKey).forEach(cle -> sortie.put(cle, ordonnee(x.contenu().get(cle))));
        if (valeurs != null) {
            sortie.put("values", valeurs);
        }
        sortie.put("at", x.instant());
        sortie.put("by", personne(x.par(), x.parLibelle()));
        sortie.put("source", x.source());
        PROPRES_DE_LA_SOURCE.stream().filter(x.contenu()::containsKey).forEach(cle -> sortie.put(cle, x.contenu().get(cle)));
        return sortie;
    }

    /** Rôles, filtres et personne remplacée, dans l'ordre des clés du contrat ({@code jsonb} ne le garde pas). */
    private static Object ordonnee(Object v) {
        if (v instanceof List<?> liste) {
            return liste.stream().map(Journal::ordonnee).toList();
        }
        return v instanceof Map<?, ?> o ? o.containsKey("login") ? personne((String) o.get("login"), (String) o.get("label")) : nomme(o.get("name"), o.get("label")) : v;
    }

    /**
     * Entrées observées à l'essai ({@code POST /api/essai/observer}, {@code changes: true}), sans contrôle de droits, même
     * d'un enregistrement supprimé ; un enregistrement lié y porte aussi sa clé métier.
     */
    public List<Map<String, Object>> observer(String ref, String id) {
        return moteur.transaction(() -> entreesDe(ref, id).stream().map(x -> presenter(x, x.valeurs() == null ? null : x.valeurs().stream().map(v -> {
            Membre m = moteur.modele.entites().get(x.entite()).membre((String) v.get("name"));
            return valeur(v, valeur -> m != null && m.estRelation() ? avecCle(m, valeur) : valeur);
        }).toList())).toList());
    }

    private Object avecCle(Membre m, Object v) {
        if (v instanceof List<?> liste) {
            return liste.stream().map(x -> avecCle(m, x)).toList();
        }
        if (!(v instanceof Map<?, ?> lien)) {
            return v;
        }
        Entite cible = moteur.modele.entite(m.cible());
        Map<String, Object> enr = cible.cle() == null ? null : moteur.magasin.lire(cible, lien.get("id"));
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("id", lien.get("id"));
        sortie.put("label", lien.get("label"));
        sortie.put("key", enr == null ? null : enr.get(cible.cle()));
        return sortie;
    }

    @SuppressWarnings("unchecked")
    private static Entree lue(ResultSet r) throws SQLException {
        String valeurs = r.getString("valeurs");
        return new Entree(r.getString("entite"), r.getString("enregistrement"), r.getString("sorte"),
                Temps.iso(r.getObject("instant", OffsetDateTime.class).toInstant()), r.getString("par"), r.getString("par_libelle"),
                (List<Map<String, Object>>) Json.lire(r.getString("contenants")), r.getString("transition"),
                valeurs == null ? null : (List<Map<String, Object>>) Json.lire(valeurs), (Map<String, Object>) Json.lire(r.getString("contenu")),
                r.getString("source"), r.getString("requete"));
    }
}
