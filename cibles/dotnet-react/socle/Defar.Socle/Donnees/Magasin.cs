using System.Globalization;
using System.Text;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using NodaTime;
using Npgsql;
using NpgsqlTypes;

namespace Defar.Socle.Donnees;

/// <summary>
/// Un enregistrement tel qu'il est rangé : identifiant, colonnes techniques et membres stockés. Dans
/// <see cref="Valeurs"/>, un attribut a sa valeur JSON (date <c>AAAA-MM-JJ</c>, date-heure UTC, heure
/// <c>HH:MM:SS</c>, nombre décimal), une relation vers un enregistrement l'identifiant de la cible (ou
/// <c>null</c>), une relation à plusieurs-plusieurs portée la liste des identifiants, un fichier son identifiant.
/// </summary>
public sealed class EnregistrementStocke
{
    public required string Id { get; init; }
    public long Ordre { get; set; }
    public int Version { get; set; } = 1;
    public bool Supprime { get; set; }
    public string? CreePar { get; set; }
    public Instant? CreeLe { get; set; }
    public string? ModifiePar { get; set; }
    public Instant? ModifieLe { get; set; }
    public Objet Valeurs { get; init; } = new();

    public object? Valeur(string membre) => Valeurs.TryGetValue(membre, out var v) ? v : null;

    public EnregistrementStocke Copie() => new()
    {
        Id = Id, Ordre = Ordre, Version = Version, Supprime = Supprime, CreePar = CreePar, CreeLe = CreeLe,
        ModifiePar = ModifiePar, ModifieLe = ModifieLe,
        Valeurs = new Objet(Valeurs.Select(p => KeyValuePair.Create(p.Key, p.Value is List<object?> l ? (object?)new List<object?>(l) : p.Value))),
    };
}

/// <summary>Un texte à lier contient U+0000, que PostgreSQL ne sait ni ranger ni comparer (le moteur en fait un <c>400</c>).</summary>
public sealed class ErreurCaractereNul() : Exception("le caractère U+0000 n'est pas admis");

/// <summary>Conversions entre les valeurs du socle et les colonnes PostgreSQL.</summary>
public static class ConversionsSql
{
    /// <summary>Valeur d'une colonne lue (<c>DBNull</c> : <c>null</c>).</summary>
    public static object? DepuisBase(object? valeur) => valeur switch
    {
        null or DBNull => null,
        Guid g => g.ToString("D"),
        long l => (decimal)l,
        int i => (decimal)i,
        short s => (decimal)s,
        decimal d => d,
        double x => (decimal)x,
        bool b => b,
        string s => s,
        byte[] o => o,
        DateOnly d => d.ToString("yyyy'-'MM'-'dd", CultureInfo.InvariantCulture),
        TimeOnly t => Temps.EcrireHeureServie(LocalTime.FromTimeOnly(t)),
        TimeSpan t => Temps.EcrireHeureServie(LocalTime.FromTicksSinceMidnight(t.Ticks)),
        DateTime d => Temps.EcrireInstantServi(Instant.FromDateTimeUtc(DateTime.SpecifyKind(d, DateTimeKind.Utc))),
        DateTimeOffset d => Temps.EcrireInstantServi(Instant.FromDateTimeOffset(d)),
        _ => throw new InvalidOperationException($"type de colonne inattendu : {valeur.GetType().Name}"),
    };

    /// <summary>Type Npgsql de la colonne d'un membre stocké.</summary>
    public static NpgsqlDbType TypeDe(Membre membre) => membre switch
    {
        Relation => NpgsqlDbType.Uuid,
        Attribut { Type: "file" or "image" } => NpgsqlDbType.Uuid,
        Attribut a => a.Type switch
        {
            "integer" => NpgsqlDbType.Bigint,
            "decimal" or "amount" => NpgsqlDbType.Numeric,
            "boolean" => NpgsqlDbType.Boolean,
            "date" => NpgsqlDbType.Date,
            "time" => NpgsqlDbType.Time,
            "datetime" => NpgsqlDbType.TimestampTz,
            _ => NpgsqlDbType.Text,
        },
        _ => throw new InvalidOperationException(),
    };

    /// <summary>
    /// Valeur à lier pour un membre stocké. Une valeur qui ne se range pas dans la colonne (identifiant qui n'est
    /// pas un UUID, texte à la place d'un nombre…) est rangée vide : elle a déjà donné une erreur de validation,
    /// et l'écriture sera annulée.
    /// </summary>
    public static object VersBase(Membre membre, object? valeur, DateTimeZone fuseau)
    {
        if (valeur is null) return DBNull.Value;
        switch (TypeDe(membre))
        {
            case NpgsqlDbType.Uuid:
                var id = valeur switch
                {
                    string s => s,
                    IReadOnlyDictionary<string, object?> o when o.TryGetValue("id", out var v) => v as string,
                    _ => null,
                };
                return id is not null && IdentifiantRecu.Lire(id, out var g) ? g : DBNull.Value;
            case NpgsqlDbType.Bigint:
                return valeur is decimal d && d == decimal.Truncate(d) && d >= long.MinValue && d <= long.MaxValue ? (long)d : DBNull.Value;
            case NpgsqlDbType.Numeric:
                return valeur is decimal n ? n : DBNull.Value;
            case NpgsqlDbType.Boolean:
                return valeur is bool b ? b : DBNull.Value;
            case NpgsqlDbType.Date:
                return valeur is string sd && Temps.LireDate(sd) is { } date ? date.ToDateOnly() : DBNull.Value;
            case NpgsqlDbType.Time:
                return valeur is string st && Temps.LireHeure(st) is { } heure ? heure.ToTimeOnly() : DBNull.Value;
            case NpgsqlDbType.TimestampTz:
                return valeur is string si && Temps.LireInstant(si, fuseau) is { } instant ? instant.ToDateTimeUtc() : DBNull.Value;
            default:
                return valeur is string texte ? texte : DBNull.Value;
        }
    }
}

/// <summary>
/// Magasin PostgreSQL d'une application (Npgsql seul) : transactions, lecture et écriture des enregistrements
/// d'après le modèle, requêtes paramétrées. Chaque opération du moteur se fait dans une transaction : toute erreur
/// annule tout ce qu'elle a écrit ; une transaction ouverte dans une autre est absorbée par la plus externe
/// (docs/execution.md, « Stockage »).
/// </summary>
public sealed class Magasin(ModeleResolu modele, NpgsqlDataSource source)
{
    private sealed class Etat(NpgsqlConnection connexion, NpgsqlTransaction transaction)
    {
        public NpgsqlConnection Connexion { get; } = connexion;
        public NpgsqlTransaction Transaction { get; } = transaction;
        public List<Action> ApresValidation { get; } = [];
    }

    private readonly AsyncLocal<Etat?> courant = new();
    private readonly DateTimeZone fuseau = Temps.Fuseau(modele.App.Locale.Timezone);

    public ModeleResolu Modele { get; } = modele;
    public NpgsqlDataSource Source { get; } = source;
    public bool EnTransaction => courant.Value is not null;

    private Etat Actif => courant.Value ?? throw new InvalidOperationException("aucune transaction ouverte : le magasin s'utilise dans Executer");

    /// <summary>
    /// Exécute <paramref name="travail"/> dans une transaction : validée à la fin, annulée sur erreur ou si
    /// <paramref name="annuler"/>. Dans une transaction déjà ouverte, le travail s'y fait (absorbé).
    /// </summary>
    public T Executer<T>(Func<T> travail, bool annuler = false)
    {
        if (courant.Value is not null) return travail();
        using var connexion = Source.OpenConnection();
        using var transaction = connexion.BeginTransaction();
        var etat = new Etat(connexion, transaction);
        courant.Value = etat;
        T resultat;
        try
        {
            resultat = travail();
            if (annuler) transaction.Rollback();
            else transaction.Commit();
        }
        catch
        {
            try
            {
                transaction.Rollback();
            }
            catch (Exception e) when (e is NpgsqlException or InvalidOperationException)
            {
                // la connexion est perdue : l'erreur d'origine compte seule
            }
            throw;
        }
        finally
        {
            courant.Value = null;
        }
        if (!annuler) foreach (var action in etat.ApresValidation) action();
        return resultat;
    }

    public void Executer(Action travail, bool annuler = false) => Executer<object?>(() => { travail(); return null; }, annuler);

    /// <summary>Action à faire une fois la transaction externe validée (livraison des événements).</summary>
    public void ApresValidation(Action action)
    {
        if (courant.Value is null) action();
        else courant.Value.ApresValidation.Add(action);
    }

    private int pointsDeReprise;

    /// <summary>
    /// Exécute <paramref name="travail"/> derrière un point de reprise de la transaction courante : une erreur annule
    /// ses seules écritures (puis est relevée), le reste de la transaction continue (réactions aux événements).
    /// </summary>
    public void PointDeReprise(Action travail)
    {
        var etat = Actif;
        var nom = $"reprise_{Interlocked.Increment(ref pointsDeReprise)}";
        etat.Transaction.Save(nom);
        var actions = etat.ApresValidation.Count;
        try
        {
            travail();
            etat.Transaction.Release(nom);
        }
        catch
        {
            etat.Transaction.Rollback(nom);
            etat.ApresValidation.RemoveRange(actions, etat.ApresValidation.Count - actions);
            throw;
        }
    }

    // ------------------------------------------------------------------ requêtes

    public NpgsqlCommand Commande(string sql, IEnumerable<ParametreSql>? parametres = null)
    {
        var etat = Actif;
        var commande = new NpgsqlCommand(sql, etat.Connexion, etat.Transaction);
        foreach (var p in parametres ?? [])
        {
            // Filet : PostgreSQL refuse U+0000 dans un texte ; on le dit (400) au lieu d'une erreur de la base (500).
            if (p.Valeur is string s && s.Contains('\0') || p.Valeur is string[] l && l.Any(x => x.Contains('\0')))
                throw new ErreurCaractereNul();
            commande.Parameters.Add(new NpgsqlParameter(p.Nom, p.Type) { Value = p.Valeur });
        }
        return commande;
    }

    /// <summary>Lignes d'une requête, valeurs converties par <see cref="ConversionsSql.DepuisBase"/>.</summary>
    public List<object?[]> Lignes(string sql, IEnumerable<ParametreSql>? parametres = null)
    {
        using var commande = Commande(sql, parametres);
        using var lecteur = commande.ExecuteReader();
        var lignes = new List<object?[]>();
        while (lecteur.Read())
        {
            var ligne = new object?[lecteur.FieldCount];
            for (var i = 0; i < ligne.Length; i++) ligne[i] = ConversionsSql.DepuisBase(lecteur.IsDBNull(i) ? null : lecteur.GetValue(i));
            lignes.Add(ligne);
        }
        return lignes;
    }

    public int Modifier(string sql, IEnumerable<ParametreSql>? parametres = null)
    {
        using var commande = Commande(sql, parametres);
        return commande.ExecuteNonQuery();
    }

    /// <summary>Identifiants retenus par une condition (enregistrements vivants), dans l'ordre demandé (création par défaut).</summary>
    public List<string> Identifiants(RequeteSql requete, string condition, string? ordre = null, int? limite = null, long? decalage = null)
    {
        var vivants = requete.Entite.Behaviors.SoftDelete ? $" AND NOT {requete.Alias}.\"_supprime\"" : "";
        var sql = new StringBuilder($"SELECT {requete.Alias}.\"id\" FROM {requete.From()}\nWHERE ({condition}){vivants}\nORDER BY ");
        sql.Append(ordre is null ? "" : ordre + ", ").Append($"{requete.Alias}.\"_ordre\"");
        if (limite is not null) sql.Append($" LIMIT {limite.Value.ToString(CultureInfo.InvariantCulture)}");
        if (decalage is > 0) sql.Append($" OFFSET {decalage.Value.ToString(CultureInfo.InvariantCulture)}");
        return Lignes(sql.ToString(), requete.Parametres).Select(l => (string)l[0]!).ToList();
    }

    public long Compter(RequeteSql requete, string condition)
    {
        var vivants = requete.Entite.Behaviors.SoftDelete ? $" AND NOT {requete.Alias}.\"_supprime\"" : "";
        using var commande = Commande($"SELECT COUNT(*) FROM {requete.From()}\nWHERE ({condition}){vivants}", requete.Parametres);
        return (long)commande.ExecuteScalar()!;
    }

    // ------------------------------------------------------------------ enregistrements

    private static string G(string identifiant) => NomsSql.Guillemets(identifiant);

    private static IEnumerable<Membre> Stockes(Entite entite) => entite.Membres.Where(m => Porteur.EstStocke(entite, m));

    private static IEnumerable<Relation> LiaisonsPortees(Entite entite) =>
        entite.Relations.Where(r => r.Cardinalite == "manyToMany" && Porteur.PorteLaRelation(entite, r));

    private static string ColonnesLues(Entite entite)
    {
        var colonnes = new List<string> { "\"id\"", "\"_ordre\"", "\"_version\"" };
        colonnes.Add(entite.Behaviors.SoftDelete ? "\"_supprime\"" : "false");
        if (entite.Behaviors.Audit) colonnes.AddRange(["\"_cree_par\"", "\"_cree_le\"", "\"_modifie_par\"", "\"_modifie_le\""]);
        else colonnes.AddRange(["NULL", "NULL", "NULL", "NULL"]);
        colonnes.AddRange(Stockes(entite).Select(m => G(NomsSql.Colonne(m))));
        return string.Join(", ", colonnes);
    }

    private EnregistrementStocke Construire(Entite entite, object?[] ligne)
    {
        var enregistrement = new EnregistrementStocke
        {
            Id = (string)ligne[0]!,
            Ordre = (long)(decimal)ligne[1]!,
            Version = (int)(decimal)ligne[2]!,
            Supprime = ligne[3] is true,
            CreePar = ligne[4] as string,
            CreeLe = ligne[5] is string c ? Temps.LireInstant(c, DateTimeZone.Utc) : null,
            ModifiePar = ligne[6] as string,
            ModifieLe = ligne[7] is string m ? Temps.LireInstant(m, DateTimeZone.Utc) : null,
        };
        var i = 8;
        foreach (var membre in Stockes(entite)) enregistrement.Valeurs[membre.Name] = ligne[i++];
        return enregistrement;
    }

    /// <summary>
    /// Un enregistrement par son identifiant (supprimé logiquement compris si <paramref name="supprimesAussi"/>), ou
    /// <c>null</c> ; <paramref name="verrouiller"/> : <c>FOR UPDATE</c>, jusqu'à la fin de la transaction.
    /// </summary>
    public EnregistrementStocke? Lire(Entite entite, string id, bool supprimesAussi = false, bool verrouiller = false)
    {
        if (!IdentifiantRecu.Lire(id, out var guid)) return null;
        var vivants = entite.Behaviors.SoftDelete && !supprimesAussi ? " AND NOT \"_supprime\"" : "";
        var verrou = verrouiller ? " FOR UPDATE" : "";
        var lignes = Lignes($"SELECT {ColonnesLues(entite)} FROM {G(NomsSql.Table(entite))} WHERE \"id\" = @id{vivants}{verrou}",
            [new ParametreSql("id", guid, NpgsqlDbType.Uuid)]);
        if (lignes.Count == 0) return null;
        var enregistrement = Construire(entite, lignes[0]);
        LireLiaisons(entite, [enregistrement]);
        return enregistrement;
    }

    /// <summary>Enregistrements vivants parmi <paramref name="ids"/>, dans l'ordre de création.</summary>
    public List<EnregistrementStocke> LireTous(Entite entite, IReadOnlyCollection<string> ids)
    {
        var guids = ids.Select(i => IdentifiantRecu.Lire(i, out var g) ? g : Guid.Empty).Where(g => g != Guid.Empty).Distinct().ToArray();
        if (guids.Length == 0) return [];
        var vivants = entite.Behaviors.SoftDelete ? " AND NOT \"_supprime\"" : "";
        var resultat = Lignes($"SELECT {ColonnesLues(entite)} FROM {G(NomsSql.Table(entite))} WHERE \"id\" = ANY(@ids){vivants} ORDER BY \"_ordre\"",
            [new ParametreSql("ids", guids, NpgsqlDbType.Array | NpgsqlDbType.Uuid)]).Select(l => Construire(entite, l)).ToList();
        LireLiaisons(entite, resultat);
        return resultat;
    }

    private void LireLiaisons(Entite entite, IReadOnlyList<EnregistrementStocke> enregistrements)
    {
        if (enregistrements.Count == 0) return;
        foreach (var relation in LiaisonsPortees(entite))
        {
            var parSource = enregistrements.ToDictionary(e => e.Id, StringComparer.Ordinal);
            foreach (var e in enregistrements) e.Valeurs[relation.Name] = new List<object?>();
            var lignes = Lignes($"SELECT \"source_id\", \"cible_id\" FROM {G(NomsSql.TableDeLiaison(entite, relation))} " +
                                "WHERE \"source_id\" = ANY(@ids) ORDER BY \"source_id\", \"rang\"",
                [new ParametreSql("ids", enregistrements.Select(e => Guid.Parse(e.Id)).ToArray(), NpgsqlDbType.Array | NpgsqlDbType.Uuid)]);
            foreach (var ligne in lignes) ((List<object?>)parSource[(string)ligne[0]!].Valeurs[relation.Name]!).Add(ligne[1]);
        }
    }

    /// <summary>
    /// Identifiants des enregistrements vivants liés à <paramref name="id"/> par une relation que
    /// l'entité ne porte pas (côté <c>oneToMany</c>, côté non porteur d'une <c>oneToOne</c> ou d'une
    /// <c>manyToMany</c>), ou par une <c>manyToMany</c> portée (cibles vivantes, dans l'ordre de la relation).
    /// </summary>
    public List<string> Lies(Entite entite, Relation relation, string id)
    {
        if (!IdentifiantRecu.Lire(id, out var guid)) return [];
        var cible = Modele.Entite(relation.Target);
        var vivants = cible.Behaviors.SoftDelete ? " AND NOT c.\"_supprime\"" : "";
        var parametre = new ParametreSql("id", guid, NpgsqlDbType.Uuid);
        if (relation.Cardinalite == "manyToMany")
        {
            if (Porteur.PorteLaRelation(entite, relation))
                return Lignes($"SELECT c.\"id\" FROM {G(NomsSql.TableDeLiaison(entite, relation))} l JOIN {G(NomsSql.Table(cible))} c ON c.\"id\" = l.\"cible_id\" " +
                              $"WHERE l.\"source_id\" = @id{vivants} ORDER BY l.\"rang\"", [parametre]).Select(l => (string)l[0]!).ToList();
            var inverse = (Relation)cible.Membre(relation.Inverse!)!;
            return Lignes($"SELECT c.\"id\" FROM {G(NomsSql.TableDeLiaison(cible, inverse))} l JOIN {G(NomsSql.Table(cible))} c ON c.\"id\" = l.\"source_id\" " +
                          $"WHERE l.\"cible_id\" = @id{vivants} ORDER BY c.\"_ordre\"", [parametre]).Select(l => (string)l[0]!).ToList();
        }
        var lien = cible.Membre(relation.Inverse ?? throw new ErreurModele($"relation « {relation.Name} » sans inverse"))
                   ?? throw new ErreurModele($"inverse « {relation.Inverse} » introuvable sur « {cible.Reference} »");
        return Lignes($"SELECT c.\"id\" FROM {G(NomsSql.Table(cible))} c WHERE c.{G(NomsSql.Colonne(lien))} = @id{vivants} ORDER BY c.\"_ordre\"",
            [parametre]).Select(l => (string)l[0]!).ToList();
    }

    /// <summary>Écrit un nouvel enregistrement (et ses liaisons) ; renseigne son rang de création.</summary>
    public void Inserer(Entite entite, EnregistrementStocke e)
    {
        var colonnes = new List<string> { "\"id\"", "\"_version\"" };
        var parametres = new List<ParametreSql> { new("id", Guid.Parse(e.Id), NpgsqlDbType.Uuid), new("version", e.Version, NpgsqlDbType.Integer) };
        AjouterTechniques(entite, e, colonnes, parametres, creation: true);
        foreach (var membre in Stockes(entite))
        {
            colonnes.Add(G(NomsSql.Colonne(membre)));
            parametres.Add(new ParametreSql($"m{parametres.Count}", ConversionsSql.VersBase(membre, e.Valeur(membre.Name), fuseau), ConversionsSql.TypeDe(membre)));
        }
        var sql = $"INSERT INTO {G(NomsSql.Table(entite))} ({string.Join(", ", colonnes)}) VALUES ({string.Join(", ", parametres.Select(p => "@" + p.Nom))}) RETURNING \"_ordre\"";
        using (var commande = Commande(sql, parametres)) e.Ordre = (long)commande.ExecuteScalar()!;
        EcrireLiaisons(entite, e, creation: true);
    }

    /// <summary>Réécrit un enregistrement existant (colonnes techniques, membres stockés, liaisons).</summary>
    public void MettreAJour(Entite entite, EnregistrementStocke e)
    {
        var affectations = new List<string> { "\"_version\" = @version" };
        var parametres = new List<ParametreSql> { new("id", Guid.Parse(e.Id), NpgsqlDbType.Uuid), new("version", e.Version, NpgsqlDbType.Integer) };
        var colonnes = new List<string>();
        AjouterTechniques(entite, e, colonnes, parametres, creation: false);
        for (var i = 0; i < colonnes.Count; i++) affectations.Add($"{colonnes[i]} = @{parametres[i + 2].Nom}");
        foreach (var membre in Stockes(entite))
        {
            var p = new ParametreSql($"m{parametres.Count}", ConversionsSql.VersBase(membre, e.Valeur(membre.Name), fuseau), ConversionsSql.TypeDe(membre));
            parametres.Add(p);
            affectations.Add($"{G(NomsSql.Colonne(membre))} = @{p.Nom}");
        }
        Modifier($"UPDATE {G(NomsSql.Table(entite))} SET {string.Join(", ", affectations)} WHERE \"id\" = @id", parametres);
        EcrireLiaisons(entite, e, creation: false);
    }

    private static void AjouterTechniques(Entite entite, EnregistrementStocke e, List<string> colonnes, List<ParametreSql> parametres, bool creation)
    {
        if (entite.Behaviors.SoftDelete)
        {
            colonnes.Add("\"_supprime\"");
            parametres.Add(new ParametreSql("supprime", e.Supprime, NpgsqlDbType.Boolean));
        }
        if (!entite.Behaviors.Audit) return;
        object Instant(Instant? i) => i is { } v ? v.ToDateTimeUtc() : DBNull.Value;
        colonnes.AddRange(["\"_cree_par\"", "\"_cree_le\"", "\"_modifie_par\"", "\"_modifie_le\""]);
        parametres.Add(new ParametreSql("cree_par", (object?)e.CreePar ?? DBNull.Value, NpgsqlDbType.Text));
        parametres.Add(new ParametreSql("cree_le", Instant(e.CreeLe), NpgsqlDbType.TimestampTz));
        parametres.Add(new ParametreSql("modifie_par", (object?)e.ModifiePar ?? DBNull.Value, NpgsqlDbType.Text));
        parametres.Add(new ParametreSql("modifie_le", Instant(e.ModifieLe), NpgsqlDbType.TimestampTz));
        _ = creation;
    }

    private void EcrireLiaisons(Entite entite, EnregistrementStocke e, bool creation)
    {
        foreach (var relation in LiaisonsPortees(entite))
        {
            var table = G(NomsSql.TableDeLiaison(entite, relation));
            var source = new ParametreSql("source", Guid.Parse(e.Id), NpgsqlDbType.Uuid);
            if (!creation) Modifier($"DELETE FROM {table} WHERE \"source_id\" = @source", [source]);
            var rang = 0;
            var vus = new HashSet<Guid>();
            foreach (var cible in e.Valeur(relation.Name) as IEnumerable<object?> ?? [])
            {
                if (ConversionsSql.VersBase(relation, cible, DateTimeZone.Utc) is not Guid g || !vus.Add(g)) continue;
                Modifier($"INSERT INTO {table} (\"source_id\", \"cible_id\", \"rang\") VALUES (@source, @cible, @rang)",
                    [source, new ParametreSql("cible", g, NpgsqlDbType.Uuid), new ParametreSql("rang", rang++, NpgsqlDbType.Integer)]);
            }
        }
    }

    /// <summary>Supprime un enregistrement : logiquement (<c>_supprime</c>) ou physiquement (ses liaisons avec lui).</summary>
    public void Supprimer(Entite entite, EnregistrementStocke e, bool logique)
    {
        if (logique)
        {
            e.Supprime = true;
            MettreAJour(entite, e);
            return;
        }
        var id = Guid.Parse(e.Id);
        // Les liaisons qui le désignent comme cible (la source est supprimée par la cascade de la base).
        foreach (var autre in Modele.Entites.Values)
            foreach (var relation in LiaisonsPortees(autre).Where(r => r.Target == entite.Reference))
                Modifier($"DELETE FROM {G(NomsSql.TableDeLiaison(autre, relation))} WHERE \"cible_id\" = @id", [new ParametreSql("id", id, NpgsqlDbType.Uuid)]);
        Modifier($"DELETE FROM {G(NomsSql.Table(entite))} WHERE \"id\" = @id", [new ParametreSql("id", id, NpgsqlDbType.Uuid)]);
    }

    /// <summary>
    /// Un autre enregistrement vivant a-t-il les mêmes valeurs (égalité stricte) pour ces membres stockés ?
    /// </summary>
    public bool ExisteAutre(Entite entite, IReadOnlyList<(Membre Membre, object? Valeur)> valeurs, string? exclu)
    {
        var conditions = new List<string>();
        var parametres = new List<ParametreSql>();
        foreach (var (membre, valeur) in valeurs)
        {
            var base_ = ConversionsSql.VersBase(membre, valeur, fuseau);
            if (base_ is DBNull) return false;
            var nom = $"v{parametres.Count}";
            parametres.Add(new ParametreSql(nom, base_, ConversionsSql.TypeDe(membre)));
            conditions.Add($"{G(NomsSql.Colonne(membre))} = @{nom}");
        }
        if (exclu is not null && IdentifiantRecu.Lire(exclu, out var g))
        {
            parametres.Add(new ParametreSql("exclu", g, NpgsqlDbType.Uuid));
            conditions.Add("\"id\" <> @exclu");
        }
        if (entite.Behaviors.SoftDelete) conditions.Add("NOT \"_supprime\"");
        return Lignes($"SELECT 1 FROM {G(NomsSql.Table(entite))} WHERE {string.Join(" AND ", conditions)} LIMIT 1", parametres).Count > 0;
    }

    /// <summary>
    /// Entité d'un enregistrement vivant qui désigne <paramref name="id"/> par une relation (hors lien caché
    /// et hors parent de composition), ou <c>null</c> s'il n'est pas utilisé.
    /// </summary>
    public Entite? Utilisateur(Entite entite, string id)
    {
        var guid = Guid.Parse(id);
        foreach (var autre in Modele.Entites.Values)
            foreach (var relation in autre.Relations.Where(r => r.Target == entite.Reference && !r.Hidden))
            {
                if (relation.Inverse is not null && entite.Membre(relation.Inverse) is Relation { Composition: true }) continue;
                var vivants = autre.Behaviors.SoftDelete ? " AND NOT s.\"_supprime\"" : "";
                string? sql = null;
                if (relation.VersUn && Porteur.PorteLaRelation(autre, relation))
                    sql = $"SELECT 1 FROM {G(NomsSql.Table(autre))} s WHERE s.{G(NomsSql.Colonne(relation))} = @id{vivants} LIMIT 1";
                else if (relation.Cardinalite == "manyToMany" && Porteur.PorteLaRelation(autre, relation))
                    sql = $"SELECT 1 FROM {G(NomsSql.TableDeLiaison(autre, relation))} l JOIN {G(NomsSql.Table(autre))} s ON s.\"id\" = l.\"source_id\" " +
                          $"WHERE l.\"cible_id\" = @id{vivants} LIMIT 1";
                if (sql is not null && Lignes(sql, [new ParametreSql("id", guid, NpgsqlDbType.Uuid)]).Count > 0) return autre;
            }
        return null;
    }

    // ------------------------------------------------------------------ fichiers

    /// <summary>Description d'un fichier déposé (<c>{ id, name, size, contentType }</c>), ou <c>null</c>.</summary>
    public Objet? Fichier(string id)
    {
        if (!IdentifiantRecu.Lire(id, out var guid)) return null;
        var lignes = Lignes($"SELECT \"id\", \"nom\", \"taille\", \"type_contenu\" FROM {G(SchemaSql.TableFichiers)} WHERE \"id\" = @id",
            [new ParametreSql("id", guid, NpgsqlDbType.Uuid)]);
        if (lignes.Count == 0) return null;
        return new Objet { ["id"] = lignes[0][0], ["name"] = lignes[0][1], ["size"] = lignes[0][2], ["contentType"] = lignes[0][3] };
    }

    /// <summary>Dépose un fichier (utilisé par le chargement des données et, plus tard, par <c>POST /api/files</c>).</summary>
    public Objet Deposer(string nom, string typeContenu, byte[] contenu, string? deposePar, Instant le)
    {
        var id = Guid.CreateVersion7();
        Modifier($"INSERT INTO {G(SchemaSql.TableFichiers)} (\"id\", \"nom\", \"type_contenu\", \"taille\", \"contenu\", \"depose_par\", \"depose_le\") " +
                 "VALUES (@id, @nom, @type, @taille, @contenu, @par, @le)",
        [
            new ParametreSql("id", id, NpgsqlDbType.Uuid), new ParametreSql("nom", nom, NpgsqlDbType.Text),
            new ParametreSql("type", typeContenu, NpgsqlDbType.Text), new ParametreSql("taille", (long)contenu.Length, NpgsqlDbType.Bigint),
            new ParametreSql("contenu", contenu, NpgsqlDbType.Bytea), new ParametreSql("par", (object?)deposePar ?? DBNull.Value, NpgsqlDbType.Text),
            new ParametreSql("le", le.ToDateTimeUtc(), NpgsqlDbType.TimestampTz),
        ]);
        return new Objet { ["id"] = id.ToString("D"), ["name"] = nom, ["size"] = (decimal)contenu.Length, ["contentType"] = typeContenu };
    }

    /// <summary>Fichier déposé : nom, type de contenu, contenu et auteur du dépôt, ou <c>null</c>.</summary>
    public (string Nom, string TypeContenu, byte[] Contenu, string? DeposePar)? ContenuFichier(string id)
    {
        if (!IdentifiantRecu.Lire(id, out var guid)) return null;
        var lignes = Lignes($"SELECT \"nom\", \"type_contenu\", \"contenu\", \"depose_par\" FROM {G(SchemaSql.TableFichiers)} WHERE \"id\" = @id",
            [new ParametreSql("id", guid, NpgsqlDbType.Uuid)]);
        if (lignes.Count == 0) return null;
        return ((string)lignes[0][0]!, (string)lignes[0][1]!, lignes[0][2] as byte[] ?? [], lignes[0][3] as string);
    }

    /// <summary>Identifiants des enregistrements vivants de l'entité dont l'attribut fichier <paramref name="attribut"/> vaut <paramref name="fichier"/>.</summary>
    public List<string> ReferencesAuFichier(Entite entite, Attribut attribut, string fichier)
    {
        if (!IdentifiantRecu.Lire(fichier, out var guid)) return [];
        var vivants = entite.Behaviors.SoftDelete ? " AND NOT \"_supprime\"" : "";
        return Lignes($"SELECT \"id\" FROM {G(NomsSql.Table(entite))} WHERE {G(NomsSql.Colonne(attribut))} = @f{vivants}",
                [new ParametreSql("f", guid, NpgsqlDbType.Uuid)])
            .Select(l => l[0]!.ToString()!).ToList();
    }

    /// <summary>Vide toutes les tables (réinitialisation du mode essai).</summary>
    public void Vider()
    {
        var tables = SchemaSql.Schema(Modele).Tables.Select(t => G(t.Nom));
        Modifier($"TRUNCATE {string.Join(", ", tables)}");
    }
}
