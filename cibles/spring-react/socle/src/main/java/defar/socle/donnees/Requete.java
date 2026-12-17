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

    private final Entite entite;
    private final Jointures jointures;
    private final List<Fragment> conditions = new ArrayList<>();
    private final List<Fragment> drapeaux = new ArrayList<>();
    private final List<Fragment> ordre = new ArrayList<>();
    private Integer limite;
    private long decalage;

    public Requete(Modele modele, Entite entite) {
        this.entite = entite;
        this.jointures = new Jointures(modele, entite);
        if (entite.comportements().suppressionLogique()) {
            conditions.add(Fragment.de("NOT " + colonne(Nommage.SUPPRIME)));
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
        conditions.add(condition);
        return this;
    }

    public Requete drapeau(Fragment condition) {
        drapeaux.add(condition);
        return this;
    }

    /** Ajoute une clé de tri (« expression ASC|DESC ») ; l'ordre de création départage toujours à la fin. */
    public Requete trier(Fragment cle) {
        ordre.add(cle);
        return this;
    }

    public Requete tranche(int nombre, long aPartirDe) {
        this.limite = nombre;
        this.decalage = aPartirDe;
        return this;
    }

    List<Fragment> drapeaux() {
        return drapeaux;
    }

    /** « FROM … WHERE … » : à assembler après toutes les traductions, qui ajoutent des jointures. */
    Fragment source() {
        return Fragment.assembler(" FROM ", jointures.origine(), jointures.sql(), " WHERE ", Fragment.et(conditions));
    }

    Fragment suite() {
        List<Object> morceaux = new ArrayList<>();
        morceaux.add(" ORDER BY ");
        for (Fragment cle : ordre) {
            morceaux.add(cle);
            morceaux.add(", ");
        }
        morceaux.add(colonne(Nommage.ORDRE));
        if (limite != null) {
            morceaux.add(" LIMIT " + limite + " OFFSET " + decalage);
        }
        return Fragment.assembler(morceaux.toArray());
    }
}
