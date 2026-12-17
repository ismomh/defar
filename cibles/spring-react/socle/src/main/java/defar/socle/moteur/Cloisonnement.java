package defar.socle.moteur;

import java.util.List;
import java.util.Map;
import java.util.Set;

import defar.socle.donnees.Fragment;
import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Jointures;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Organisation;
import defar.socle.modele.RoleModule;
import defar.socle.moteur.Acces.RoleSur;

/**
 * Cloisonnement des données par structure (capacité {@code dataScope/1} ; docs/conception-cloisonnement.md, décisions
 * 1, 2, 6, 9 et 10 ; docs/execution.md, « Portée d'un rôle » et « Cloisonnement par structure ») ; portage de la partie
 * « cloisonnement des données » de {@code src/execution/organisation.js} et des méthodes {@code ensembleDuRole},
 * {@code couvre}, {@code cibleVisible}, {@code cibleAdmise} et {@code traverseCloisonnement} du moteur de référence.
 * <p>
 * Un rôle ne compte pour un enregistrement d'une entité cloisonnée que si la structure de l'enregistrement (la valeur
 * au bout de son chemin {@code behaviors.dataScope}) est dans l'ensemble de la portée de ce rôle pour la personne, et
 * que son filtre le montre. La portée se calcule en base : pour une liste ou un agrégat, c'est une condition SQL
 * ({@link #condition}, {@code IN (WITH RECURSIVE …)}) jointe le long du chemin ; pour un seul enregistrement (fiche,
 * périmètre, transition, pièce jointe, désignation), c'est un ensemble calculé une fois par requête ({@link #ensemble},
 * gardé jusqu'à la prochaine écriture de la transaction), auquel on teste la structure de l'enregistrement.
 * <p>
 * Sans entité cloisonnée dans le modèle, rien de tout cela ne joue.
 */
final class Cloisonnement {

    /**
     * Ensemble d'une portée pour une personne : tout ({@code all}), ou des structures (identifiants).
     *
     * @param tout       aucune restriction, enregistrements sans structure compris
     * @param structures structures couvertes, si {@code tout} est faux
     */
    record Ensemble(boolean tout, Set<String> structures) {

        static final Ensemble TOUT = new Ensemble(true, Set.of());
        static final Ensemble RIEN = new Ensemble(false, Set.of());

        /** La structure d'un enregistrement (identifiant, ou {@code null}) appartient-elle à l'ensemble ? */
        boolean contient(String structure) {
            return tout || structure != null && structures.contains(structure);
        }
    }

    /**
     * Racine du sous-arbre d'une portée pour une personne : {@code null} si la portée ne couvre rien, {@link #TOUTE} pour
     * {@code all}, sinon une structure et la forme (la structure seule, ou son sous-arbre).
     */
    private record Racine(String structure, boolean sousArbre) {
        static final Racine TOUTE = new Racine(null, false);
    }

    private final Moteur moteur;
    private final Organisation organisation;
    private final boolean actif;

    Cloisonnement(Moteur moteur) {
        this.moteur = moteur;
        this.organisation = moteur.modele.organisation();
        this.actif = organisation != null && moteur.modele.entites().values().stream().anyMatch(e -> e.cloisonnement() != null);
    }

    /** Le modèle porte-t-il au moins une entité cloisonnée ? */
    boolean actif() {
        return actif;
    }

    /** Chemin de cloisonnement d'une entité (enfant de composition compris), ou {@code null}. */
    List<String> cheminDe(String ref) {
        if (!actif) {
            return null;
        }
        Entite e = moteur.modele.entites().get(ref);
        return e == null ? null : e.cloisonnement();
    }

    boolean estCloisonnee(String ref) {
        return cheminDe(ref) != null;
    }

    // ---------------------------------------------------------------- portée d'un rôle pour une personne

    private Entite structures() {
        return moteur.modele.entite(organisation.entite());
    }

    private Membre parent() {
        return structures().membre(organisation.parent());
    }

    /** Racine de la portée d'un rôle pour une personne (voir {@link Racine}) ; gardée jusqu'à la prochaine écriture. */
    private Racine racine(String role, String login) {
        RoleModule definition = moteur.modele.rolesDeModule().get(role);
        RoleModule.Portee portee = definition == null ? null : definition.portee();
        if (portee == null || organisation == null) {
            return null; // un rôle sans portée ne voit rien d'une entité cloisonnée : la portée ne se présume pas
        }
        if (portee.tout()) {
            return Racine.TOUTE;
        }
        if (login == null) {
            return null;
        }
        return moteur.magasin.memoriser("portee/racine/" + role + "/" + login, () -> {
            String rattachement = moteur.rattachements().rattachementDe(login);
            if (rattachement == null) {
                return null;
            }
            return switch (portee.forme()) {
                case "structure" -> new Racine(rattachement, false);
                case "descendants" -> new Racine(rattachement, true);
                default -> {
                    String niveau = organisation.niveau();
                    String ancetre = niveau == null ? null
                            : moteur.magasin.ancetreDeNiveau(structures(), parent(), structures().membre(niveau), rattachement, portee.niveau());
                    yield ancetre == null ? null : new Racine(ancetre, true);
                }
            };
        });
    }

    /**
     * Ensemble de la portée d'un rôle pour la personne d'un identifiant de connexion, calculé une fois par requête
     * (gardé jusqu'à la prochaine écriture de la transaction) : {@code structure} (le rattachement seul),
     * {@code descendants} (son sous-arbre), {@code { level }} (le sous-arbre de son premier ancêtre de ce niveau, lui
     * compris), {@code all}. Une personne sans fiche ou sans structure, un rôle sans portée : rien.
     */
    Ensemble ensemble(String role, String login) {
        Racine racine = racine(role, login);
        if (racine == null) {
            return Ensemble.RIEN;
        }
        if (racine == Racine.TOUTE) {
            return Ensemble.TOUT;
        }
        if (!racine.sousArbre()) {
            return new Ensemble(false, Set.of(racine.structure()));
        }
        return moteur.magasin.memoriser("portee/sous-arbre/" + racine.structure(),
                () -> new Ensemble(false, Set.copyOf(moteur.magasin.sousArbre(structures(), parent(), racine.structure()))));
    }

    /**
     * Structure d'un enregistrement le long du chemin de son entité : identifiant, ou {@code null} dès qu'un maillon est
     * vide. {@code enr} est un enregistrement du magasin ou une vue ; les maillons intermédiaires se lisent dans le
     * magasin, supprimés compris (comme une jointure).
     */
    String structureDe(Entite e, Map<String, Object> enr) {
        List<String> chemin = cheminDe(e.ref());
        if (chemin == null || enr == null) {
            return null;
        }
        Entite entite = e;
        Map<String, Object> courant = enr;
        for (int i = 0; i < chemin.size(); i++) {
            Membre m = entite.membre(chemin.get(i));
            String id = identifiant(courant.get(chemin.get(i)));
            if (m == null || id == null) {
                return null;
            }
            if (i == chemin.size() - 1) {
                return id;
            }
            entite = moteur.modele.entite(m.cible());
            courant = moteur.magasin.lire(entite, id);
            if (courant == null) {
                return null;
            }
        }
        return null;
    }

    private static String identifiant(Object valeur) {
        if (valeur instanceof Map<?, ?> objet) {
            valeur = objet.get(Magasin.ID);
        }
        return valeur == null || "".equals(valeur) ? null : String.valueOf(valeur);
    }

    /** La portée du rôle, pour la personne, couvre-t-elle l'enregistrement ? (vrai si l'entité n'est pas cloisonnée) */
    boolean couvre(String role, String login, Entite e, Map<String, Object> enr) {
        if (!estCloisonnee(e.ref())) {
            return true;
        }
        return ensemble(role, login).contient(structureDe(e, enr));
    }

    // ---------------------------------------------------------------- listes et agrégats : condition SQL

    /**
     * Condition SQL de la portée d'un rôle sur une requête d'une entité cloisonnée : la colonne de la structure, atteinte
     * par des jointures externes le long du chemin, est la racine ({@code structure}) ou dans son sous-arbre
     * ({@code IN (WITH RECURSIVE …)}, calculé par la base). Vraie pour {@code all}, fausse pour une personne sans
     * rattachement ou un rôle sans portée. À composer par un « et » avec le filtre du rôle.
     */
    Fragment condition(String role, String login, Entite e, Jointures jointures) {
        Racine racine = racine(role, login);
        if (racine == null) {
            return Fragment.FAUX;
        }
        if (racine == Racine.TOUTE) {
            return Fragment.VRAI;
        }
        String colonne = colonneDeLaStructure(e, jointures);
        if (!racine.sousArbre()) {
            return Identifiants.uuid(racine.structure()) == null ? Fragment.FAUX : Fragment.de(colonne + " = CAST(? AS uuid)").avec(Identifiants.uuid(racine.structure()));
        }
        return moteur.magasin.dansLeSousArbre(colonne, structures(), parent(), racine.structure());
    }

    /** Colonne qui porte la structure d'un enregistrement de la requête, au bout du chemin (jointures à la demande). */
    private String colonneDeLaStructure(Entite e, Jointures jointures) {
        List<String> chemin = cheminDe(e.ref());
        Jointures.Etape etape = jointures.racine();
        for (int i = 0; i < chemin.size(); i++) {
            Membre m = etape.entite().membre(chemin.get(i));
            if (i == chemin.size() - 1 && moteur.modele.porteLaRelation(etape.entite(), m)) {
                return etape.colonne(Nommage.colonne(m));
            }
            etape = jointures.suivre(etape, m);
        }
        return etape.colonne(Nommage.ID);
    }

    /** Condition « le rôle montre la ligne » : son filtre traduit, et sa portée si l'entité est cloisonnée. */
    Fragment avecLaPortee(Fragment filtreDuRole, RoleSur role, Session session, Entite e, Jointures jointures) {
        if (session.systeme() || !estCloisonnee(e.ref())) {
            return filtreDuRole;
        }
        return Fragment.et(List.of(condition(role.role(), session.login(), e, jointures), filtreDuRole));
    }

    // ---------------------------------------------------------------- canaux (décision 9)

    /** Le chemin ({@code demande.motif}) traverse-t-il une relation vers une entité cloisonnée (décision 9b) ? */
    boolean traverse(String ref, String chemin) {
        if (!actif) {
            return false;
        }
        String[] segments = chemin.split("\\.", -1);
        Entite e = moteur.modele.entites().get(ref);
        for (int i = 0; i < segments.length - 1; i++) {
            Membre m = e == null ? null : e.membre(segments[i]);
            if (m == null || !m.estRelation()) {
                return false;
            }
            if (estCloisonnee(m.cible())) {
                return true;
            }
            e = moteur.modele.entites().get(m.cible());
        }
        return false;
    }

    /** Entité racine d'une composition (le parent du parent…) ; l'entité elle-même si elle n'est l'enfant d'aucune. */
    String racineDeComposition(String ref) {
        java.util.Set<String> vues = new java.util.HashSet<>();
        String courante = ref;
        boolean trouve = true;
        while (trouve) {
            trouve = false;
            for (Entite parent : moteur.modele.entites().values()) {
                if (vues.contains(parent.ref())) {
                    continue;
                }
                for (Membre m : parent.membres().values()) {
                    if (m.estRelation() && m.composition() && courante.equals(m.cible())) {
                        vues.add(courante);
                        courante = parent.ref();
                        trouve = true;
                        break;
                    }
                }
                if (trouve) {
                    break;
                }
            }
        }
        return courante;
    }
}
