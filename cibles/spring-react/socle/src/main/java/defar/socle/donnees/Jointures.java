package defar.socle.donnees;

import static defar.socle.donnees.Nommage.citer;

import java.util.LinkedHashMap;
import java.util.Map;

import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;

/**
 * Tables d'une requête sur une entité : la table de l'entité (alias {@code t0}) et les tables atteintes
 * en suivant des relations vers un enregistrement, jointes à la demande. Les jointures sont externes :
 * une relation vide laisse l'enregistrement dans le résultat, avec des valeurs vides au bout du chemin.
 * Un même chemin n'est joint qu'une fois, quel que soit le nombre de conditions et de tris qui le lisent.
 */
public final class Jointures {

    /**
     * Table de la requête.
     *
     * @param chemin relations suivies depuis l'entité de la requête (« salle.type »), vide pour celle-ci
     * @param alias  alias de la table dans la requête
     * @param entite entité que la table enregistre
     */
    public record Etape(String chemin, String alias, Entite entite) {

        /** Colonne de cette table, qualifiée par son alias. */
        public String colonne(String nom) {
            return alias + "." + citer(nom);
        }
    }

    /**
     * Requête jointe à chaque enregistrement, une ligne par élément rattaché (les étapes décidées de ses circuits) : la
     * requête en compte alors une par élément, et non une par enregistrement.
     *
     * @param sql     requête qui rend {@code enregistrement} et une colonne par membre
     * @param membres membres qu'elle apporte ; un chemin qui commence par l'un d'eux le lit, sans aller plus loin
     */
    public record Elements(String sql, Map<String, Membre> membres) {
    }

    private static final String ALIAS_DES_ELEMENTS = "elt";

    private final Modele modele;
    private final Etape racine;
    private final Map<String, Etape> etapes = new LinkedHashMap<>();
    private final StringBuilder sql = new StringBuilder();
    private Elements elements;

    public Jointures(Modele modele, Entite entite) {
        this.modele = modele;
        this.racine = new Etape("", "t0", entite);
    }

    /** Table de l'entité de la requête. */
    public Etape racine() {
        return racine;
    }

    /** Joint à chaque enregistrement ses éléments rattachés ({@code null} : aucun). */
    public void joindre(Elements rattaches) {
        elements = rattaches;
    }

    /** Membre apporté par les éléments rattachés, ou {@code null}. */
    public Membre membreDesElements(String nom) {
        return elements == null ? null : elements.membres().get(nom);
    }

    /** Colonne des éléments rattachés. */
    public String colonneDesElements(String nom) {
        return ALIAS_DES_ELEMENTS + "." + citer(nom);
    }

    /** Clause FROM : « "table" t0 », et les éléments rattachés s'il y en a. */
    public String origine() {
        String table = citer(Nommage.table(racine.entite())) + " " + racine.alias();
        return elements == null ? table
                : table + " JOIN (" + elements.sql() + ") " + ALIAS_DES_ELEMENTS + " ON " + colonneDesElements("enregistrement") + " = " + racine.colonne(Nommage.ID);
    }

    /** Table atteinte en suivant, depuis une table de la requête, une relation vers un enregistrement. */
    public Etape suivre(Etape depuis, Membre relation) {
        String chemin = depuis.chemin().isEmpty() ? relation.nom() : depuis.chemin() + "." + relation.nom();
        return etapes.computeIfAbsent(chemin, c -> joindre(depuis, relation, c));
    }

    private Etape joindre(Etape depuis, Membre relation, String chemin) {
        Entite cible = modele.entite(relation.cible());
        Etape etape = new Etape(chemin, "t" + (etapes.size() + 1), cible);
        sql.append(" LEFT JOIN ").append(citer(Nommage.table(cible))).append(' ').append(etape.alias()).append(" ON ");
        if (modele.porteLaRelation(depuis.entite(), relation)) {
            sql.append(etape.colonne(Nommage.ID)).append(" = ").append(depuis.colonne(Nommage.colonne(relation)));
        } else {
            // Relation un-à-un portée par l'autre côté : l'enregistrement vivant qui désigne celui-ci.
            sql.append(etape.colonne(Nommage.colonne(cible.membre(relation.inverse())))).append(" = ").append(depuis.colonne(Nommage.ID));
            if (cible.comportements().suppressionLogique()) {
                sql.append(" AND NOT ").append(etape.colonne(Nommage.SUPPRIME));
            }
        }
        return etape;
    }

    /** Clauses LEFT JOIN des tables atteintes jusqu'ici, à écrire après {@link #origine()}. */
    public String sql() {
        return sql.toString();
    }
}
