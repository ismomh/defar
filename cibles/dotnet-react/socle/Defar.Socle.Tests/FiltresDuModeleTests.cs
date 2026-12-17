using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using NodaTime;
using Npgsql;
using NpgsqlTypes;

namespace Defar.Socle.Tests;

/// <summary>
/// Règles de filtre, de condition et filtres de rôle des trois applications : chacun se traduit (ou est
/// refusé pour une raison prévue par la spécification) et la requête s'exécute sur leur schéma PostgreSQL.
/// </summary>
public class FiltresDuModeleTests
{
    public static TheoryData<string> Exemples() => new(Depot.Exemples);

    private static readonly UtilisateurEvaluation Utilisateur =
        new(new Objet { ["id"] = "00000000-0000-4000-8000-000000000001" }, new HashSet<string>());

    [Theory]
    [MemberData(nameof(Exemples))]
    public void Toutes_les_regles_de_filtre_s_executent(string application)
    {
        var modele = ChargeurModele.Charger(Depot.ModeleResolu(application));
        using var pg = new BasePostgres($"defar_filtres_{NomsSql.Serpent(application)}");
        pg.CreerSchema(modele);
        var contexte = new ContexteEvaluation(Instant.FromUtc(2027, 1, 11, 9, 0))
        {
            Fuseau = Temps.Fuseau(modele.App.Locale.Timezone), Utilisateur = Utilisateur,
        };
        var traducteur = new TraducteurFiltres(modele, contexte);
        var traduites = 0;
        var refus = new List<string>();

        foreach (var regle in modele.Regles.Values.Where(r => r.Entity is not null && r.Usage is "filter" or "condition"))
        {
            var requete = new RequeteSql(modele.Entite(regle.Entity!));
            try
            {
                var condition = traducteur.Traduire(requete, new JsonObject { ["rule"] = regle.Reference });
                Executer(pg, requete, condition);
                traduites++;
            }
            catch (ErreurFiltre e)
            {
                Assert.True(e.AttributCalcule || regle.Kind == "toImplement" || e.Message.Contains("plusieurs") || e.Message.Contains("n'est pas implémentée"),
                    $"{regle.Reference} : {e.Message}");
                refus.Add(regle.Reference);
            }
        }
        foreach (var role in modele.RolesModule.Values)
            foreach (var (entite, droit) in role.Entities.Where(d => d.Value.Filter is { ToImplement: false }))
            {
                var requete = new RequeteSql(modele.Entite(entite));
                try
                {
                    Executer(pg, requete, traducteur.TraduireFiltreDeRole(requete, droit.Filter));
                    traduites++;
                }
                catch (ErreurFiltre e) when (e.Message.Contains("n'est pas implémentée"))
                {
                    refus.Add($"{role.Reference}/{entite}");
                }
            }
        Assert.True(traduites > 0);
    }

    [Fact]
    public void Mes_reservations_sur_gestion_salles()
    {
        var modele = ChargeurModele.Charger(Depot.ModeleResolu("gestion-salles"));
        using var pg = new BasePostgres("defar_filtres_mes_reservations");
        pg.CreerSchema(modele);
        var agent = NomsSql.Table("rh-socle:Agent");
        var reservation = NomsSql.Table("reservations:Reservation");
        var (a1, a2) = (Guid.NewGuid(), Guid.NewGuid());
        var (r1, r2, r3) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        pg.Executer($"INSERT INTO \"{agent}\" (id) VALUES ('{a1}'), ('{a2}')");
        pg.Executer($"INSERT INTO \"{reservation}\" (id, demandeur_id) VALUES ('{r1}', '{a1}'), ('{r2}', '{a2}'), ('{r3}', NULL)");

        List<Guid> Retenus(object? utilisateur)
        {
            var contexte = new ContexteEvaluation(Instant.FromUtc(2027, 1, 11, 9, 0))
            {
                Utilisateur = new UtilisateurEvaluation(utilisateur, new HashSet<string>()),
            };
            var requete = new RequeteSql(modele.Entite("reservations:Reservation"));
            var condition = new TraducteurFiltres(modele, contexte).Traduire(requete, JsonNode.Parse("""{ "rule": "reservations:mesReservations" }"""));
            return Executer(pg, requete, condition);
        }

        Assert.Equal([r1], Retenus(new Objet { ["id"] = a1.ToString() }));
        Assert.Empty(Retenus(null)); // sans enregistrement lié : rien, pas même r3
        // La suppression logique d'un agent vide la relation pour les filtres : le demandeur devient vide.
        pg.Executer($"UPDATE \"{agent}\" SET _supprime = true WHERE id = '{a1}'");
        var requeteVide = new RequeteSql(modele.Entite("reservations:Reservation"));
        var contexteVide = new ContexteEvaluation(Instant.FromUtc(2027, 1, 11, 9, 0));
        var vide = new TraducteurFiltres(modele, contexteVide).Traduire(requeteVide, JsonNode.Parse("""{ "==": [{ "var": "demandeur" }, null] }"""));
        Assert.Equal(new[] { r1, r3 }.Order(), Executer(pg, requeteVide, vide).Order());
    }

    [Fact]
    public void Refus_prevus()
    {
        var modele = ChargeurModele.Charger(Depot.ModeleResolu("gestion-salles"));
        var traducteur = new TraducteurFiltres(modele, new ContexteEvaluation(Instant.FromUtc(2027, 1, 11, 9, 0)));
        ErreurFiltre Refus(string filtre) =>
            Assert.Throws<ErreurFiltre>(() => traducteur.Traduire(new RequeteSql(modele.Entite("reservations:Reservation")), JsonNode.Parse(filtre)));

        Assert.True(Refus("""{ ">": [{ "var": "duree" }, 2] }""").AttributCalcule);
        Assert.False(Refus("""{ "if": [{ "var": "participants" }, true, false] }""").AttributCalcule);
        Assert.False(Refus("""{ "==": [{ "var": "inconnu" }, 1] }""").AttributCalcule);
        Assert.False(Refus("""{ "heuresEntre": [1, 2] }""").AttributCalcule);
        Assert.False(Refus("""{ "==": [{ "+": [{ "var": "participants" }, 1] }, 3] }""").AttributCalcule);
        Assert.Equal("filtre-non-traduisible", Refus("""{ "rule": "reservations:chefDuDemandeur" }""").Code);
        var salle = new RequeteSql(modele.Entite("reservations:Salle"));
        Assert.Throws<ErreurFiltre>(() => traducteur.Traduire(salle, JsonNode.Parse("""{ "==": [{ "var": "reservations.objet" }, "x"] }""")));
    }

    private static List<Guid> Executer(BasePostgres pg, RequeteSql requete, string condition)
    {
        using var commande = new NpgsqlCommand(requete.SelectionnerIdentifiants(condition), pg.Connexion);
        foreach (var p in requete.Parametres) commande.Parameters.Add(new NpgsqlParameter(p.Nom, p.Type) { Value = p.Valeur });
        using var lecteur = commande.ExecuteReader();
        var ids = new List<Guid>();
        while (lecteur.Read()) ids.Add(lecteur.GetGuid(0));
        return ids;
    }
}
