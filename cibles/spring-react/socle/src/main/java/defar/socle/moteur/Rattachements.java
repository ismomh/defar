package defar.socle.moteur;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.BiPredicate;

import defar.socle.donnees.Magasin;
import defar.socle.donnees.Requete;
import defar.socle.modele.Application;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.NiveauAcces;
import defar.socle.modele.Organisation;
import defar.socle.modele.RoleModule;
import defar.socle.moteur.Acces.RoleSur;

/**
 * Organisation en service (docs/conception-cloisonnement.md, décisions 5 et 8 ; docs/execution.md, « Rôles
 * réservés à une structure » et « Écriture de l'organisation ») ; portage de {@code src/execution/organisation.js} :
 * <ul>
 * <li>un rôle de module réservé à une structure ({@code for}) ne vaut que pour les personnes qui y sont rattachées
 * (ou en dessous, avec {@code includeDescendants}). Le filtre se recalcule à chaque requête, à la construction de
 * la session et dans {@code membresDuRole} : un rattachement changé, ou une structure déplacée, vaut dès la requête
 * suivante. Les descendants se calculent en base ({@code WITH RECURSIVE}, {@link Magasin#descendants}) ;</li>
 * <li>l'organisation ne s'écrit que par un rôle sans {@code for} ; personne ne modifie son propre rattachement ;
 * une boucle dans {@code parent} est refusée.</li>
 * </ul>
 * Rien de tout cela ne vaut sans la rubrique {@code organization} (capacité {@code organization/1}) : un modèle
 * qui ne s'en sert pas s'exécute exactement comme avant.
 */
final class Rattachements {

    private final Moteur moteur;
    private final Organisation organisation;
    private final Set<String> reserves = new LinkedHashSet<>();

    Rattachements(Moteur moteur) {
        this.moteur = moteur;
        this.organisation = moteur.modele.organisation();
        if (organisation != null) {
            moteur.modele.rolesDeModule().forEach((ref, role) -> {
                if (role.pour() != null) {
                    reserves.add(ref);
                }
            });
        }
    }

    /** Le modèle porte-t-il au moins un rôle réservé à une structure ? */
    boolean actifs() {
        return !reserves.isEmpty();
    }

    boolean estReserve(String role) {
        return reserves.contains(role);
    }

    /** Structure (identifiant) de rattachement de la personne d'un identifiant de connexion, ou {@code null}. */
    String rattachementDe(String login) {
        Map<String, Object> enr = moteur.enregistrementUtilisateur(login);
        Object structure = enr == null ? null : enr.get(organisation.structurePersonnes());
        return structure == null ? null : String.valueOf(structure);
    }

    /** Structure vivante d'une clé métier, ou {@code null}. */
    private Map<String, Object> structureDeCle(String cle) {
        Entite entite = moteur.modele.entite(organisation.entite());
        if (Cles.de(entite, cle) == null) {
            return null;
        }
        Requete requete = new Requete(moteur.modele, entite);
        return moteur.magasin.premier(requete.si(moteur.magasin.vaut(requete, entite.membre(entite.cle()), Cles.pourRequete(entite, cle))));
    }

    /**
     * Filtre des rôles réservés, calculé une fois pour l'appel (les structures de chaque rôle, le rattachement de
     * chaque personne) : vrai pour un rôle sans {@code for}, et pour un rôle réservé si la personne est rattachée à
     * la structure désignée par sa clé (ou en dessous, avec {@code includeDescendants}). Une clé absente des
     * données, une personne sans fiche ou sans structure : le rôle ne vaut pas.
     */
    BiPredicate<String, String> filtre() {
        Map<String, Set<String>> ensembles = new HashMap<>();
        Map<String, String> rattachements = new HashMap<>();
        return (login, role) -> {
            if (!reserves.contains(role)) {
                return true;
            }
            String rattachement = rattachements.computeIfAbsent(login, l -> Objects.requireNonNullElse(rattachementDe(l), ""));
            return !rattachement.isEmpty() && ensembles.computeIfAbsent(role, this::structuresDuRole).contains(rattachement);
        };
    }

    /** Structures (identifiants) pour lesquelles vaut un rôle réservé ; vide si sa clé ne désigne aucune structure vivante. */
    private Set<String> structuresDuRole(String role) {
        RoleModule.Condition condition = moteur.modele.rolesDeModule().get(role).pour();
        Map<String, Object> cible = structureDeCle(condition.structure());
        if (cible == null) {
            return Set.of();
        }
        String id = String.valueOf(cible.get(Magasin.ID));
        if (!condition.descendants()) {
            return Set.of(id);
        }
        Entite entite = moteur.modele.entite(organisation.entite());
        return moteur.magasin.descendants(entite, entite.membre(organisation.parent()), id);
    }

    /**
     * Rôles réservés dont la clé ne désigne aucune structure vivante des données (décision 8 : la clé est contrôlée
     * contre le jeu d'essai, puis à chaque démarrage) : « rôle → clé », dans l'ordre du modèle.
     */
    Map<String, String> rolesSansStructure() {
        Map<String, String> sans = new java.util.LinkedHashMap<>();
        if (!actifs()) {
            return sans;
        }
        moteur.transaction(() -> {
            for (String role : reserves) {
                String cle = moteur.modele.rolesDeModule().get(role).pour().structure();
                if (structureDeCle(cle) == null) {
                    sans.put(role, cle);
                }
            }
            return null;
        });
        return sans;
    }

    /** Le rôle de module compte-t-il pour écrire l'organisation (décision 5) ? Sans {@code for}, et de portée {@code all} s'il en a une. */
    private boolean transverse(String role) {
        RoleModule r = moteur.modele.rolesDeModule().get(role);
        return r == null || r.pour() == null && (r.portee() == null || r.portee().tout());
    }

    /** Valeur comparable d'un champ (une relation par son identifiant), {@code null} si vide. */
    private static String valeur(Object v) {
        if (v instanceof Map<?, ?> m) {
            v = m.get(Magasin.ID);
        }
        return v == null ? null : String.valueOf(v);
    }

    private static boolean change(Map<String, Object> avant, Map<String, Object> apres, String membre) {
        return !Objects.equals(valeur(avant == null ? null : avant.get(membre)), valeur(apres == null ? null : apres.get(membre)));
    }

    /**
     * Rôles de module que porte la personne de la session, {@code for} non appliqué (ceux de ses rôles applicatifs) :
     * un rôle réservé qu'elle porte sans qu'il vaille encore pour elle compte, puisqu'écrire l'organisation pourrait
     * le lui faire valoir.
     */
    private Set<String> rolesPortes(Session session) {
        Set<String> roles = new LinkedHashSet<>(session.roles());
        for (String role : session.appRoles()) {
            if (moteur.modele.roles().get(role) instanceof Map<?, ?> definition && definition.get("includes") instanceof List<?> inclus) {
                inclus.forEach(r -> roles.add(String.valueOf(r)));
            }
        }
        return roles;
    }

    /**
     * La structure ({@code avant}) touche-t-elle la portée de la session ? Elle contient son propre rattachement dans
     * son sous-arbre (elle-même comprise), ou sa clé, avant ou après l'écriture, est celle d'un {@code for} d'un rôle
     * qu'elle porte.
     */
    private boolean structureDeLaSession(Session session, Entite e, Map<String, Object> avant, Map<String, Object> apres) {
        String rattachement = rattachementDe(session.login());
        if (rattachement != null && moteur.magasin.descendants(e, e.membre(organisation.parent()), String.valueOf(avant.get(Magasin.ID))).contains(rattachement)) {
            return true;
        }
        Set<String> cles = new HashSet<>();
        for (String role : rolesPortes(session)) {
            RoleModule r = moteur.modele.rolesDeModule().get(role);
            if (r != null && r.pour() != null) {
                cles.add(r.pour().structure());
            }
        }
        String cle = e.cle();
        if (cle == null) {
            return false;
        }
        for (Map<String, Object> x : java.util.Arrays.asList(avant, apres)) {
            String v = x == null ? null : valeur(x.get(cle));
            if (v != null && cles.contains(v)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Garde de l'écriture de l'organisation (décision 5), pour une session qui n'est pas le système, avant
     * l'écriture. {@code operation} : {@code create}, {@code update} ou {@code delete} ; {@code avant} et
     * {@code apres} : l'enregistrement avant et après ({@code null} pour une création ou une suppression) ;
     * {@code roles} : les rôles qui accordent l'opération.
     * <ul>
     * <li>entité des structures : l'opération doit être accordée par un rôle transverse ; et personne ne change le
     * parent, la clé ou le niveau d'une structure qui contient son propre rattachement (elle-même ou un ancêtre), ni
     * d'une structure que désigne le {@code for} d'un rôle qu'il porte ;</li>
     * <li>entité des personnes : écrire le rattachement demande un rôle transverse qui écrit les membres changés, et
     * personne ne touche au sien. Changer l'identifiant de connexion ({@code auth.user.login}) d'une fiche rattachée
     * est un changement de rattachement, de la personne qui l'avait comme de celle qui le prend.</li>
     * </ul>
     */
    void garder(Session session, Entite e, String operation, Map<String, Object> avant, Map<String, Object> apres, List<RoleSur> roles) {
        if (organisation == null || session.systeme()) {
            return;
        }
        if (e.ref().equals(organisation.entite())) {
            if (roles.stream().noneMatch(r -> transverse(r.role()))) {
                throw Probleme.interdit("l'organisation ne s'écrit que par un rôle transverse : un rôle réservé à une structure ne peut ni créer, ni modifier, "
                        + "ni supprimer une structure");
            }
            List<String> membres = new ArrayList<>(List.of(organisation.parent()));
            if (e.cle() != null) {
                membres.add(e.cle());
            }
            if (organisation.niveau() != null) {
                membres.add(organisation.niveau());
            }
            if ("update".equals(operation) && membres.stream().anyMatch(m -> change(avant, apres, m)) && structureDeLaSession(session, e, avant, apres)) {
                throw Probleme.interdit("personne ne déplace, ne renomme ni ne change de niveau une structure dont dépend son propre rattachement, "
                        + "ou que désigne un rôle réservé qu'il porte");
            }
            return;
        }
        if (!e.ref().equals(organisation.entitePersonnes())) {
            return;
        }
        String s = organisation.structurePersonnes();
        Application.Utilisateurs utilisateurs = moteur.modele.app().utilisateurs();
        String login = utilisateurs == null ? null : utilisateurs.identifiant();
        List<String> membres = new ArrayList<>();
        switch (operation) {
            case "delete" -> membres.add(s);
            case "create" -> {
                if (valeur(apres.get(s)) != null) {
                    membres.add(s);
                }
            }
            default -> {
                boolean rattache = valeur(avant.get(s)) != null || valeur(apres.get(s)) != null;
                if (change(avant, apres, s)) {
                    membres.add(s);
                }
                if (login != null && rattache && change(avant, apres, login)) {
                    membres.add(login);
                }
            }
        }
        if (membres.isEmpty()) {
            return;
        }
        boolean sienne = false;
        for (Map<String, Object> x : java.util.Arrays.asList(avant, apres)) {
            if (login != null && x != null && valeur(x.get(login)) != null && valeur(x.get(login)).equals(session.login())) {
                sienne = true;
            }
        }
        if (sienne) {
            throw Probleme.interdit("personne ne modifie son propre rattachement à une structure");
        }
        boolean ecrit = roles.stream().anyMatch(r -> transverse(r.role())
                && ("delete".equals(operation) || membres.stream().allMatch(m -> Acces.niveauDe(r.droits(), m) == NiveauAcces.WRITE)));
        if (!ecrit) {
            throw Probleme.interdit("le rattachement d'une personne à une structure ne s'écrit que par un rôle transverse");
        }
    }

    /**
     * La structure {@code apres}, avec son parent, formerait-elle une boucle (elle-même parmi ses ancêtres) ? La
     * remontée suit les données et s'arrête sur une boucle préexistante qui ne la contient pas.
     */
    boolean formeUneBoucle(Map<String, Object> apres) {
        Entite entite = moteur.modele.entite(organisation.entite());
        String id = String.valueOf(apres.get(Magasin.ID));
        Set<String> vus = new HashSet<>();
        Object courant = apres.get(organisation.parent());
        while (courant != null && vus.add(String.valueOf(courant))) {
            if (String.valueOf(courant).equals(id)) {
                return true;
            }
            Map<String, Object> parent = moteur.magasin.lire(entite, courant);
            courant = parent == null || Moteur.supprime(parent) ? null : parent.get(organisation.parent());
        }
        return false;
    }

    /** Le membre est-il la relation parente de l'entité des structures ? */
    boolean estLeParent(Entite e, Membre m) {
        return organisation != null && e.ref().equals(organisation.entite()) && m.nom().equals(organisation.parent());
    }

    /** Liste immuable des rôles réservés (pour les messages). */
    List<String> reserves() {
        return new ArrayList<>(reserves);
    }
}
