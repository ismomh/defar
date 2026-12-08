using System.Text;
using Defar.Socle.Json;
using Defar.Socle.Modele;

namespace Defar.Socle.Donnees;

/// <summary>Famille d'une colonne : ce qui se compare à quoi, en base comme en mémoire.</summary>
public enum Famille { Texte, Nombre, Booleen, Date, Instant, Heure, Identifiant, Fichier }

/// <summary>Correspondance des types du modèle et de PostgreSQL (docs/cibles/spring-react.md, « Base de données »).</summary>
public static class TypesSql
{
    public static Famille FamilleDe(Attribut a) => a.Type switch
    {
        "text" or "email" or "phone" or "url" or "enum" => Famille.Texte,
        "integer" or "decimal" or "amount" => Famille.Nombre,
        "boolean" => Famille.Booleen,
        "date" => Famille.Date,
        "datetime" => Famille.Instant,
        "time" => Famille.Heure,
        "file" or "image" => Famille.Fichier,
        _ => throw new NotSupportedException($"type d'attribut inconnu : « {a.Type} »"),
    };

    public static string TypeColonne(Attribut a) => a.Type switch
    {
        "text" or "email" or "phone" or "url" or "enum" => "text",
        "integer" => "bigint",
        "decimal" or "amount" => "numeric",
        "boolean" => "boolean",
        "date" => "date",
        "time" => "time",
        "datetime" => "timestamptz",
        "file" or "image" => "uuid",
        _ => throw new NotSupportedException($"type d'attribut inconnu : « {a.Type} »"),
    };
}

/// <summary>Quel côté d'une relation porte les identifiants (docs/modele-resolu.md, « Côté porteur »).</summary>
public static class Porteur
{
    public static bool PorteLaRelation(Entite entite, Relation relation) => relation.Cardinalite switch
    {
        "manyToOne" => true,
        "oneToMany" => false,
        _ => relation.Inverse is null
             || string.CompareOrdinal($"{entite.Reference}.{relation.Name}", $"{relation.Target}.{relation.Inverse}") < 0,
    };

    /// <summary>Le membre est-il une colonne de la table de l'entité ?</summary>
    public static bool EstStocke(Entite entite, Membre membre) => membre switch
    {
        Attribut a => !a.EstCalcule,
        Relation r => r.VersUn && PorteLaRelation(entite, r),
        _ => false,
    };
}

/// <summary>Schéma de la base : tables (entités, liaisons, système), dans l'ordre de création.</summary>
public sealed record SchemaBase(string LangueDuTri, IReadOnlyList<TableSql> Tables);

public sealed record TableSql(string Nom, IReadOnlyList<ColonneSql> Colonnes, IReadOnlyList<string> ClePrimaire,
    IReadOnlyList<IndexSql> Index, IReadOnlyList<CleEtrangereSql> ClesEtrangeres);

/// <summary>Colonne : type SQL, obligation pour la base, valeur par défaut SQL, codes permis d'une énumération.</summary>
public sealed record ColonneSql(string Nom, string Type, bool NonNul = false, string? Defaut = null, IReadOnlyList<string>? Codes = null);

public sealed record IndexSql(string Nom, string Colonne, bool Unique, string Condition);

public sealed record CleEtrangereSql(string Nom, string Colonne, string Cible, bool Cascade);

/// <summary>
/// Schéma PostgreSQL déduit du modèle (docs/cibles/spring-react.md, « Base de données » et
/// « Correspondance modèle → base ») : une table par entité, colonnes typées toujours facultatives pour la
/// base, énumérations contrôlées par <c>CHECK</c>, index (ordre, relations, fichiers ; unicité partielle avec la
/// suppression logique), clés étrangères vérifiées au <c>COMMIT</c>, tables de liaison, tables du système,
/// séquence <c>defar_ordre</c> et collation <c>defar_tri</c>.
/// </summary>
public static class SchemaSql
{
    public const string Sequence = "defar_ordre";
    public const string Collation = "defar_tri";
    public const string TableFichiers = "defar_fichier";
    public const string TableEvenements = "defar_evenement";
    public const string TableApprobations = "defar_approbation";
    public const string TableNotifications = "defar_notification";
    public const string TableEchecs = "defar_echec";
    public const string TableUtilisateurs = "defar_utilisateur";

    /// <summary>
    /// Version des tables du système (docs/cibles/spring-react.md, « Tables du système et outil ») : 1, les tables du
    /// moteur de référence (fichiers, événements, approbations, notifications, échecs) ; 2, plus l'annuaire de la
    /// production <c>defar_utilisateur</c>. Écrite dans l'en-tête de chaque migration : une base créée par un socle plus
    /// ancien reçoit les tables qui lui manquent dans la migration suivante, même si le modèle n'a pas changé.
    /// </summary>
    public const int VersionSysteme = 2;

    private static readonly string[] ColonnesTechniques =
        ["id", "_ordre", "_version", "_supprime", "_cree_par", "_cree_le", "_modifie_par", "_modifie_le"];

    public static SchemaBase Schema(ModeleResolu modele) => Schema(modele, VersionSysteme);

    /// <summary>Schéma du modèle avec les tables du système d'une version donnée (1 à <see cref="VersionSysteme"/>).</summary>
    public static SchemaBase Schema(ModeleResolu modele, int versionSysteme)
    {
        if (versionSysteme < 1 || versionSysteme > VersionSysteme)
            throw new ArgumentOutOfRangeException(nameof(versionSysteme), $"version des tables du système inconnue : {versionSysteme} (1 à {VersionSysteme})");
        var tables = new OrderedDictionary<string, TableSql>(StringComparer.Ordinal);
        void Ajouter(TableSql table)
        {
            if (!tables.TryAdd(table.Nom, table))
                throw new ErreurModele($"deux tables portent le nom « {table.Nom} » : la convention de nommage confond deux éléments du modèle");
        }

        foreach (var table in TablesDuSysteme(versionSysteme)) Ajouter(table);
        foreach (var entite in modele.Entites.Values)
        {
            var table = NomsSql.Table(entite);
            var prises = ColonnesTechniques.ToDictionary(c => c, c => c, StringComparer.Ordinal);
            var colonnes = new List<ColonneSql>
            {
                new("id", "uuid", true),
                new("_ordre", "bigint", true, $"nextval('{Sequence}')"),
                new("_version", "integer", true, "1"),
            };
            if (entite.Behaviors.SoftDelete) colonnes.Add(new("_supprime", "boolean", true, "false"));
            if (entite.Behaviors.Audit)
                colonnes.AddRange([new("_cree_par", "text"), new("_cree_le", "timestamptz"), new("_modifie_par", "text"), new("_modifie_le", "timestamptz")]);
            var index = new List<IndexSql> { Index(table, "_ordre", false, "") };
            var cles = new List<CleEtrangereSql>();
            var vivants = entite.Behaviors.SoftDelete ? "NOT \"_supprime\"" : "";

            foreach (var membre in entite.Membres)
            {
                if (membre is Attribut { EstCalcule: true }) continue;
                if (membre is Relation { Cardinalite: "manyToMany" } m2m)
                {
                    if (Porteur.PorteLaRelation(entite, m2m)) Ajouter(Liaison(modele, entite, m2m));
                    continue;
                }
                if (membre is Relation r && !Porteur.PorteLaRelation(entite, r)) continue;
                var colonne = NomsSql.Colonne(membre);
                if (!prises.TryAdd(colonne, membre.Name))
                    throw new ErreurModele($"entité « {entite.Reference} » : « {prises[colonne]} » et « {membre.Name} » donnent la même colonne « {colonne} »");
                switch (membre)
                {
                    case Relation relation:
                        colonnes.Add(new(colonne, "uuid"));
                        cles.Add(Cle(table, colonne, NomsSql.Table(relation.Target), false));
                        index.Add(Index(table, colonne, false, ""));
                        break;
                    case Attribut a:
                        colonnes.Add(new(colonne, TypesSql.TypeColonne(a), Codes: CodesPermis(modele, a)));
                        if (a.Type is "file" or "image")
                        {
                            cles.Add(Cle(table, colonne, TableFichiers, false));
                            index.Add(Index(table, colonne, false, ""));
                        }
                        else if (a.Options.Unique) index.Add(Index(table, colonne, true, vivants));
                        break;
                }
            }
            Ajouter(new TableSql(table, colonnes, ["id"], index, cles));
        }
        return new SchemaBase(modele.App.Locale.Language, tables.Values.ToList());
    }

    private static IReadOnlyList<string>? CodesPermis(ModeleResolu modele, Attribut a)
    {
        if (a.Type != "enum") return null;
        if (a.Enum is null || !modele.Enums.TryGetValue(a.Enum, out var enumeration))
            throw new ErreurModele($"énumération inconnue : « {a.Enum} »");
        return enumeration.Values.Select(v => v.Code).ToList();
    }

    /// <summary>Table de liaison : une ligne par enregistrement désigné, dans l'ordre où la relation les donne.</summary>
    private static TableSql Liaison(ModeleResolu modele, Entite entite, Relation relation)
    {
        var table = NomsSql.TableDeLiaison(entite, relation);
        return new TableSql(table,
            [new("source_id", "uuid", true), new("cible_id", "uuid", true), new("rang", "integer", true)],
            ["source_id", "cible_id"],
            [Index(table, "cible_id", false, "")],
            [Cle(table, "source_id", NomsSql.Table(entite), true), Cle(table, "cible_id", NomsSql.Table(relation.Target), false)]);
    }

    /// <summary>
    /// Tables du système (fichiers, journal des événements, circuits d'approbation, notifications, échecs des réactions ;
    /// depuis la version 2, l'annuaire de la production).
    /// </summary>
    private static IEnumerable<TableSql> TablesDuSysteme(int version)
    {
        ColonneSql id = new("id", "uuid", true);
        ColonneSql rang = new("rang", "bigint", true, $"nextval('{Sequence}')");
        ColonneSql R(string nom, string type) => new(nom, type, true);
        ColonneSql F(string nom, string type) => new(nom, type);
        yield return new TableSql(TableFichiers,
            [id, R("nom", "text"), R("type_contenu", "text"), R("taille", "bigint"), F("contenu", "bytea"), F("depose_par", "text"), R("depose_le", "timestamptz")],
            ["id"], [], []);
        yield return new TableSql(TableEvenements,
            [id, rang, R("evenement", "text"), R("version", "integer"), F("entite", "text"), F("enregistrement", "text"),
             R("charge", "json"), R("emis_le", "timestamptz"), new("livre", "boolean", true, "false")],
            ["id"], [new IndexSql($"ix_{TableEvenements}_en_attente", "rang", false, "NOT \"livre\"")], []);
        yield return new TableSql(TableApprobations,
            [id, rang, R("entite", "text"), R("enregistrement", "uuid"), R("workflow", "text"), R("transition", "text"), R("circuit", "text"),
             R("statut", "text"), F("ouverte_par", "text"), R("ouverte_le", "timestamptz"), F("close_par", "text"), F("close_le", "timestamptz"),
             R("etapes", "jsonb")],
            ["id"], [Index(TableApprobations, "enregistrement", false, ""), Index(TableApprobations, "statut", false, "")], []);
        yield return new TableSql(TableNotifications,
            [id, rang, R("destinataire", "text"), R("modele", "text"), F("libelle", "text"), R("canaux", "jsonb"), F("sujet", "text"),
             F("corps", "text"), F("entite", "text"), F("enregistrement", "text"), F("ecran", "text"), R("emise_le", "timestamptz"),
             new("lue", "boolean", true, "false")],
            ["id"], [Index(TableNotifications, "destinataire", false, "")], []);
        yield return new TableSql(TableEchecs,
            [id, rang, R("abonnement", "text"), R("evenement", "text"), R("evenement_id", "uuid"), R("survenu_le", "timestamptz"),
             R("code", "text"), F("message", "text"), R("erreurs", "json")],
            ["id"], [], []);
        if (version >= 2)
            // Annuaire : une ligne par identifiant de connexion (pas d'id ni de rang), libellé et rôles applicatifs du
            // dernier jeton (jsonb, cherchés par appartenance), première et dernière connexion.
            yield return new TableSql(TableUtilisateurs,
                [R("login", "text"), F("libelle", "text"), R("roles", "jsonb"), R("premiere_connexion", "timestamptz"),
                 R("derniere_connexion", "timestamptz")],
                ["login"], [], []);
    }

    private static IndexSql Index(string table, string colonne, bool unique, string condition) =>
        new(NomsSql.Objet(unique ? "ux" : "ix", table, colonne), colonne, unique, condition);

    private static CleEtrangereSql Cle(string table, string colonne, string cible, bool cascade) =>
        new(NomsSql.Objet("fk", table, colonne), colonne, cible, cascade);

    // ------------------------------------------------------------------ rendu SQL

    /// <summary>Instructions qui créent le schéma complet, dans l'ordre d'exécution.</summary>
    public static IReadOnlyList<string> Instructions(ModeleResolu modele) => Instructions(Schema(modele));

    public static IReadOnlyList<string> Instructions(ModeleResolu modele, int versionSysteme) => Instructions(Schema(modele, versionSysteme));

    public static IReadOnlyList<string> Instructions(SchemaBase schema)
    {
        var instructions = new List<string>
        {
            $"CREATE SEQUENCE {G(Sequence)}",
            CreationCollation(schema.LangueDuTri),
        };
        instructions.AddRange(schema.Tables.Select(CreationTable));
        foreach (var table in schema.Tables) instructions.AddRange(table.Index.Select(i => CreationIndex(table.Nom, i)));
        foreach (var table in schema.Tables) instructions.AddRange(table.ClesEtrangeres.Select(c => CreationCle(table.Nom, c)));
        return instructions;
    }

    public static string CreationIndex(string table, IndexSql i) =>
        $"CREATE {(i.Unique ? "UNIQUE " : "")}INDEX {G(i.Nom)} ON {G(table)} ({G(i.Colonne)})" + (i.Condition.Length == 0 ? "" : $" WHERE {i.Condition}");

    public static string CreationCle(string table, CleEtrangereSql c) =>
        $"ALTER TABLE {G(table)} ADD CONSTRAINT {G(c.Nom)} FOREIGN KEY ({G(c.Colonne)}) REFERENCES {G(c.Cible)} (\"id\")" +
        (c.Cascade ? " ON DELETE CASCADE" : "") + " DEFERRABLE INITIALLY DEFERRED";

    /// <summary>
    /// Collation du tri des listes : ordre de la langue de l'application, sans tenir compte de la casse ni des
    /// accents (ICU, force primaire, non déterministe).
    /// </summary>
    public static string CreationCollation(string langue) =>
        $"CREATE COLLATION {G(Collation)} (provider = icu, locale = '{Valeurs.Echapper(langue + "-u-ks-level1")}', deterministic = false)";

    public static string CreationTable(TableSql table)
    {
        var lignes = table.Colonnes.Select(c => DefinitionColonne(table, c)).ToList();
        if (table.ClePrimaire.Count != 1) lignes.Add($"PRIMARY KEY ({string.Join(", ", table.ClePrimaire.Select(G))})");
        return $"CREATE TABLE {G(table.Nom)} (\n  {string.Join(",\n  ", lignes)}\n)";
    }

    /// <summary>Définition d'une colonne dans sa table (création de la table ou <c>ADD COLUMN</c>).</summary>
    public static string DefinitionColonne(TableSql table, ColonneSql c)
    {
        var sb = new StringBuilder($"{G(c.Nom)} {c.Type}");
        if (table.ClePrimaire.Count == 1 && table.ClePrimaire[0] == c.Nom) sb.Append(" PRIMARY KEY");
        else if (c.NonNul) sb.Append(" NOT NULL");
        if (c.Defaut is not null) sb.Append($" DEFAULT {c.Defaut}");
        if (c.Codes is not null)
            sb.Append($" CONSTRAINT {G(NomsSql.Objet("ck", table.Nom, c.Nom))} CHECK ({G(c.Nom)} IN ({string.Join(", ", c.Codes.Select(x => $"'{Valeurs.Echapper(x)}'"))}))");
        return sb.ToString();
    }

    /// <summary>Le schéma complet, en un texte SQL (migration initiale).</summary>
    public static string Script(ModeleResolu modele) => string.Concat(Instructions(modele).Select(i => i + ";\n"));

    private static string G(string identifiant) => NomsSql.Guillemets(identifiant);
}
