using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Defar.Socle.Donnees;
using Npgsql;

namespace Defar.Socle.Migrations;

/// <summary>Une migration du dossier de l'application : <c>V&lt;n&gt;__&lt;nom&gt;.sql</c>.</summary>
public sealed record FichierMigration(int Version, string Nom, string Chemin, string Empreinte);

/// <summary>Refus de migrer ou de démarrer : la base ou l'historique ne sont pas ceux qu'on attend.</summary>
public sealed class ErreurMigration(string message) : Exception(message);

/// <summary>
/// Exécutant maison des migrations (production) : applique dans l'ordre, chacune dans sa transaction, les migrations
/// du dossier qui ne figurent pas dans la table de suivi <c>defar_migration</c> du schéma de l'application, sous un
/// verrou consultatif (une instance à la fois). Refuse une migration déjà appliquée dont le fichier a changé
/// (empreinte SHA-256), une migration appliquée absente du dossier et une migration plus ancienne que la dernière
/// appliquée : l'historique ne se réécrit pas.
/// </summary>
public static partial class ExecutantMigrations
{
    public const string TableSuivi = "defar_migration";

    [GeneratedRegex(@"^V([0-9]+)__(.+)\.sql$")]
    private static partial Regex MotifFichier();

    /// <summary>Migrations d'un dossier, triées par version.</summary>
    public static IReadOnlyList<FichierMigration> Lister(string dossier)
    {
        if (!Directory.Exists(dossier)) return [];
        var fichiers = new List<FichierMigration>();
        foreach (var chemin in Directory.GetFiles(dossier, "*.sql"))
        {
            var m = MotifFichier().Match(Path.GetFileName(chemin));
            if (!m.Success) throw new ErreurMigration($"{Path.GetFileName(chemin)} : une migration se nomme V<n>__<nom>.sql");
            fichiers.Add(new FichierMigration(int.Parse(m.Groups[1].Value), m.Groups[2].Value, chemin,
                Convert.ToHexStringLower(SHA256.HashData(File.ReadAllBytes(chemin)))));
        }
        var doubles = fichiers.GroupBy(f => f.Version).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (doubles.Count > 0) throw new ErreurMigration($"deux migrations portent la version {doubles[0]}");
        return fichiers.OrderBy(f => f.Version).ToList();
    }

    /// <summary>Applique les migrations en attente ; rend les noms des fichiers appliqués.</summary>
    public static IReadOnlyList<string> Appliquer(string chaineConnexion, string schema, string dossier)
    {
        var fichiers = Lister(dossier);
        using var connexion = new NpgsqlConnection(chaineConnexion);
        connexion.Open();
        var s = NomsSql.Guillemets(schema);
        Executer(connexion, $"CREATE SCHEMA IF NOT EXISTS {s}");
        Executer(connexion, $"SET search_path TO {s}");
        Executer(connexion, $"SELECT pg_advisory_lock(hashtext('{TableSuivi}'), hashtext('{schema.Replace("'", "''")}'))");
        try
        {
            Executer(connexion,
                $"CREATE TABLE IF NOT EXISTS {NomsSql.Guillemets(TableSuivi)} (\"version\" integer PRIMARY KEY, \"nom\" text NOT NULL, " +
                "\"empreinte\" text NOT NULL, \"appliquee_le\" timestamptz NOT NULL DEFAULT now())");
            var appliquees = new Dictionary<int, string>();
            using (var lecture = new NpgsqlCommand($"SELECT \"version\", \"empreinte\" FROM {NomsSql.Guillemets(TableSuivi)}", connexion))
            using (var lignes = lecture.ExecuteReader())
                while (lignes.Read()) appliquees[lignes.GetInt32(0)] = lignes.GetString(1);

            var connues = fichiers.Select(f => f.Version).ToHashSet();
            foreach (var version in appliquees.Keys.Order())
                if (!connues.Contains(version))
                    throw new ErreurMigration($"la migration V{version} a été appliquée à la base mais n'est pas dans le dossier {dossier}");
            var derniere = appliquees.Count == 0 ? 0 : appliquees.Keys.Max();
            var faites = new List<string>();
            foreach (var fichier in fichiers)
            {
                if (appliquees.TryGetValue(fichier.Version, out var empreinte))
                {
                    if (empreinte != fichier.Empreinte)
                        throw new ErreurMigration($"la migration V{fichier.Version} a changé depuis son application ({Path.GetFileName(fichier.Chemin)}) : l'historique ne se réécrit pas, écrire une migration suivante");
                    continue;
                }
                if (fichier.Version < derniere)
                    throw new ErreurMigration($"la migration V{fichier.Version} est plus ancienne que la dernière appliquée (V{derniere})");
                using var transaction = connexion.BeginTransaction();
                Executer(connexion, File.ReadAllText(fichier.Chemin), transaction);
                using (var suivi = new NpgsqlCommand(
                           $"INSERT INTO {NomsSql.Guillemets(TableSuivi)} (\"version\", \"nom\", \"empreinte\") VALUES (@v, @n, @e)", connexion, transaction))
                {
                    suivi.Parameters.AddWithValue("v", fichier.Version);
                    suivi.Parameters.AddWithValue("n", fichier.Nom);
                    suivi.Parameters.AddWithValue("e", fichier.Empreinte);
                    suivi.ExecuteNonQuery();
                }
                transaction.Commit();
                faites.Add(Path.GetFileName(fichier.Chemin));
                derniere = fichier.Version;
            }
            return faites;
        }
        finally
        {
            Executer(connexion, $"SELECT pg_advisory_unlock(hashtext('{TableSuivi}'), hashtext('{schema.Replace("'", "''")}'))");
        }
    }

    private static void Executer(NpgsqlConnection connexion, string sql, NpgsqlTransaction? transaction = null)
    {
        using var commande = new NpgsqlCommand(sql, connexion, transaction);
        commande.ExecuteNonQuery();
    }
}
