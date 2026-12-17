using Defar.Socle.Donnees;
using Defar.Socle.Modele;
using Npgsql;

namespace Defar.Socle.Tests;

/// <summary>Schéma PostgreSQL déduit du modèle, créé sur une vraie base pour chaque application de référence.</summary>
public class SchemaTests
{
    public static TheoryData<string> Exemples() => new(Depot.Exemples);

    [Theory]
    [MemberData(nameof(Exemples))]
    public void Le_schema_se_cree(string application)
    {
        var modele = ChargeurModele.Charger(Depot.ModeleResolu(application));
        using var pg = new BasePostgres($"defar_schema_{NomsSql.Serpent(application)}");
        pg.CreerSchema(modele);

        var tables = Lire(pg, "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()");
        foreach (var entite in modele.Entites.Values)
        {
            var table = NomsSql.Table(entite);
            Assert.Contains(table, tables);
            var colonnes = Lire(pg, $"SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = '{table}'");
            foreach (var membre in entite.Membres.Where(m => Porteur.EstStocke(entite, m)))
                Assert.Contains(NomsSql.Colonne(membre), colonnes);
            Assert.Contains("_version", colonnes);
            Assert.Equal(entite.Behaviors.SoftDelete, colonnes.Contains("_supprime"));
            Assert.Equal(entite.Behaviors.Audit, colonnes.Contains("_modifie_le"));
            foreach (var a in entite.Attributs.Where(a => a.EstCalcule))
                Assert.DoesNotContain(NomsSql.Colonne(a), colonnes);
        }
        Assert.Contains(SchemaSql.TableFichiers, tables);
    }

    [Fact]
    public void Gestion_salles_contraintes_de_la_base()
    {
        var modele = ChargeurModele.Charger(Depot.ModeleResolu("gestion-salles"));
        using var pg = new BasePostgres("defar_schema_contraintes");
        pg.CreerSchema(modele);
        var table = NomsSql.Table("reservations:Reservation");
        Assert.Equal("reservations_reservation", table);
        var id = Guid.NewGuid();
        // Un code hors de l'énumération est refusé par la base.
        var erreur = Assert.Throws<PostgresException>(() =>
            pg.Executer($"INSERT INTO \"{table}\" (\"id\", \"statut\") VALUES ('{id}', 'INCONNU')"));
        Assert.Equal(PostgresErrorCodes.CheckViolation, erreur.SqlState);
        // Une clé étrangère est vérifiée au COMMIT, pas à l'insertion.
        using (var transaction = pg.Connexion.BeginTransaction())
        {
            pg.Executer($"INSERT INTO \"{table}\" (\"id\", \"salle_id\") VALUES ('{id}', '{Guid.NewGuid()}')");
            var commit = Assert.Throws<PostgresException>(() => transaction.Commit());
            Assert.Equal(PostgresErrorCodes.ForeignKeyViolation, commit.SqlState);
        }
        // Les ordres d'insertion viennent de la séquence defar_ordre.
        pg.Executer($"INSERT INTO \"{table}\" (\"id\") VALUES ('{Guid.NewGuid()}')");
        pg.Executer($"INSERT INTO \"{table}\" (\"id\") VALUES ('{Guid.NewGuid()}')");
        var ordres = Lire(pg, $"SELECT _ordre::text FROM \"{table}\" ORDER BY _ordre").Select(long.Parse).ToList();
        Assert.True(ordres[1] > ordres[0]);
    }

    [Fact]
    public void Noms_de_la_base()
    {
        Assert.Equal("rh_socle_agent", NomsSql.Table("rh-socle:Agent"));
        Assert.Equal("achats_demande_achat", NomsSql.Table("achats:DemandeAchat"));
        Assert.Equal("nom_complet", NomsSql.Serpent("nomComplet"));
        var long_ = new string('a', 80);
        Assert.True(NomsSql.Borner(long_).Length <= NomsSql.LongueurMax);
        Assert.NotEqual(NomsSql.Borner(long_ + "x"), NomsSql.Borner(long_ + "y"));
    }

    private static List<string> Lire(BasePostgres pg, string sql)
    {
        using var commande = new NpgsqlCommand(sql, pg.Connexion);
        using var lecteur = commande.ExecuteReader();
        var valeurs = new List<string>();
        while (lecteur.Read()) valeurs.Add(lecteur.GetString(0));
        return valeurs;
    }
}
