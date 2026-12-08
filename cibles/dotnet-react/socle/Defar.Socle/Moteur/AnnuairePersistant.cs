using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Defar.Socle.Donnees;
using Defar.Socle.Modele;
using NodaTime;
using NpgsqlTypes;

namespace Defar.Socle.Moteur;

/// <summary>
/// Réglages de l'annuaire de la production (section <c>Defar:Annuaire</c> pour les personnes déclarées ;
/// <c>DEFAR_ANNUAIRE_RAFRAICHISSEMENT</c> et <c>DEFAR_ANNUAIRE_CONSERVATION</c>, les mêmes variables que pour la cible
/// spring-react).
/// </summary>
public sealed record ReglagesAnnuaire(Duration Rafraichissement, Duration? Conservation)
{
    public static readonly ReglagesAnnuaire ParDefaut = new(Duration.FromMinutes(5), null);

    /// <summary>
    /// Lit les deux durées (<c>90s</c>, <c>5m</c>, <c>12h</c>, <c>90d</c>, <c>500ms</c>, ISO 8601 <c>PT5M</c>/<c>P90D</c>, ou des
    /// secondes) ; vide : rafraîchissement de 5 minutes, conservation sans limite. Illisible ou négative : démarrage refusé.
    /// </summary>
    public static ReglagesAnnuaire Lire(string? rafraichissement, string? conservation) => new(
        LireDuree(rafraichissement, "DEFAR_ANNUAIRE_RAFRAICHISSEMENT") ?? ParDefaut.Rafraichissement,
        LireDuree(conservation, "DEFAR_ANNUAIRE_CONSERVATION"));

    public static Duration? LireDuree(string? texte, string variable)
    {
        var t = (texte ?? "").Trim();
        if (t.Length == 0) return null;
        TimeSpan duree;
        var m = Regex.Match(t, "^([0-9]+)(ms|s|m|h|d)?$");
        if (m.Success)
        {
            if (!long.TryParse(m.Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var n) || n > 3_650_000L * 86_400)
                throw new InvalidOperationException($"{variable} : durée hors de portée « {texte} »");
            duree = m.Groups[2].Value switch
            {
                "ms" => TimeSpan.FromMilliseconds(n),
                "m" => TimeSpan.FromMinutes(n),
                "h" => TimeSpan.FromHours(n),
                "d" => TimeSpan.FromDays(n),
                _ => TimeSpan.FromSeconds(n),
            };
        }
        else if (t.StartsWith('P') || t.StartsWith('p'))
        {
            try { duree = System.Xml.XmlConvert.ToTimeSpan(t.ToUpperInvariant()); }
            catch (Exception e) when (e is FormatException or OverflowException) { throw new InvalidOperationException($"{variable} : durée illisible « {texte} »"); }
        }
        else throw new InvalidOperationException($"{variable} : durée illisible « {texte} » (5m, 90d, PT5M)");
        if (duree < TimeSpan.Zero) throw new InvalidOperationException($"{variable} : une durée positive est attendue");
        return Duration.FromTimeSpan(duree);
    }
}

/// <summary>
/// Annuaire de la production rangé dans la base, table du système <c>defar_utilisateur</c> (docs/cibles/dotnet-react.md,
/// « Sécurité » ; contrat-api.md, « Authentification ») : partagé par les instances, gardé d'un démarrage à l'autre.
/// <list type="bullet">
/// <item>À chaque requête authentifiée, la personne est écrite par une seule instruction <c>INSERT … ON CONFLICT DO UPDATE
/// … WHERE</c> qui compare à la ligne de la base : rien n'est réécrit si libellé et rôles sont inchangés et la dernière
/// connexion plus récente que le délai de rafraîchissement ; la dernière connexion ne recule jamais (<c>GREATEST</c>).
/// Plusieurs instances écrivent la même personne sans conflit ni mémoire à partager.</item>
/// <item>Sans rôle de l'application, une personne n'est pas inscrite ; si elle l'était, ses rôles sont vidés.</item>
/// <item>Les lectures (membres d'un rôle, libellé) se font dans la transaction de l'action en cours.</item>
/// <item>Une conservation facultative oublie les personnes absentes depuis : filtre des lectures, purge au plus une fois
/// par période de rafraîchissement.</item>
/// <item>Les personnes déclarées par la configuration restent en mémoire, non écrites ; leur ligne l'emporte dès qu'elles
/// se sont présentées.</item>
/// </list>
/// </summary>
public sealed class AnnuairePersistant(Magasin magasin, IClock horloge, ReglagesAnnuaire reglages) : Annuaire
{
    private static readonly string Table = NomsSql.Guillemets(SchemaSql.TableUtilisateurs);
    private readonly Lock verrouPurge = new();
    private Instant? dernierePurge;

    public ReglagesAnnuaire Reglages => reglages;

    public override void Presenter(PersonneAnnuaire personne)
    {
        var maintenant = horloge.GetCurrentInstant();
        var seuil = maintenant - reglages.Rafraichissement;
        var roles = new JsonArray(personne.Roles.Select(r => (JsonNode)r).ToArray()).ToJsonString();
        ParametreSql[] parametres =
        [
            new("login", personne.Login, NpgsqlDbType.Text),
            new("libelle", personne.Libelle, NpgsqlDbType.Text),
            new("roles", roles, NpgsqlDbType.Jsonb),
            new("maintenant", maintenant.ToDateTimeUtc(), NpgsqlDbType.TimestampTz),
            new("seuil", seuil.ToDateTimeUtc(), NpgsqlDbType.TimestampTz),
        ];
        magasin.Executer(() =>
        {
            if (personne.Roles.Count == 0)
                magasin.Modifier(
                    $"UPDATE {Table} SET \"libelle\" = @libelle, \"roles\" = @roles, \"derniere_connexion\" = GREATEST(\"derniere_connexion\", @maintenant) " +
                    "WHERE \"login\" = @login AND (\"roles\" IS DISTINCT FROM @roles OR \"libelle\" IS DISTINCT FROM @libelle OR \"derniere_connexion\" <= @seuil)",
                    parametres);
            else
                magasin.Modifier(
                    $"INSERT INTO {Table} AS t (\"login\", \"libelle\", \"roles\", \"premiere_connexion\", \"derniere_connexion\") " +
                    "VALUES (@login, @libelle, @roles, @maintenant, @maintenant) ON CONFLICT (\"login\") DO UPDATE SET " +
                    "\"libelle\" = EXCLUDED.\"libelle\", \"roles\" = EXCLUDED.\"roles\", " +
                    "\"derniere_connexion\" = GREATEST(t.\"derniere_connexion\", EXCLUDED.\"derniere_connexion\") " +
                    "WHERE t.\"roles\" IS DISTINCT FROM EXCLUDED.\"roles\" OR t.\"libelle\" IS DISTINCT FROM EXCLUDED.\"libelle\" " +
                    "OR t.\"derniere_connexion\" <= @seuil",
                    parametres);
            Purger(maintenant);
        });
    }

    /// <summary>Supprime les personnes absentes depuis plus que la conservation, au plus une fois par période de rafraîchissement.</summary>
    private void Purger(Instant maintenant)
    {
        if (reglages.Conservation is not { } conservation) return;
        lock (verrouPurge)
        {
            if (dernierePurge is { } d && maintenant - d < reglages.Rafraichissement && maintenant >= d) return;
            dernierePurge = maintenant;
        }
        magasin.Modifier($"DELETE FROM {Table} WHERE \"derniere_connexion\" < @limite",
            [new ParametreSql("limite", (maintenant - conservation).ToDateTimeUtc(), NpgsqlDbType.TimestampTz)]);
    }

    /// <summary>Condition de conservation (les personnes oubliées ne sont plus lues), et son paramètre.</summary>
    private (string Condition, List<ParametreSql> Parametres) Visibles()
    {
        if (reglages.Conservation is not { } conservation) return ("TRUE", []);
        var limite = horloge.GetCurrentInstant() - conservation;
        return ("\"derniere_connexion\" >= @limite", [new ParametreSql("limite", limite.ToDateTimeUtc(), NpgsqlDbType.TimestampTz)]);
    }

    private List<PersonneAnnuaire> Lire(string condition, IEnumerable<ParametreSql> parametres)
    {
        var (visibles, limite) = Visibles();
        return magasin.Executer(() => magasin.Lignes(
                $"SELECT \"login\", \"libelle\", \"roles\"::text FROM {Table} WHERE ({condition}) AND {visibles} ORDER BY \"login\" COLLATE \"C\"",
                parametres.Concat(limite)))
            .Select(l => new PersonneAnnuaire((string)l[0]!, l[1] as string ?? (string)l[0]!,
                (JsonNode.Parse((string)l[2]!) as JsonArray ?? []).Select(r => r is JsonValue v && v.TryGetValue<string>(out var t) ? t : null)
                .OfType<string>().ToList()))
            .ToList();
    }

    public override PersonneAnnuaire? Trouver(string login) =>
        Lire("\"login\" = @login", [new ParametreSql("login", login, NpgsqlDbType.Text)]).FirstOrDefault() ?? Declaree(login);

    public override IReadOnlyList<PersonneAnnuaire> Personnes() => Fusionner(Lire("TRUE", []), Declarees());

    public override IReadOnlyList<PersonneAnnuaire> Membres(ModeleResolu modele, string roleModule)
    {
        var applicatifs = modele.Roles.Values.Where(r => r.Includes.Contains(roleModule)).Select(r => r.Name).ToArray();
        if (applicatifs.Length == 0) return [];
        var lues = Lire("jsonb_exists_any(\"roles\", @applicatifs)", [new ParametreSql("applicatifs", applicatifs, NpgsqlDbType.Array | NpgsqlDbType.Text)]);
        var declarees = Declarees().Where(p => p.Roles.Any(applicatifs.Contains)).ToList();
        if (declarees.Count > 0)
        {
            // Une personne déclarée dont la ligne existe est jugée sur sa ligne (rôles du dernier jeton).
            var connues = Lire("\"login\" = ANY(@logins)", [new ParametreSql("logins", declarees.Select(p => p.Login).ToArray(), NpgsqlDbType.Array | NpgsqlDbType.Text)])
                .Select(p => p.Login).ToHashSet(StringComparer.Ordinal);
            declarees = declarees.Where(p => !connues.Contains(p.Login)).ToList();
        }
        return Fusionner(lues, declarees);
    }

    /// <summary>Lignes de la base, et personnes déclarées qui n'y sont pas ; triées par identifiant de connexion.</summary>
    private static List<PersonneAnnuaire> Fusionner(List<PersonneAnnuaire> lues, IEnumerable<PersonneAnnuaire> declarees)
    {
        var logins = lues.Select(p => p.Login).ToHashSet(StringComparer.Ordinal);
        return lues.Concat(declarees.Where(p => !logins.Contains(p.Login))).OrderBy(p => p.Login, StringComparer.Ordinal).ToList();
    }
}
