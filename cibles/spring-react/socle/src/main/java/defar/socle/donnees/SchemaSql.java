package defar.socle.donnees;

import static defar.socle.donnees.Nommage.citer;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import defar.socle.modele.Entite;
import defar.socle.modele.ErreurModele;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.SorteRelation;
import defar.socle.modele.TypeAttribut;

/**
 * Schéma PostgreSQL d'une application, déduit de son modèle : une table par entité, des tables de
 * liaison pour les relations à plusieurs-plusieurs, les tables du système. Les noms suivent
 * {@link Nommage}. Le schéma est rendu comme une suite d'instructions, à exécuter dans l'ordre dans une
 * base vide (les migrations d'une version à l'autre sont l'affaire de la fabrication).
 *
 * <p>Choix :
 * <ul>
 * <li>les contraintes d'une donnée valide (obligatoire, longueur, bornes) restent au moteur, qui les
 * signale toutes ensemble avec les messages du modèle ; la base garde ce qui protège l'intégrité :
 * clés étrangères, unicité, codes d'une énumération ;</li>
 * <li>les clés étrangères sont vérifiées à la fin de la transaction ({@code DEFERRABLE INITIALLY
 * DEFERRED}) : deux entités peuvent se désigner l'une l'autre, et un jeu de données se charge dans
 * n'importe quel ordre ;</li>
 * <li>l'unicité d'un attribut ne porte que sur les enregistrements vivants quand l'entité a la
 * suppression logique (index partiel).</li>
 * </ul>
 */
public final class SchemaSql {

    private final Modele modele;
    private final Set<String> nomsDesTables = new HashSet<>();
    private final List<String> tables = new ArrayList<>();
    private final List<String> index = new ArrayList<>();
    private final List<String> clesEtrangeres = new ArrayList<>();

    private SchemaSql(Modele modele) {
        this.modele = modele;
    }

    /** Instructions qui créent le schéma complet, dans l'ordre d'exécution. */
    public static List<String> instructions(Modele modele) {
        SchemaSql schema = new SchemaSql(modele);
        schema.systeme();
        modele.entites().values().forEach(schema::entite);
        List<String> instructions = new ArrayList<>();
        instructions.add("CREATE SEQUENCE " + citer(Nommage.SEQUENCE_ORDRE));
        // Tri des listes : ordre de la langue de l'application, sans tenir compte de la casse ni des accents
        // (comme localeCompare(…, { sensitivity: 'base' }) du moteur de référence).
        instructions.add("CREATE COLLATION " + citer(Nommage.COLLATION_TRI) + " (provider = icu, locale = "
                + litteral(modele.app().langue() + "-u-ks-level1") + ", deterministic = false)");
        instructions.addAll(schema.tables);
        instructions.addAll(schema.index);
        instructions.addAll(schema.clesEtrangeres);
        return List.copyOf(instructions);
    }

    /**
     * Instructions qui suppriment ce que {@link #instructions} crée, si cela existe : en mode essai, le
     * schéma est refait à chaque démarrage, le modèle ayant pu changer.
     */
    public static List<String> suppression(Modele modele) {
        SchemaSql schema = new SchemaSql(modele);
        schema.systeme();
        modele.entites().values().forEach(schema::entite);
        List<String> instructions = new ArrayList<>();
        schema.nomsDesTables.stream().sorted().forEach(table -> instructions.add("DROP TABLE IF EXISTS " + citer(table) + " CASCADE"));
        instructions.add("DROP SEQUENCE IF EXISTS " + citer(Nommage.SEQUENCE_ORDRE));
        instructions.add("DROP COLLATION IF EXISTS " + citer(Nommage.COLLATION_TRI));
        return List.copyOf(instructions);
    }

    /** Noms de toutes les tables du schéma (entités, liaisons, système). */
    public static List<String> tables(Modele modele) {
        SchemaSql schema = new SchemaSql(modele);
        schema.systeme();
        modele.entites().values().forEach(schema::entite);
        return schema.nomsDesTables.stream().sorted().toList();
    }

    /** Le schéma complet en un seul script. */
    public static String script(Modele modele) {
        return instructions(modele).stream().map(instruction -> instruction + ";\n").collect(Collectors.joining());
    }

    // ---------------------------------------------------------------- entités

    private void entite(Entite entite) {
        String table = Nommage.table(entite);
        // nom de colonne → membre qui l'a pris, pour refuser deux membres que la convention confond
        Map<String, String> prises = new HashMap<>();
        for (String technique : List.of(Nommage.ID, Nommage.ORDRE, Nommage.VERSION, Nommage.SUPPRIME, Nommage.CREE_PAR, Nommage.CREE_LE,
                Nommage.MODIFIE_PAR, Nommage.MODIFIE_LE)) {
            prises.put(technique, technique);
        }
        List<String> colonnes = new ArrayList<>();
        colonnes.add(citer(Nommage.ID) + " uuid PRIMARY KEY");
        colonnes.add(citer(Nommage.ORDRE) + " bigint NOT NULL DEFAULT nextval('" + Nommage.SEQUENCE_ORDRE + "')");
        colonnes.add(citer(Nommage.VERSION) + " integer NOT NULL DEFAULT 1");
        boolean suppressionLogique = entite.comportements().suppressionLogique();
        if (suppressionLogique) {
            colonnes.add(citer(Nommage.SUPPRIME) + " boolean NOT NULL DEFAULT false");
        }
        if (entite.comportements().audit()) {
            colonnes.add(citer(Nommage.CREE_PAR) + " text");
            colonnes.add(citer(Nommage.CREE_LE) + " timestamptz");
            colonnes.add(citer(Nommage.MODIFIE_PAR) + " text");
            colonnes.add(citer(Nommage.MODIFIE_LE) + " timestamptz");
        }
        index.add("CREATE INDEX " + citer(Nommage.objet("ix", table, Nommage.ORDRE)) + " ON " + citer(table) + " (" + citer(Nommage.ORDRE) + ")");
        String vivants = suppressionLogique ? " WHERE NOT " + citer(Nommage.SUPPRIME) : "";

        for (Membre membre : entite.membres().values()) {
            if (membre.estCalcule()) {
                continue; // un attribut calculé n'est pas enregistré
            }
            if (membre.relation() == SorteRelation.MANY_TO_MANY) {
                if (modele.porteLaRelation(entite, membre)) {
                    liaison(entite, membre);
                }
                continue;
            }
            if (membre.estRelation() && !modele.porteLaRelation(entite, membre)) {
                continue; // la relation est portée par l'autre côté
            }
            String colonne = Nommage.colonne(membre);
            String deja = prises.put(colonne, membre.nom());
            if (deja != null) {
                throw new ErreurModele("entité « " + entite.ref() + " » : « " + deja + " » et « " + membre.nom() + " » donnent la même colonne « " + colonne + " »");
            }
            colonnes.add(citer(colonne) + " " + TypeSql.de(membre).sql() + codesPermis(table, colonne, membre));
            if (membre.estRelation()) {
                cleEtrangere(table, colonne, Nommage.table(modele.entite(membre.cible())), "");
                // Pas d'unicité sur une relation un-à-un : le moteur de référence ne la contrôle pas.
                indexer(table, colonne, false, "");
            } else if (membre.type().estFichier()) {
                cleEtrangere(table, colonne, Nommage.TABLE_FICHIERS, "");
                indexer(table, colonne, false, "");
            } else if (membre.unique()) {
                indexer(table, colonne, true, vivants);
            }
        }
        tables.add(creation(table, colonnes));
    }

    /** Contrainte qui limite un attribut d'énumération aux codes de son énumération. */
    private String codesPermis(String table, String colonne, Membre membre) {
        if (membre.type() != TypeAttribut.ENUM) {
            return "";
        }
        var enumeration = modele.enumerations().get(membre.enumeration());
        if (enumeration == null) {
            throw new ErreurModele("énumération inconnue : " + membre.enumeration());
        }
        String codes = enumeration.codes().stream().map(SchemaSql::litteral).collect(Collectors.joining(", "));
        return " CONSTRAINT " + citer(Nommage.objet("ck", table, colonne)) + " CHECK (" + citer(colonne) + " IN (" + codes + "))";
    }

    /** Table de liaison : une ligne par enregistrement désigné, dans l'ordre où la relation les donne. */
    private void liaison(Entite entite, Membre relation) {
        String table = Nommage.tableDeLiaison(entite, relation);
        tables.add(creation(table, List.of(
                citer(Nommage.LIAISON_SOURCE) + " uuid NOT NULL",
                citer(Nommage.LIAISON_CIBLE) + " uuid NOT NULL",
                citer(Nommage.LIAISON_RANG) + " integer NOT NULL",
                "PRIMARY KEY (" + citer(Nommage.LIAISON_SOURCE) + ", " + citer(Nommage.LIAISON_CIBLE) + ")")));
        cleEtrangere(table, Nommage.LIAISON_SOURCE, Nommage.table(entite), " ON DELETE CASCADE");
        cleEtrangere(table, Nommage.LIAISON_CIBLE, Nommage.table(modele.entite(relation.cible())), "");
        indexer(table, Nommage.LIAISON_CIBLE, false, "");
    }

    // ---------------------------------------------------------------- tables du système

    /**
     * Tables du système, calquées sur celles du moteur de référence ({@code _events}, {@code _approvals},
     * {@code _notifications}, {@code _failures}, {@code _files}). Les étapes d'un
     * circuit sont en {@code jsonb} (on y cherche les approbateurs) ; la charge d'un événement et les erreurs
     * d'un échec en {@code json}, qui garde l'ordre des champs tel qu'il a été écrit. L'enregistrement d'un
     * événement ou d'une notification est un texte : un tiers peut le désigner par un identifiant quelconque.
     */
    private void systeme() {
        String ordre = citer("rang") + " bigint NOT NULL DEFAULT nextval('" + Nommage.SEQUENCE_ORDRE + "')";
        tables.add(creation(Nommage.TABLE_FICHIERS, List.of(
                citer(Nommage.ID) + " uuid PRIMARY KEY",
                citer("nom") + " text NOT NULL",
                citer("type_contenu") + " text NOT NULL",
                citer("taille") + " bigint NOT NULL",
                citer("contenu") + " bytea NOT NULL",
                citer("depose_par") + " text",
                citer("depose_le") + " timestamptz NOT NULL")));
        tables.add(creation(Nommage.TABLE_EVENEMENTS, List.of(
                citer(Nommage.ID) + " uuid PRIMARY KEY",
                ordre,
                citer("evenement") + " text NOT NULL",
                citer("version") + " integer NOT NULL",
                citer("entite") + " text",
                citer("enregistrement") + " text",
                citer("charge") + " json NOT NULL",
                citer("emis_le") + " timestamptz NOT NULL",
                citer("livre") + " boolean NOT NULL DEFAULT false")));
        // La livraison et la reprise périodique lisent les événements en attente, dans l'ordre d'émission.
        index.add("CREATE INDEX " + citer("ix_" + Nommage.TABLE_EVENEMENTS + "_en_attente") + " ON " + citer(Nommage.TABLE_EVENEMENTS)
                + " (" + citer("rang") + ") WHERE NOT " + citer("livre"));
        tables.add(creation(Nommage.TABLE_APPROBATIONS, List.of(
                citer(Nommage.ID) + " uuid PRIMARY KEY",
                ordre,
                citer("entite") + " text NOT NULL",
                citer("enregistrement") + " uuid NOT NULL",
                citer("workflow") + " text NOT NULL",
                citer("transition") + " text NOT NULL",
                citer("circuit") + " text NOT NULL",
                citer("statut") + " text NOT NULL",
                citer("ouverte_par") + " text",
                citer("ouverte_le") + " timestamptz NOT NULL",
                citer("close_par") + " text",
                citer("close_le") + " timestamptz",
                citer("etapes") + " jsonb NOT NULL")));
        indexer(Nommage.TABLE_APPROBATIONS, "enregistrement", false, "");
        indexer(Nommage.TABLE_APPROBATIONS, "statut", false, "");
        tables.add(creation(Nommage.TABLE_NOTIFICATIONS, List.of(
                citer(Nommage.ID) + " uuid PRIMARY KEY",
                ordre,
                citer("destinataire") + " text NOT NULL",
                citer("modele") + " text NOT NULL",
                citer("libelle") + " text",
                citer("canaux") + " jsonb NOT NULL",
                citer("sujet") + " text",
                citer("corps") + " text",
                citer("entite") + " text",
                citer("enregistrement") + " text",
                citer("ecran") + " text",
                citer("emise_le") + " timestamptz NOT NULL",
                citer("lue") + " boolean NOT NULL DEFAULT false")));
        indexer(Nommage.TABLE_NOTIFICATIONS, "destinataire", false, "");
        tables.add(creation(Nommage.TABLE_ECHECS, List.of(
                citer(Nommage.ID) + " uuid PRIMARY KEY",
                ordre,
                citer("abonnement") + " text NOT NULL",
                citer("evenement") + " text NOT NULL",
                citer("evenement_id") + " uuid NOT NULL",
                citer("survenu_le") + " timestamptz NOT NULL",
                citer("code") + " text NOT NULL",
                citer("message") + " text",
                citer("erreurs") + " json NOT NULL")));
    }

    // ---------------------------------------------------------------- instructions

    private String creation(String table, List<String> colonnes) {
        if (!nomsDesTables.add(table)) {
            throw new ErreurModele("deux tables portent le nom « " + table + " » : la convention de nommage confond deux éléments du modèle");
        }
        return "CREATE TABLE " + citer(table) + " (\n  " + String.join(",\n  ", colonnes) + "\n)";
    }

    private void indexer(String table, String colonne, boolean unique, String condition) {
        index.add("CREATE " + (unique ? "UNIQUE " : "") + "INDEX " + citer(Nommage.objet(unique ? "ux" : "ix", table, colonne))
                + " ON " + citer(table) + " (" + citer(colonne) + ")" + condition);
    }

    private void cleEtrangere(String table, String colonne, String cible, String action) {
        clesEtrangeres.add("ALTER TABLE " + citer(table) + " ADD CONSTRAINT " + citer(Nommage.objet("fk", table, colonne))
                + " FOREIGN KEY (" + citer(colonne) + ") REFERENCES " + citer(cible) + " (" + citer(Nommage.ID) + ")" + action
                + " DEFERRABLE INITIALLY DEFERRED");
    }

    /** Littéral de texte : le DDL n'admet pas de paramètre lié ; les codes viennent du modèle validé. */
    private static String litteral(String texte) {
        return "'" + texte.replace("'", "''") + "'";
    }
}
