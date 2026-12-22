package defar.socle.donnees;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.zip.CRC32;

import defar.socle.modele.Entite;
import defar.socle.modele.Membre;

/**
 * Convention de nommage de la base de données (détaillée dans AVANCEMENT.md) : les noms se déduisent du
 * modèle, sans table de correspondance.
 *
 * <ul>
 * <li>table d'une entité : {@code <module>_<entité>}, en minuscules séparées par des tirets bas
 * ({@code rh-socle:Agent} → {@code rh_socle_agent}) ;</li>
 * <li>colonne d'un attribut : son nom ({@code nomComplet} → {@code nom_complet}) ; d'une relation vers un
 * enregistrement, ou d'un fichier : son nom suivi de {@code _id} ;</li>
 * <li>colonnes techniques : {@code id}, puis des noms qui commencent par un tiret bas ;</li>
 * <li>table de liaison d'une relation à plusieurs-plusieurs : {@code <table>__<relation>} ;</li>
 * <li>tables du système : préfixe {@code defar_}.</li>
 * </ul>
 *
 * Un nom de plus de 63 octets (limite de PostgreSQL) est abrégé et terminé par une empreinte.
 */
public final class Nommage {

    public static final String ID = "id";
    /** Ordre de création, tous enregistrements confondus : ordre par défaut des listes. */
    public static final String ORDRE = "_ordre";
    public static final String VERSION = "_version";
    /** Marque de suppression logique (entités qui ont ce comportement). */
    public static final String SUPPRIME = "_supprime";
    public static final String CREE_PAR = "_cree_par";
    public static final String CREE_LE = "_cree_le";
    public static final String MODIFIE_PAR = "_modifie_par";
    public static final String MODIFIE_LE = "_modifie_le";

    /** Colonnes d'une table de liaison : l'enregistrement qui porte la relation, celui qu'elle désigne, son rang. */
    public static final String LIAISON_SOURCE = "source_id";
    public static final String LIAISON_CIBLE = "cible_id";
    public static final String LIAISON_RANG = "rang";

    public static final String SEQUENCE_ORDRE = "defar_ordre";
    /** Collation du tri des listes (langue de l'application, insensible à la casse et aux accents). */
    public static final String COLLATION_TRI = "defar_tri";
    /**
     * Collation des minuscules de la recherche ({@code q}) et de l'opérateur {@code in} sur des textes : la
     * collation ICU racine que PostgreSQL crée avec la grappe, pour que {@code lower} suive les règles
     * complètes d'Unicode comme {@code toLowerCase} de JavaScript (sigma final, « İ »), quels que soient
     * la locale de la base et le réglage {@code LC_CTYPE}. Qualifiée par {@code pg_catalog}.
     */
    public static final String COLLATION_MINUSCULES = "und-x-icu";
    public static final String TABLE_EVENEMENTS = "defar_evenement";
    public static final String TABLE_APPROBATIONS = "defar_approbation";
    public static final String TABLE_NOTIFICATIONS = "defar_notification";
    public static final String TABLE_ECHECS = "defar_echec";
    public static final String TABLE_FICHIERS = "defar_fichier";
    public static final String TABLE_MINUTEURS = "defar_minuteur";
    public static final String TABLE_APPELS = "defar_appel";
    public static final String TABLE_TENTATIVES = "defar_tentative";
    /** Annuaire de la production : les utilisateurs qui se sont présentés avec un jeton valide. */
    public static final String TABLE_UTILISATEURS = "defar_utilisateur";
    /** Lignes des données de référence déjà installées en production (une seule installation par ligne). */
    public static final String TABLE_DONNEES_INITIALES = "defar_donnee_initiale";
    /** Valeurs des paramètres applicatifs : une ligne par paramètre changé au moins une fois. */
    public static final String TABLE_PARAMETRES = "defar_parametre";
    /** Journal des changements des paramètres applicatifs. */
    public static final String TABLE_JOURNAL_PARAMETRES = "defar_parametre_journal";
    /** Historique des actes du cycle de vie : une ligne par acte, en ajout seul, jamais purgée (chantier 18). */
    public static final String TABLE_HISTORIQUE = "defar_historique";
    /** Journal des modifications des entités suivies : une ligne par écriture, en ajout seul, jamais purgée. */
    public static final String TABLE_MODIFICATIONS = "defar_modification";
    /**
     * Compteurs des références séquentielles : une ligne par attribut numéroté et par période (étape 8 du chantier
     * des documents) ; jamais remis en arrière.
     */
    public static final String TABLE_COMPTEURS = "defar_compteur";
    /** Lots de reprise de données : une ligne par lot contrôlé, réécrite à l'application (chantier 3, étape 3). */
    public static final String TABLE_REPRISES = "defar_reprise";
    /** Compte rendu ligne à ligne d'un lot de reprise, réécrit avec son lot. */
    public static final String TABLE_LIGNES_DE_REPRISE = "defar_reprise_ligne";
    /** Versions de l'application que la base a servies : une ligne par migration jouée. */
    public static final String TABLE_VERSIONS = "defar_version";

    /** File des courriels : une ligne par notification à envoyer, sans texte ni adresse (chantier 17). */
    public static final String TABLE_COURRIELS = "defar_courriel";
    /** Remplacements d'approbateurs absents. */
    public static final String TABLE_REMPLACEMENTS = "defar_remplacement";

    private static final int LONGUEUR_MAXIMALE = 63;
    private static final int LONGUEUR_EMPREINTE = 8;

    private Nommage() {
    }

    /** Table d'une entité. */
    public static String table(Entite entite) {
        return identifiant(entite.module(), entite.nom());
    }

    /** Colonne d'un attribut enregistré, ou d'une relation portée par l'entité. */
    public static String colonne(Membre membre) {
        boolean lien = membre.estRelation() || membre.type().estFichier();
        return colonne(membre.nom(), lien);
    }

    /** Colonne d'un membre désigné par son nom, sans son modèle (base d'une version précédente). */
    public static String colonne(String nom, boolean lien) {
        return abreger(minuscules(nom) + (lien ? "_id" : ""));
    }

    /** Table de liaison d'une relation à plusieurs-plusieurs, du côté qui la porte. */
    public static String tableDeLiaison(Entite entite, Membre relation) {
        return abreger(table(entite) + "__" + minuscules(relation.nom()));
    }

    /** Nom d'une contrainte ou d'un index : préfixe ({@code fk}, {@code ux}, {@code ix}, {@code ck}), table, colonne. */
    public static String objet(String prefixe, String table, String colonne) {
        return abreger(prefixe + "_" + table + "_" + colonne);
    }

    /** Identifiant fait de plusieurs noms du modèle. */
    public static String identifiant(String... noms) {
        StringBuilder assemble = new StringBuilder();
        for (String nom : noms) {
            assemble.append(assemble.isEmpty() ? "" : "_").append(minuscules(nom));
        }
        return abreger(assemble.toString());
    }

    /** Identifiant entre guillemets : aucun nom du modèle ne peut ainsi heurter un mot réservé de SQL. */
    public static String citer(String identifiant) {
        return '"' + identifiant.replace("\"", "\"\"") + '"';
    }

    /** « nomComplet » → « nom_complet », « rh-socle » → « rh_socle ». */
    private static String minuscules(String nom) {
        return nom.replaceAll("([a-z0-9])([A-Z])", "$1_$2").toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
    }

    private static String abreger(String identifiant) {
        if (identifiant.length() <= LONGUEUR_MAXIMALE) {
            return identifiant;
        }
        CRC32 empreinte = new CRC32();
        empreinte.update(identifiant.getBytes(StandardCharsets.UTF_8));
        String suffixe = String.format("%0" + LONGUEUR_EMPREINTE + "x", empreinte.getValue());
        return identifiant.substring(0, LONGUEUR_MAXIMALE - LONGUEUR_EMPREINTE - 1) + "_" + suffixe;
    }
}
