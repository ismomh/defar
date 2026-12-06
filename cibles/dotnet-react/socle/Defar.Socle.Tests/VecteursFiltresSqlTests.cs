using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using Npgsql;
using NpgsqlTypes;

namespace Defar.Socle.Tests;

public sealed class BaseDesVecteurs : IDisposable
{
    public BasePostgres Base { get; } = new("defar_vecteurs_filtres");
    public BaseDesVecteurs() => Base.CreerSchema(ModeleDesVecteurs.Modele.Value);
    public void Dispose() => Base.Dispose();
}

/// <summary>
/// Vecteurs de filtres (tests/vecteurs/filtres.json) traduits en SQL et exécutés sur PostgreSQL : schéma du
/// modèle des cas, enregistrements du cas chargés (liés compris, un par identifiant), requête, identifiants
/// retenus comparés sans tenir compte de l'ordre. Chaque cas part d'une base vide (transaction annulée).
/// Les identifiants des vecteurs (<c>r1</c>, <c>s1</c>…) deviennent des UUID stables, dans les données comme
/// dans les littéraux du filtre et l'enregistrement de l'utilisateur.
/// </summary>
public class VecteursFiltresSqlTests(BaseDesVecteurs fixture) : IClassFixture<BaseDesVecteurs>
{
    public static TheoryData<string> Noms() => new(VecteursFiltresMemoireTests.Tous.Value.Keys);

    private static ModeleResolu Modele => ModeleDesVecteurs.Modele.Value;
    private static Entite Reservation => Modele.Entite("essai:Reservation");

    [Theory]
    [MemberData(nameof(Noms))]
    public void Filtre(string nom)
    {
        var cas = VecteursFiltresMemoireTests.Tous.Value[nom];
        var enregistrements = cas["enregistrements"]!.AsArray();
        var identifiants = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var e in enregistrements) RecenserIdentifiants(e, identifiants);
        RecenserIdentifiants(cas["contexte"]?["utilisateur"]?["enregistrement"], identifiants);
        var retour = identifiants.ToDictionary(p => p.Value, p => p.Key);

        var filtre = Remplacer(cas["filtre"], identifiants);
        var contexte = Depot.Contexte(Remplacer(cas["contexte"], identifiants));

        var connexion = fixture.Base.Connexion;
        using var transaction = connexion.BeginTransaction();
        try
        {
            var inseres = new HashSet<string>(StringComparer.Ordinal);
            foreach (var e in enregistrements) Inserer(connexion, Reservation, (JsonObject)Remplacer(e, identifiants)!, inseres, contexte);

            var requete = new RequeteSql(Reservation);
            var condition = new TraducteurFiltres(Modele, contexte).Traduire(requete, filtre);
            using var commande = new NpgsqlCommand(requete.SelectionnerIdentifiants(condition), connexion, transaction);
            foreach (var p in requete.Parametres) commande.Parameters.Add(new NpgsqlParameter(p.Nom, p.Type) { Value = p.Valeur });
            var retenus = new List<string>();
            using (var lecteur = commande.ExecuteReader())
                while (lecteur.Read()) retenus.Add(retour[lecteur.GetGuid(0).ToString()]);

            var attendus = cas["attendus"]!.AsArray().Select(a => a!.GetValue<string>()).Order(StringComparer.Ordinal).ToList();
            Assert.Equal(attendus, retenus.Order(StringComparer.Ordinal).ToList());
        }
        finally
        {
            transaction.Rollback();
        }
    }

    private static string Uuid(string identifiant) =>
        new Guid(MD5.HashData(Encoding.UTF8.GetBytes("vecteur:" + identifiant))).ToString();

    private static void RecenserIdentifiants(JsonNode? noeud, Dictionary<string, string> identifiants)
    {
        if (noeud is JsonObject o)
        {
            if (o["id"] is JsonValue v && v.TryGetValue<string>(out var id)) identifiants[id] = Uuid(id);
            foreach (var (_, valeur) in o) RecenserIdentifiants(valeur, identifiants);
        }
        else if (noeud is JsonArray t) foreach (var e in t) RecenserIdentifiants(e, identifiants);
    }

    private static JsonNode? Remplacer(JsonNode? noeud, IReadOnlyDictionary<string, string> identifiants) => noeud switch
    {
        JsonObject o => new JsonObject(o.Select(p => KeyValuePair.Create(p.Key, Remplacer(p.Value, identifiants)))),
        JsonArray t => new JsonArray(t.Select(e => Remplacer(e, identifiants)).ToArray()),
        JsonValue v when v.TryGetValue<string>(out var s) && identifiants.TryGetValue(s, out var uuid) => JsonValue.Create(uuid),
        null => null,
        _ => noeud.DeepClone(),
    };

    /// <summary>Insère un enregistrement et, d'abord, les enregistrements liés qu'il imbrique (un par identifiant).</summary>
    private static void Inserer(NpgsqlConnection connexion, Entite entite, JsonObject enregistrement, HashSet<string> inseres, ContexteEvaluation contexte)
    {
        var id = enregistrement["id"]!.GetValue<string>();
        if (!inseres.Add(id)) return;
        var colonnes = new List<string> { "\"id\"" };
        var valeurs = new List<NpgsqlParameter> { new("p0", NpgsqlDbType.Uuid) { Value = Guid.Parse(id) } };
        foreach (var (cle, valeur) in enregistrement)
        {
            if (cle == "id") continue;
            var membre = entite.Membre(cle) ?? throw new InvalidOperationException($"{entite.Reference} n'a pas de membre « {cle} »");
            object? brute = Valeurs.DepuisJson(valeur);
            NpgsqlParameter parametre;
            var nom = $"p{valeurs.Count}";
            switch (membre)
            {
                case Relation r:
                    Guid? cible = null;
                    if (valeur is JsonObject lie)
                    {
                        Inserer(connexion, Modele.Entite(r.Target), lie, inseres, contexte);
                        cible = Guid.Parse(lie["id"]!.GetValue<string>());
                    }
                    else if (brute is string s) cible = Guid.Parse(s);
                    parametre = new NpgsqlParameter(nom, NpgsqlDbType.Uuid) { Value = (object?)cible ?? DBNull.Value };
                    break;
                case Attribut a:
                    parametre = ParametreAttribut(nom, a, brute, contexte);
                    break;
                default:
                    throw new InvalidOperationException();
            }
            colonnes.Add(NomsSql.Guillemets(NomsSql.Colonne(membre)));
            valeurs.Add(parametre);
        }
        var sql = $"INSERT INTO {NomsSql.Guillemets(NomsSql.Table(entite))} ({string.Join(", ", colonnes)}) " +
                  $"VALUES ({string.Join(", ", valeurs.Select(v => "@" + v.ParameterName))})";
        using var commande = new NpgsqlCommand(sql, connexion);
        commande.Parameters.AddRange(valeurs.ToArray());
        commande.ExecuteNonQuery();
    }

    private static NpgsqlParameter ParametreAttribut(string nom, Attribut a, object? valeur, ContexteEvaluation contexte)
    {
        if (valeur is null) return new NpgsqlParameter(nom, DBNull.Value);
        return a.Type switch
        {
            "integer" => new NpgsqlParameter(nom, NpgsqlDbType.Bigint) { Value = (long)(decimal)valeur },
            "decimal" or "amount" => new NpgsqlParameter(nom, NpgsqlDbType.Numeric) { Value = (decimal)valeur },
            "boolean" => new NpgsqlParameter(nom, NpgsqlDbType.Boolean) { Value = (bool)valeur },
            "date" => new NpgsqlParameter(nom, NpgsqlDbType.Date) { Value = Temps.LireDate((string)valeur)!.Value.ToDateOnly() },
            "time" => new NpgsqlParameter(nom, NpgsqlDbType.Time) { Value = Temps.LireHeure((string)valeur)!.Value.ToTimeOnly() },
            "datetime" => new NpgsqlParameter(nom, NpgsqlDbType.TimestampTz) { Value = Temps.LireInstant((string)valeur, contexte.Fuseau)!.Value.ToDateTimeUtc() },
            _ => new NpgsqlParameter(nom, NpgsqlDbType.Text) { Value = (string)valeur },
        };
    }
}
