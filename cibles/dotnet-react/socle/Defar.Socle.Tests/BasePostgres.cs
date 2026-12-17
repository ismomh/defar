using Defar.Socle.Donnees;
using Defar.Socle.Modele;
using Npgsql;

namespace Defar.Socle.Tests;

/// <summary>
/// Base PostgreSQL des tests, désignée par <c>DEFAR_TEST_PG</c> (chaîne de connexion Npgsql, par exemple
/// <c>Host=127.0.0.1;Port=55432;Username=defar;Database=postgres</c> ; <c>outils/tester.sh</c> la fournit).
/// Chaque base de test vit dans son propre schéma PostgreSQL, recréé à l'ouverture et supprimé à la fin.
/// </summary>
public sealed class BasePostgres : IDisposable
{
    public NpgsqlConnection Connexion { get; }
    public string Schema { get; }

    public BasePostgres(string schema)
    {
        var chaine = Environment.GetEnvironmentVariable("DEFAR_TEST_PG");
        if (string.IsNullOrWhiteSpace(chaine))
            throw new InvalidOperationException(
                "DEFAR_TEST_PG n'est pas définie : ces tests demandent PostgreSQL 16 (lancer cibles/dotnet-react/outils/tester.sh, " +
                "ou définir DEFAR_TEST_PG=\"Host=127.0.0.1;Port=55432;Username=defar;Database=postgres\").");
        Schema = schema;
        Connexion = new NpgsqlConnection(chaine);
        Connexion.Open();
        Executer($"DROP SCHEMA IF EXISTS {NomsSql.Guillemets(schema)} CASCADE");
        Executer($"CREATE SCHEMA {NomsSql.Guillemets(schema)}");
        Executer($"SET search_path TO {NomsSql.Guillemets(schema)}");
    }

    public void Executer(string sql)
    {
        using var commande = new NpgsqlCommand(sql, Connexion);
        commande.ExecuteNonQuery();
    }

    public void CreerSchema(ModeleResolu modele)
    {
        foreach (var instruction in SchemaSql.Instructions(modele)) Executer(instruction);
    }

    public void Dispose()
    {
        try
        {
            Executer($"DROP SCHEMA IF EXISTS {NomsSql.Guillemets(Schema)} CASCADE");
        }
        finally
        {
            Connexion.Dispose();
        }
    }
}
