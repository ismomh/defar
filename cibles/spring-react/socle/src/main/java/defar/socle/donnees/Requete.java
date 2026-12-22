package defar.socle.donnees;

import java.util.ArrayList;
import java.util.List;

import defar.socle.modele.Entite;
import defar.socle.modele.Modele;

/**
 * Requête sur les enregistrements vivants d'une entité : conditions (combinées par ET), tri, tranche,
 * et « drapeaux » — des conditions rendues ligne par ligne au lieu de filtrer (par exemple : ce rôle
 * montre-t-il cette ligne ?). Exécutée par {@link Magasin}.
 */
public final class Requete {

    /** Condition écrite de deux façons, qui disent la même chose : pour toute la table, et ligne à ligne. */
    private record Condition(Fragment ensemble, Fragment ligneALigne) {
    }

    /** Clé de tri ; un tri à l'envers inverse chaque clé. */
    private record Cle(Fragment valeur, boolean decroissante) {
        Fragment sql(boolean aLEnvers) {
            return Fragment.assembler(valeur, decroissante != aLEnvers ? " DESC" : " ASC");
        }
    }

    /**
     * En deçà, une page se trouve en triant tous les enregistrements retenus ; au-delà, en suivant l'ordre de création
     * jusqu'à elle. C'est aussi le plus grand nombre de lignes passées une à une (docs/tenue-en-charge.md).
     */
    private static final long PARCOURS = 5_000;

    private final Entite entite;
    private final Jointures jointures;
    private final List<Condition> conditions = new ArrayList<>();
    private final List<Fragment> drapeaux = new ArrayList<>();
    private final List<Cle> ordre = new ArrayList<>();
    private Integer limite;
    private long decalage;
    private Long total;
    private Fragment trouvees;

    public Requete(Modele modele, Entite entite) {
        this.entite = entite;
        this.jointures = new Jointures(modele, entite);
        if (entite.comportements().suppressionLogique()) {
            si(Fragment.de("NOT " + colonne(Nommage.SUPPRIME)));
        }
    }

    public Entite entite() {
        return entite;
    }

    /** Tables de la requête : les traductions de filtres y ajoutent leurs jointures. */
    public Jointures jointures() {
        return jointures;
    }

    /** Colonne de la table de l'entité, qualifiée par son alias. */
    public String colonne(String nom) {
        return jointures.racine().colonne(nom);
    }

    public Requete si(Fragment condition) {
        return si(condition, condition);
    }

    /**
     * Condition écrite de deux façons équivalentes : {@code ensemble}, que la base calcule d'avance pour toute la table
     * (compter, trier), et {@code ligneALigne}, qu'elle évalue sur les seules lignes parcourues (trouver une page).
     */
    public Requete si(Fragment ensemble, Fragment ligneALigne) {
        conditions.add(new Condition(ensemble, ligneALigne));
        return this;
    }

    public Requete drapeau(Fragment condition) {
        drapeaux.add(condition);
        return this;
    }

    /** Ajoute une clé de tri ; l'ordre de création départage toujours à la fin. */
    public Requete trier(Fragment valeur, boolean decroissante) {
        ordre.add(new Cle(valeur, decroissante));
        return this;
    }

    public Requete tranche(int nombre, long aPartirDe) {
        this.limite = nombre;
        this.decalage = aPartirDe;
        this.total = null;
        this.trouvees = null;
        return this;
    }

    /** Tranche d'une requête dont on connaît le nombre d'enregistrements : la page se cherche depuis le bout le plus proche. */
    public Requete page(int nombre, long aPartirDe, long total) {
        tranche(nombre, aPartirDe);
        this.total = total;
        return this;
    }

    /** Page au-delà du dernier enregistrement. */
    boolean horsDesPages() {
        return total != null && decalage >= total;
    }

    boolean estUnePage() {
        return total != null || trouvees != null;
    }

    /** « SELECT identifiant, nombre total … » d'une tranche, en un seul passage sur la table : voir {@link Magasin#chercher}. */
    Fragment tranchePuisTotal() {
        return Fragment.assembler("SELECT ", colonne(Nommage.ID), ", count(*) OVER ()", source(), ordonner(false, " + 0"),
                " LIMIT " + limite + " OFFSET " + decalage);
    }

    /** La tranche est déjà trouvée : ces enregistrements-là, dans l'ordre de la requête. */
    void trouvees(List<String> identifiants) {
        trouvees = Fragment.de(colonne(Nommage.ID) + " = ANY (CAST(? AS uuid[]))").avec(Identifiants.tableau(identifiants));
    }

    List<Fragment> drapeaux() {
        return drapeaux;
    }

    /** « FROM … WHERE … » : à assembler après toutes les traductions, qui ajoutent des jointures. */
    Fragment source() {
        return source(Fragment.et(conditions.stream().map(Condition::ensemble).toList()));
    }

    private Fragment source(Fragment condition) {
        return Fragment.assembler(" FROM ", jointures.origine(), jointures.sql(), " WHERE ", condition);
    }

    /**
     * « FROM … WHERE … ORDER BY … » des seules lignes de la page. Leurs identifiants sont cherchés d'abord, seuls : ce que
     * la base calcule pour chaque ligne rendue (drapeaux, relations vers plusieurs éléments) ne l'est pas pour les
     * lignes passées. À assembler après les drapeaux et le tri, comme {@link #source}.
     */
    Fragment sourceDeLaPage() {
        if (trouvees != null) {
            return Fragment.assembler(source(trouvees), ordonner(false, ""));
        }
        long nombre = Math.min(limite, total - decalage);
        long apres = total - decalage - nombre;
        boolean aLEnvers = apres < decalage;
        long passees = Math.min(apres, decalage);
        boolean parcourir = ordre.isEmpty() && total > PARCOURS && passees < PARCOURS;
        Fragment condition = Fragment.et(conditions.stream().map(parcourir ? Condition::ligneALigne : Condition::ensemble).toList());
        // « + 0 » : peu d'enregistrements retenus, les trier coûte moins que suivre l'index de l'ordre de création pour les trouver.
        Fragment cherchees = Fragment.assembler("SELECT ", colonne(Nommage.ID), source(condition), ordonner(aLEnvers, total <= PARCOURS ? " + 0" : ""),
                " LIMIT " + nombre + " OFFSET " + passees);
        return Fragment.assembler(source(Fragment.assembler(colonne(Nommage.ID), " = ANY (ARRAY(", cherchees, "))")), ordonner(false, ""));
    }

    private Fragment ordonner(boolean aLEnvers, String calcul) {
        List<Object> morceaux = new ArrayList<>();
        morceaux.add(" ORDER BY ");
        for (Cle cle : ordre) {
            morceaux.add(cle.sql(aLEnvers));
            morceaux.add(", ");
        }
        morceaux.add(colonne(Nommage.ORDRE) + calcul + (aLEnvers ? " DESC" : ""));
        return Fragment.assembler(morceaux.toArray());
    }

    Fragment suite() {
        return limite == null ? ordonner(false, "") : Fragment.assembler(ordonner(false, ""), " LIMIT " + limite + " OFFSET " + decalage);
    }
}
