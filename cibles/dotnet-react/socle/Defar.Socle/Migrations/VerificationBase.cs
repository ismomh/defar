using System.Text.RegularExpressions;
using Defar.Socle.Donnees;
using Defar.Socle.Modele;
using Npgsql;

namespace Defar.Socle.Migrations;

/// <summary>Écarts de la base au schéma attendu : bloquants, puis simples avertissements (table ou colonne en trop…).</summary>
public sealed record EcartsBase(IReadOnlyList<string> Ecarts, IReadOnlyList<string> Avertissements)
{
    public bool Conforme => Ecarts.Count == 0;
}

/// <summary>
/// Vérification de la base au démarrage (production) : après les migrations, la base est comparée au schéma déduit du
/// modèle (tables, colonnes et types, obligation, index uniques, clés étrangères et leurs cibles, codes des
/// énumérations, séquence, collation). Elle attrape une décision « À DÉCIDER » oubliée comme une base retouchée à la
/// main. Une table, une colonne ou un index en trop n'est qu'un avertissement ; l'absence d'un index qui n'est pas
/// unique aussi (il ne touche que les performances).
/// </summary>
public static partial class VerificationBase
{
    private static readonly Dictionary<string, string> TypesInformationSchema = new(StringComparer.Ordinal)
    {
        ["uuid"] = "uuid", ["bigint"] = "bigint", ["integer"] = "integer", ["numeric"] = "numeric", ["boolean"] = "boolean",
        ["date"] = "date", ["time"] = "time without time zone", ["timestamptz"] = "timestamp with time zone", ["text"] = "text",
        ["json"] = "json", ["jsonb"] = "jsonb", ["bytea"] = "bytea",
    };

    [GeneratedRegex(@"'((?:[^']|'')*)'")]
    private static partial Regex Litteral();

    public static EcartsBase Verifier(string chaineConnexion, string schema, ModeleResolu modele)
    {
        using var connexion = new NpgsqlConnection(chaineConnexion);
        connexion.Open();
        return Verifier(connexion, schema, SchemaSql.Schema(modele));
    }

    public static EcartsBase Verifier(NpgsqlConnection connexion, string schema, SchemaBase attendu)
    {
        var ecarts = new List<string>();
        var avertissements = new List<string>();
        List<object?[]> Lignes(string sql)
        {
            using var commande = new NpgsqlCommand(sql, connexion);
            commande.Parameters.AddWithValue("s", schema);
            using var lecteur = commande.ExecuteReader();
            var lignes = new List<object?[]>();
            while (lecteur.Read())
            {
                var ligne = new object?[lecteur.FieldCount];
                for (var i = 0; i < ligne.Length; i++) ligne[i] = lecteur.IsDBNull(i) ? null : lecteur.GetValue(i);
                lignes.Add(ligne);
            }
            return lignes;
        }

        if (Lignes("SELECT 1 FROM information_schema.schemata WHERE schema_name = @s").Count == 0)
            return new EcartsBase([$"le schéma « {schema} » n'existe pas (aucune migration appliquée ?)"], []);
        if (Lignes($"SELECT 1 FROM information_schema.sequences WHERE sequence_schema = @s AND sequence_name = '{SchemaSql.Sequence}'").Count == 0)
            ecarts.Add($"séquence « {SchemaSql.Sequence} » absente");
        var collation = Lignes(
            "SELECT coalesce(to_jsonb(c) ->> 'colllocale', to_jsonb(c) ->> 'colliculocale') FROM pg_collation c " +
            $"JOIN pg_namespace n ON n.oid = c.collnamespace WHERE n.nspname = @s AND c.collname = '{SchemaSql.Collation}'");
        var locale = $"{attendu.LangueDuTri}-u-ks-level1";
        if (collation.Count == 0) ecarts.Add($"collation « {SchemaSql.Collation} » absente");
        else if (collation[0][0] as string != locale) ecarts.Add($"collation « {SchemaSql.Collation} » : locale « {collation[0][0]} » au lieu de « {locale} »");

        var tables = Lignes("SELECT table_name FROM information_schema.tables WHERE table_schema = @s AND table_type = 'BASE TABLE'")
            .Select(l => (string)l[0]!).ToHashSet(StringComparer.Ordinal);
        var colonnes = Lignes("SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = @s")
            .GroupBy(l => (string)l[0]!, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.ToDictionary(l => (string)l[1]!, l => (Type: (string)l[2]!, Nul: (string)l[3]! == "YES"), StringComparer.Ordinal), StringComparer.Ordinal);
        var index = Lignes(
                "SELECT c.relname, i.indisunique FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid JOIN pg_class t ON t.oid = i.indrelid " +
                "JOIN pg_namespace n ON n.oid = t.relnamespace WHERE n.nspname = @s")
            .ToDictionary(l => (string)l[0]!, l => (bool)l[1]!, StringComparer.Ordinal);
        var contraintes = Lignes(
                "SELECT con.conname, con.contype::text, t.relname, ft.relname, pg_get_constraintdef(con.oid) FROM pg_constraint con " +
                "JOIN pg_class t ON t.oid = con.conrelid LEFT JOIN pg_class ft ON ft.oid = con.confrelid " +
                "JOIN pg_namespace n ON n.oid = t.relnamespace WHERE n.nspname = @s")
            .GroupBy(l => (string)l[2]!, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.ToDictionary(l => (string)l[0]!, l => (Type: (string)l[1]!, Cible: l[3] as string, Definition: (string)l[4]!), StringComparer.Ordinal),
                StringComparer.Ordinal);

        var attendues = attendu.Tables.Select(t => t.Nom).ToHashSet(StringComparer.Ordinal);
        foreach (var table in attendu.Tables)
        {
            if (!tables.Contains(table.Nom))
            {
                ecarts.Add($"table « {table.Nom} » absente");
                continue;
            }
            var presentes = colonnes.GetValueOrDefault(table.Nom) ?? [];
            var contraintesTable = contraintes.GetValueOrDefault(table.Nom) ?? [];
            foreach (var colonne in table.Colonnes)
            {
                if (!presentes.TryGetValue(colonne.Nom, out var reelle))
                {
                    ecarts.Add($"{table.Nom}.{colonne.Nom} : colonne absente");
                    continue;
                }
                var type = TypesInformationSchema.GetValueOrDefault(colonne.Type, colonne.Type);
                if (reelle.Type != type) ecarts.Add($"{table.Nom}.{colonne.Nom} : type « {reelle.Type} » au lieu de « {type} »");
                var nonNul = colonne.NonNul || table.ClePrimaire.Contains(colonne.Nom);
                if (nonNul && reelle.Nul) ecarts.Add($"{table.Nom}.{colonne.Nom} : devrait être NOT NULL");
                if (!nonNul && !reelle.Nul) ecarts.Add($"{table.Nom}.{colonne.Nom} : NOT NULL alors que le modèle l'admet vide");
                if (colonne.Codes is not null)
                {
                    var nom = NomsSql.Objet("ck", table.Nom, colonne.Nom);
                    if (!contraintesTable.TryGetValue(nom, out var ck) || ck.Type != "c")
                        ecarts.Add($"{table.Nom}.{colonne.Nom} : contrainte « {nom} » des codes absente");
                    else
                    {
                        var codes = Litteral().Matches(ck.Definition).Select(m => m.Groups[1].Value.Replace("''", "'")).ToHashSet(StringComparer.Ordinal);
                        if (!codes.SetEquals(colonne.Codes))
                            ecarts.Add($"{table.Nom}.{colonne.Nom} : codes admis {string.Join(", ", codes.Order(StringComparer.Ordinal))} au lieu de {string.Join(", ", colonne.Codes.Order(StringComparer.Ordinal))}");
                    }
                }
            }
            foreach (var enTrop in presentes.Keys.Where(c => table.Colonnes.All(x => x.Nom != c)).Order(StringComparer.Ordinal))
                avertissements.Add($"{table.Nom}.{enTrop} : colonne inconnue du modèle");
            foreach (var i in table.Index)
            {
                if (!index.TryGetValue(i.Nom, out var unique))
                {
                    if (i.Unique) ecarts.Add($"index unique « {i.Nom} » absent");
                    else avertissements.Add($"index « {i.Nom} » absent");
                }
                else if (unique != i.Unique) ecarts.Add($"index « {i.Nom} » : {(i.Unique ? "devrait être unique" : "unique alors que le modèle ne l'exige pas")}");
            }
            foreach (var cle in table.ClesEtrangeres)
            {
                if (!contraintesTable.TryGetValue(cle.Nom, out var fk) || fk.Type != "f") ecarts.Add($"clé étrangère « {cle.Nom} » absente");
                else if (fk.Cible != cle.Cible) ecarts.Add($"clé étrangère « {cle.Nom} » : vers « {fk.Cible} » au lieu de « {cle.Cible} »");
            }
        }
        foreach (var enTrop in tables.Where(t => !attendues.Contains(t) && t != ExecutantMigrations.TableSuivi).Order(StringComparer.Ordinal))
            avertissements.Add($"table « {enTrop} » inconnue du modèle");
        return new EcartsBase(ecarts, avertissements);
    }
}
