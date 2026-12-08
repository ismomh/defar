using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;
using NodaTime;
using NpgsqlTypes;

namespace Defar.Socle.Processus;

/// <summary>
/// Étape d'un circuit d'approbation telle qu'elle est rangée (colonne <c>etapes</c> de <c>defar_approbation</c>) :
/// statut (<c>waiting</c>, <c>pending</c>, <c>approved</c>, <c>skipped</c>, <c>rejected</c>, <c>cancelled</c>),
/// approbateurs (identifiants de connexion), ouverture, décision, relances faites, escalade faite.
/// </summary>
internal sealed class EtapeStockee
{
    public string Statut { get; set; } = "waiting";
    public List<string> Approbateurs { get; set; } = [];
    public Instant? Ouverte { get; set; }
    public string? Par { get; set; }
    public Instant? Le { get; set; }
    public int Relances { get; set; }
    public bool Escaladee { get; set; }

    /// <summary>
    /// Approbateurs désignés <b>seulement</b> par un rôle de module (<c>approver: { role }</c>, <c>escalateTo: { role }</c>) →
    /// ces rôles : ils ne décident que si la session de la requête porte encore l'un d'eux (docs/execution.md, « Approbateur
    /// désigné par rôle »). Un approbateur absent de cette table (désigné par personne ou par règle, ou étape rangée avant
    /// cette règle) reste acquis.
    /// </summary>
    public Dictionary<string, List<string>> ParRole { get; set; } = new(StringComparer.Ordinal);

    public bool EnAttente => Statut == "pending";

    /// <summary>L'utilisateur de la session est approbateur de cette étape (désignation par rôle : rôle encore porté).</summary>
    public bool Designe(Session session) =>
        session.Login is { } login && Approbateurs.Contains(login)
        && (!ParRole.TryGetValue(login, out var roles) || roles.Any(session.RolesModule.Contains));

    /// <summary>Ajoute des approbateurs ; <paramref name="role"/> : ceux-ci sont désignés par ce rôle de module (sinon, acquis).</summary>
    public void Designer(IEnumerable<string> logins, string? role)
    {
        foreach (var login in logins)
        {
            var nouveau = !Approbateurs.Contains(login);
            if (nouveau) Approbateurs.Add(login);
            if (role is null) ParRole.Remove(login);
            else if (nouveau) ParRole[login] = [role];
            else if (ParRole.TryGetValue(login, out var roles) && !roles.Contains(role)) roles.Add(role);
        }
    }
    public bool Decidee => Statut is "approved" or "skipped" or "rejected" or "cancelled";

    public JsonObject VersJson() => new()
    {
        ["statut"] = Statut,
        ["approbateurs"] = new JsonArray(Approbateurs.Select(a => (JsonNode)a).ToArray()),
        ["ouverte"] = Ouverte is { } o ? Temps.EcrireInstant(o) : null,
        ["par"] = Par,
        ["le"] = Le is { } l ? Temps.EcrireInstant(l) : null,
        ["relances"] = Relances,
        ["escaladee"] = Escaladee,
        ["parRole"] = new JsonObject(ParRole.OrderBy(p => p.Key, StringComparer.Ordinal)
            .Select(p => KeyValuePair.Create(p.Key, (JsonNode?)new JsonArray(p.Value.Select(r => (JsonNode)r).ToArray())))),
    };

    public static EtapeStockee DepuisJson(JsonObject o) => new()
    {
        Statut = o["statut"]!.GetValue<string>(),
        Approbateurs = (o["approbateurs"] as JsonArray ?? []).Select(a => a!.GetValue<string>()).ToList(),
        Ouverte = o["ouverte"]?.GetValue<string>() is { } ouverte ? Temps.LireInstant(ouverte, DateTimeZone.Utc) : null,
        Par = o["par"]?.GetValue<string>(),
        Le = o["le"]?.GetValue<string>() is { } le ? Temps.LireInstant(le, DateTimeZone.Utc) : null,
        Relances = o["relances"]?.GetValue<int>() ?? 0,
        Escaladee = o["escaladee"]?.GetValue<bool>() ?? false,
        ParRole = (o["parRole"] as JsonObject ?? []).ToDictionary(p => p.Key,
            p => (p.Value as JsonArray ?? []).Select(r => r!.GetValue<string>()).ToList(), StringComparer.Ordinal),
    };
}

/// <summary>
/// Circuit d'approbation ouvert sur un enregistrement (docs/execution.md, « Circuits d'approbation ») : la transition
/// qu'il garde, l'auteur de la demande, l'instant d'ouverture, son statut (<c>open</c>, puis <c>approved</c>,
/// <c>rejected</c> ou <c>cancelled</c>) et ses étapes.
/// </summary>
internal sealed class CircuitStocke
{
    public required string Id { get; init; }
    public long Rang { get; set; }
    public required string Entite { get; init; }
    public required string Enregistrement { get; init; }
    public required string Workflow { get; init; }
    public required string Transition { get; init; }
    public required string Circuit { get; init; }
    public string Statut { get; set; } = "open";
    public string? OuvertePar { get; init; }
    public Instant OuverteLe { get; init; }
    public string? ClosePar { get; set; }
    public Instant? CloseLe { get; set; }
    public List<EtapeStockee> Etapes { get; init; } = [];

    public bool Ouvert => Statut == "open";

    /// <summary>L'utilisateur de la session est approbateur d'une étape en attente (désignation par rôle : rôle encore porté).</summary>
    public bool Attend(Session session) => !session.EstSysteme && Etapes.Any(e => e.EnAttente && e.Designe(session));
}

/// <summary>Lecture et écriture des circuits dans <c>defar_approbation</c> (transaction courante du magasin).</summary>
internal static class StockCircuits
{
    private static string T => NomsSql.Guillemets(SchemaSql.TableApprobations);

    private const string Colonnes = "\"id\", \"rang\", \"entite\", \"enregistrement\", \"workflow\", \"transition\", \"circuit\", \"statut\", " +
                                    "\"ouverte_par\", \"ouverte_le\", \"close_par\", \"close_le\", \"etapes\"";

    private static CircuitStocke Construire(object?[] l) => new()
    {
        Id = (string)l[0]!,
        Rang = (long)(decimal)l[1]!,
        Entite = (string)l[2]!,
        Enregistrement = (string)l[3]!,
        Workflow = (string)l[4]!,
        Transition = (string)l[5]!,
        Circuit = (string)l[6]!,
        Statut = (string)l[7]!,
        OuvertePar = l[8] as string,
        OuverteLe = Temps.LireInstant((string)l[9]!, DateTimeZone.Utc)!.Value,
        ClosePar = l[10] as string,
        CloseLe = l[11] is string c ? Temps.LireInstant(c, DateTimeZone.Utc) : null,
        Etapes = (JsonNode.Parse((string)l[12]!) as JsonArray ?? []).OfType<JsonObject>().Select(EtapeStockee.DepuisJson).ToList(),
    };

    private static List<CircuitStocke> Lire(Magasin magasin, string condition, IEnumerable<ParametreSql> parametres, string suite = "") =>
        magasin.Lignes($"SELECT {Colonnes} FROM {T} WHERE {condition} ORDER BY \"rang\"{suite}", parametres).Select(Construire).ToList();

    /// <summary>Circuits d'un enregistrement (ouverts seulement si <paramref name="ouverts"/>), dans l'ordre d'ouverture.</summary>
    public static List<CircuitStocke> DeLEnregistrement(Operation op, string entite, string id, bool ouverts, bool verrouiller = false)
    {
        if (!IdentifiantRecu.Lire(id, out var guid)) return [];
        var cle = $"circuits:{entite}:{id}:{ouverts}";
        if (!verrouiller && op.Memo.TryGetValue(cle, out var memo)) return (List<CircuitStocke>)memo!;
        var condition = "\"entite\" = @e AND \"enregistrement\" = @id" + (ouverts ? " AND \"statut\" = 'open'" : "");
        var resultat = Lire(op.Magasin, condition,
            [new ParametreSql("e", entite, NpgsqlDbType.Text), new ParametreSql("id", guid, NpgsqlDbType.Uuid)], verrouiller ? " FOR UPDATE" : "");
        if (!verrouiller) op.Memo[cle] = resultat;
        return resultat;
    }

    /// <summary>Circuits ouverts dont une étape en attente désigne <paramref name="login"/>.</summary>
    public static List<CircuitStocke> EnAttenteDe(Operation op, string login)
    {
        var motif = new JsonArray(new JsonObject { ["statut"] = "pending", ["approbateurs"] = new JsonArray(login) }).ToJsonString();
        return Lire(op.Magasin, "\"statut\" = 'open' AND \"etapes\" @> @motif", [new ParametreSql("motif", motif, NpgsqlDbType.Jsonb)]);
    }

    /// <summary>Identifiants des circuits ouverts, dans l'ordre d'ouverture, sans verrou (échéances).</summary>
    public static List<string> IdentifiantsOuverts(Operation op) =>
        op.Magasin.Lignes($"SELECT \"id\"::text FROM {T} WHERE \"statut\" = 'open' ORDER BY \"rang\"").Select(l => (string)l[0]!).ToList();

    /// <summary>Un circuit relu verrouillé s'il est toujours ouvert, sinon <c>null</c> (échéances).</summary>
    public static CircuitStocke? OuvertVerrouille(Operation op, string id) =>
        Lire(op.Magasin, "\"id\" = @id AND \"statut\" = 'open'", [new ParametreSql("id", Guid.Parse(id), NpgsqlDbType.Uuid)], " FOR UPDATE").FirstOrDefault();

    /// <summary>
    /// Condition SQL « l'utilisateur est désigné approbateur d'un circuit, ouvert ou fermé, de cet enregistrement »
    /// (<c>alias</c> : table de l'entité).
    /// </summary>
    public static string ConditionApprobateur(RequeteSql requete, string login)
    {
        var entite = requete.Parametre(requete.Entite.Reference, NpgsqlDbType.Text);
        var motif = requete.Parametre(new JsonArray(new JsonObject { ["approbateurs"] = new JsonArray(login) }).ToJsonString(), NpgsqlDbType.Jsonb);
        return $"EXISTS (SELECT 1 FROM {T} ap WHERE ap.\"entite\" = {entite} AND ap.\"enregistrement\" = {requete.Alias}.\"id\" AND ap.\"etapes\" @> {motif})";
    }

    public static void Inserer(Operation op, CircuitStocke c)
    {
        var lignes = op.Magasin.Lignes(
            $"INSERT INTO {T} (\"id\", \"entite\", \"enregistrement\", \"workflow\", \"transition\", \"circuit\", \"statut\", \"ouverte_par\", \"ouverte_le\", \"etapes\") " +
            "VALUES (@id, @entite, @enr, @wf, @t, @c, @statut, @par, @le, @etapes) RETURNING \"rang\"",
            [
                new ParametreSql("id", Guid.Parse(c.Id), NpgsqlDbType.Uuid), new ParametreSql("entite", c.Entite, NpgsqlDbType.Text),
                new ParametreSql("enr", Guid.Parse(c.Enregistrement), NpgsqlDbType.Uuid), new ParametreSql("wf", c.Workflow, NpgsqlDbType.Text),
                new ParametreSql("t", c.Transition, NpgsqlDbType.Text), new ParametreSql("c", c.Circuit, NpgsqlDbType.Text),
                new ParametreSql("statut", c.Statut, NpgsqlDbType.Text), new ParametreSql("par", (object?)c.OuvertePar ?? DBNull.Value, NpgsqlDbType.Text),
                new ParametreSql("le", c.OuverteLe.ToDateTimeUtc(), NpgsqlDbType.TimestampTz), new ParametreSql("etapes", Etapes(c), NpgsqlDbType.Jsonb),
            ]);
        c.Rang = (long)(decimal)lignes[0][0]!;
        Oublier(op);
    }

    public static void MettreAJour(Operation op, CircuitStocke c)
    {
        op.Magasin.Modifier(
            $"UPDATE {T} SET \"statut\" = @statut, \"close_par\" = @par, \"close_le\" = @le, \"etapes\" = @etapes WHERE \"id\" = @id",
            [
                new ParametreSql("id", Guid.Parse(c.Id), NpgsqlDbType.Uuid), new ParametreSql("statut", c.Statut, NpgsqlDbType.Text),
                new ParametreSql("par", (object?)c.ClosePar ?? DBNull.Value, NpgsqlDbType.Text),
                new ParametreSql("le", c.CloseLe is { } l ? l.ToDateTimeUtc() : DBNull.Value, NpgsqlDbType.TimestampTz),
                new ParametreSql("etapes", Etapes(c), NpgsqlDbType.Jsonb),
            ]);
        Oublier(op);
    }

    private static string Etapes(CircuitStocke c) => new JsonArray(c.Etapes.Select(e => (JsonNode)e.VersJson()).ToArray()).ToJsonString();

    /// <summary>Les circuits ont changé : la mémoire de l'appel (circuits, vues) est oubliée.</summary>
    private static void Oublier(Operation op)
    {
        foreach (var cle in op.Memo.Keys.Where(k => k.StartsWith("circuits:", StringComparison.Ordinal)).ToList()) op.Memo.Remove(cle);
    }
}
