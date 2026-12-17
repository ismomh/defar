using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;
using NodaTime;
using NodaTime.Text;
using NpgsqlTypes;

namespace Defar.Socle.Processus;

// Notifications (docs/execution.md, « Notifications ») et tâches (« Tâches ») : rendu des modèles, rangement dans
// defar_notification, lecture par l'utilisateur ; une tâche par étape en attente dont il est approbateur.
public sealed partial class MoteurProcessus
{
    private static string TableNotifications => NomsSql.Guillemets(SchemaSql.TableNotifications);

    private const string ColonnesNotification =
        "\"id\"::text, \"destinataire\", \"modele\", \"libelle\", \"canaux\"::text, \"sujet\", \"corps\", \"entite\", \"enregistrement\", \"ecran\", \"emise_le\", \"lue\"";

    [GeneratedRegex(@"\{\{\s*([^{}]*?)\s*\}\}", RegexOptions.CultureInvariant)]
    private static partial Regex Variable();

    // ------------------------------------------------------------------ production

    /// <summary>
    /// Destinataires d'une action <c>notify</c> : <c>{ role }</c> (membres du rôle de module), sinon une expression
    /// évaluée sur l'enregistrement ou la charge utile, ramenée à des identifiants de connexion.
    /// </summary>
    private List<string> Destinataires(Operation op, JsonNode? a, object donnees)
    {
        if (a is JsonObject o && o.Count == 1 && o["role"] is JsonValue r && r.TryGetValue<string>(out var role)) return MembresDuRole(op, role);
        return Designer(op, op.Evaluer(a, donnees));
    }

    /// <summary>
    /// Produit une notification pour un destinataire : sujet et corps rendus sur <paramref name="donnees"/>
    /// (enregistrement ou charge utile d'un événement) et les variables du moteur.
    /// </summary>
    private void Notifier(Operation op, string destinataire, string reference, object? donnees, string? entite, string? enregistrement,
        IReadOnlyDictionary<string, object?>? variables)
    {
        if (!Modele.Notifications.TryGetValue(reference, out var modele))
            throw new InvalidOperationException($"modèle de notification inconnu : « {reference} »");
        string Rendre(string gabarit) => Variable().Replace(gabarit, m => Rendu(op, m.Groups[1].Value, donnees, variables));
        op.Magasin.Modifier(
            $"INSERT INTO {TableNotifications} (\"id\", \"destinataire\", \"modele\", \"libelle\", \"canaux\", \"sujet\", \"corps\", \"entite\", \"enregistrement\", \"ecran\", \"emise_le\") " +
            "VALUES (@id, @dest, @modele, @libelle, @canaux, @sujet, @corps, @entite, @enr, @ecran, @le)",
            [
                new ParametreSql("id", Guid.CreateVersion7(), NpgsqlDbType.Uuid), new ParametreSql("dest", destinataire, NpgsqlDbType.Text),
                new ParametreSql("modele", reference, NpgsqlDbType.Text), new ParametreSql("libelle", modele.Label, NpgsqlDbType.Text),
                new ParametreSql("canaux", Valeurs.Ecrire(modele.Channels.Cast<object?>().ToList()), NpgsqlDbType.Jsonb),
                new ParametreSql("sujet", Rendre(modele.Subject), NpgsqlDbType.Text), new ParametreSql("corps", Rendre(modele.Body), NpgsqlDbType.Text),
                new ParametreSql("entite", (object?)entite ?? DBNull.Value, NpgsqlDbType.Text),
                new ParametreSql("enr", (object?)enregistrement ?? DBNull.Value, NpgsqlDbType.Text),
                new ParametreSql("ecran", (object?)modele.Screen ?? DBNull.Value, NpgsqlDbType.Text),
                new ParametreSql("le", op.Maintenant.ToDateTimeUtc(), NpgsqlDbType.TimestampTz),
            ]);
    }

    /// <summary>
    /// Rendu d'une variable <c>{{chemin}}</c> : variable du moteur, sinon valeur lue sur les données ; un code
    /// d'énumération (chemin vers un attribut <c>enum</c>) par son libellé, toute autre valeur selon sa nature, quel que
    /// soit le type déclaré (comme la référence : un texte qui a la forme d'une date est rendu comme une date).
    /// </summary>
    private string Rendu(Operation op, string chemin, object? donnees, IReadOnlyDictionary<string, object?>? variables)
    {
        if (variables is not null && variables.TryGetValue(chemin, out var variable)) return Texte(op, variable);
        var valeur = Evaluateur.LireVariable(chemin, new Portee(donnees));
        if (donnees is Vue vue && MembreDuChemin(vue.Entite, chemin) is Attribut { Enum: { } en } && valeur is string code
            && Modele.Enums.TryGetValue(en, out var enumeration))
            return enumeration.Values.FirstOrDefault(v => v.Code == code)?.Label ?? code;
        return Texte(op, valeur);
    }

    private Membre? MembreDuChemin(Entite entite, string chemin)
    {
        var segments = chemin.Split('.');
        var courante = entite;
        for (var i = 0; i < segments.Length; i++)
        {
            var membre = courante.Membre(segments[i]);
            if (membre is null) return null;
            if (i == segments.Length - 1) return membre;
            if (membre is not Relation r) return null;
            courante = Modele.Entite(r.Target);
        }
        return null;
    }

    /// <summary>Format des nombres en français : espace fine insécable entre les milliers, virgule décimale, trois décimales au plus.</summary>
    private static readonly NumberFormatInfo FormatNombres = new()
    {
        NumberGroupSeparator = " ", NumberDecimalSeparator = ",", NegativeSign = "-", NumberGroupSizes = [3],
    };

    private static readonly LocalDatePattern DateCourte = LocalDatePattern.CreateWithInvariantCulture("dd'/'MM'/'uuuu");
    private static readonly LocalDateTimePattern DateHeureCourte = LocalDateTimePattern.CreateWithInvariantCulture("dd'/'MM'/'uuuu HH':'mm");

    /// <summary>Texte d'une valeur dans une notification (langue de l'application), selon sa nature.</summary>
    private string Texte(Operation op, object? valeur)
    {
        switch (valeur)
        {
            case null:
                return "";
            case Vue v:
                return v["_display"] as string ?? "";
            case IReadOnlyDictionary<string, object?> o:
                // Comme la référence : _display, à défaut name, à défaut id ; un texte tel quel, autre chose écrit en JSON.
                return new[] { "_display", "name", "id" }.Select(c => o.GetValueOrDefault(c)).FirstOrDefault(v => v is not null) switch
                {
                    null => "",
                    string s => s,
                    var v => Valeurs.Ecrire(v),
                };
            case IReadOnlyList<object?> liste:
                return string.Join(", ", liste.Select(x => Texte(op, x)));
            case bool b:
                return b ? "oui" : "non";
            case decimal nombre:
                return Math.Round(nombre, 3, MidpointRounding.AwayFromZero).ToString("#,##0.###", FormatNombres);
            case string texte:
                return Temps.NatureDe(texte) switch
                {
                    Nature.Date when Temps.LireDate(texte) is { } date => DateCourte.Format(date),
                    Nature.Instant when Temps.LireInstant(texte, op.Fuseau) is { } instant => DateHeureCourte.Format(instant.InZone(op.Fuseau).LocalDateTime),
                    _ => texte,
                };
            default:
                return Valeurs.Apercu(valeur);
        }
    }

    // ------------------------------------------------------------------ lecture

    private Objet NotificationServie(object?[] l, bool journal)
    {
        var o = new Objet { ["id"] = l[0] };
        if (journal) o["to"] = l[1];
        o["template"] = l[2];
        o["label"] = l[3];
        o["channels"] = Valeurs.Lire((string)l[4]!);
        o["subject"] = l[5];
        o["body"] = l[6];
        o["entity"] = l[7];
        o["record"] = l[8];
        o["screen"] = l[9];
        o["at"] = Instant(l[10]);
        if (!journal) o["read"] = l[11];
        return o;
    }

    private static string ConditionNotifications(bool nonLues) =>
        "\"destinataire\" = @dest AND \"canaux\" @> '[\"inApp\"]'::jsonb" + (nonLues ? " AND NOT \"lue\"" : "");

    public Objet Notifications(Session session, string? page, string? taille, bool nonLues) => moteur.Executer(session, op =>
    {
        var (p, t) = (ParametresListe.LirePage(page), ParametresListe.LireTaille(taille));
        var dest = new ParametreSql("dest", session.Login ?? "", NpgsqlDbType.Text);
        var total = (decimal)op.Magasin.Lignes($"SELECT count(*) FROM {TableNotifications} WHERE {ConditionNotifications(nonLues)}", [dest])[0][0]!;
        var items = op.Magasin.Lignes(
                $"SELECT {ColonnesNotification} FROM {TableNotifications} WHERE {ConditionNotifications(nonLues)} ORDER BY \"rang\" DESC LIMIT @t OFFSET @d",
                [dest, new ParametreSql("t", t, NpgsqlDbType.Integer), new ParametreSql("d", (p - 1) * t, NpgsqlDbType.Bigint)])
            .Select(l => (object?)NotificationServie(l, journal: false)).ToList();
        return new Objet { ["items"] = items, ["page"] = (decimal)p, ["size"] = (decimal)t, ["total"] = total };
    });

    public Objet CompterNotifications(Session session) => moteur.Executer(session, op =>
    {
        var total = (decimal)op.Magasin.Lignes($"SELECT count(*) FROM {TableNotifications} WHERE {ConditionNotifications(true)}",
            [new ParametreSql("dest", session.Login ?? "", NpgsqlDbType.Text)])[0][0]!;
        return new Objet { ["count"] = total };
    });

    public void MarquerLue(Session session, string id) => moteur.Executer<object?>(session, op =>
    {
        var modifiees = IdentifiantRecu.Lire(id, out var guid)
            ? op.Magasin.Modifier($"UPDATE {TableNotifications} SET \"lue\" = TRUE WHERE \"id\" = @id AND {ConditionNotifications(false)}",
                [new ParametreSql("id", guid, NpgsqlDbType.Uuid), new ParametreSql("dest", session.Login ?? "", NpgsqlDbType.Text)])
            : 0;
        if (modifiees == 0) throw ErreurMoteur.Introuvable("notification inconnue");
        return null;
    });

    // ------------------------------------------------------------------ tâches

    private sealed record Tache(CircuitStocke Circuit, int Rang, Instant Ouverte);

    private List<Tache> TachesDe(Operation op)
    {
        if (op.Session.EstSysteme || op.Session.Login is not { } login) return [];
        var taches = new List<Tache>();
        foreach (var circuit in StockCircuits.EnAttenteDe(op, login))
        {
            if (!Modele.Entites.TryGetValue(circuit.Entite, out var e) || op.Vue(e, circuit.Enregistrement) is null) continue;
            for (var i = 0; i < circuit.Etapes.Count; i++)
                if (circuit.Etapes[i] is { EnAttente: true } etape && etape.Approbateurs.Contains(login))
                    taches.Add(new Tache(circuit, i, etape.Ouverte ?? circuit.OuverteLe));
        }
        return taches.OrderBy(t => t.Ouverte).ThenBy(t => t.Circuit.Rang).ThenBy(t => t.Rang).ToList();
    }

    public Objet Taches(Session session, string? page, string? taille) => moteur.Executer(session, op =>
    {
        var (p, t) = (ParametresListe.LirePage(page), ParametresListe.LireTaille(taille));
        var toutes = TachesDe(op);
        var items = new List<object?>();
        foreach (var tache in toutes.Skip((int)Math.Min(int.MaxValue, (p - 1) * t)).Take(t))
        {
            var circuit = tache.Circuit;
            var e = Modele.Entite(circuit.Entite);
            var workflow = Workflow(circuit.Workflow);
            var modele = ModeleDu(workflow, circuit);
            var transition = workflow.Transitions.First(x => x.Id == circuit.Transition);
            var definition = modele.Steps[tache.Rang];
            var vue = op.Vue(e, circuit.Enregistrement)!;
            var enRetard = definition.Timeout is not null && Temps.LireDuree(definition.Timeout) is { } delai && delai > Duration.Zero
                           && op.Maintenant - tache.Ouverte >= delai;
            items.Add(new Objet
            {
                ["id"] = $"{circuit.Id}.{tache.Rang}",
                ["entity"] = e.Reference,
                ["record"] = MoteurDonnees.Lien(vue),
                ["transition"] = transition.Id,
                ["transitionLabel"] = transition.Label,
                ["reject"] = modele.OnReject,
                ["step"] = definition.Label,
                ["since"] = Temps.EcrireInstantServi(tache.Ouverte),
                ["late"] = enRetard,
                ["screen"] = EcranDe(op.Session, e),
            });
        }
        return new Objet { ["items"] = items, ["page"] = (decimal)p, ["size"] = (decimal)t, ["total"] = (decimal)toutes.Count };
    });

    public Objet CompterTaches(Session session) => moteur.Executer(session, op => new Objet { ["count"] = (decimal)TachesDe(op).Count });

    /// <summary>
    /// Écran d'un enregistrement (docs/execution.md, « Écran d'un enregistrement ») : parmi les écrans de l'entité des
    /// fonctionnalités de l'utilisateur, le premier par rang de modèle d'écran, puis par ordre du modèle résolu.
    /// </summary>
    private string? EcranDe(Session session, Entite e)
    {
        var fonctionnalites = Droits.Fonctionnalites(Modele, session);
        var ecrans = Modele.Fonctionnalites.Values.Where(f => fonctionnalites.Contains(f.Reference)).SelectMany(f => f.Screens).ToHashSet(StringComparer.Ordinal);
        return Modele.Ecrans.Values.Select((ecran, rang) => (ecran, rang))
            .Where(x => x.ecran.Entity == e.Reference && ecrans.Contains(x.ecran.Reference))
            .OrderBy(x => RangEcran(x.ecran.Template)).ThenBy(x => x.rang)
            .Select(x => x.ecran.Reference).FirstOrDefault();
    }

    private static int RangEcran(string? modele) => modele switch
    {
        "form" or "detail" => 0,
        "masterDetail" => 1,
        "wizard" => 2,
        "list" => 3,
        _ => 4,
    };
}
