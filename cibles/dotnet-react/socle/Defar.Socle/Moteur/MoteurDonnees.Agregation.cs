using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using NpgsqlTypes;

namespace Defar.Socle.Moteur;

/// <summary>Paramètres d'un agrégat (<c>GET …/aggregate</c>), tels que reçus dans l'adresse.</summary>
public sealed record ParametresAgregat(string? Group = null, string? Measure = null, string? Filter = null, string? Sort = null, string? Limit = null)
{
    public static ParametresAgregat Depuis(IReadOnlyDictionary<string, string?> requete) => new(
        requete.GetValueOrDefault("group"), requete.GetValueOrDefault("measure"), requete.GetValueOrDefault("filter"),
        requete.GetValueOrDefault("sort"), requete.GetValueOrDefault("limit"));
}

// Agrégats (docs/contrat-api.md, « Agrégat » ; docs/conception-agregats.md) : GROUP BY paramétré construit
// depuis le modèle, ou calcul en mémoire quand un attribut calculé est cité ; mêmes contrôles de droits.
public sealed partial class MoteurDonnees
{
    /// <summary>Force le calcul en mémoire des agrégats (comparaison des deux chemins dans les tests).</summary>
    public bool AgregatsEnMemoire { get; set; }

    private static readonly Regex ReGroupe = new(@"^((day|month|year):)?[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)*$", RegexOptions.CultureInvariant);
    private static readonly Regex ReMesure = new(@"^(count|(countDistinct|sum|avg|min|max):[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)*)$", RegexOptions.CultureInvariant);

    private static readonly IReadOnlyDictionary<string, string> Suffixes = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["day"] = "jour", ["month"] = "mois", ["year"] = "année",
        ["countDistinct"] = "valeurs distinctes", ["sum"] = "total", ["avg"] = "moyenne", ["min"] = "minimum", ["max"] = "maximum",
    };

    /// <summary>Une colonne d'agrégat : regroupement ou mesure, avec le membre au bout de son chemin.</summary>
    private sealed record ColonneAgregat(string Cle, bool Groupe, string? Fonction, string? Granularite, string? Chemin, Membre? Membre)
    {
        public Attribut? Attribut => Membre as Attribut;
        public Relation? Relation => Membre as Relation;
    }

    private static List<string> Liste(string? texte) =>
        string.IsNullOrWhiteSpace(texte) ? [] : texte.Split(',', StringSplitOptions.TrimEntries).ToList();

    /// <summary><c>GET /api/data/{module}/{Entité}/aggregate</c> → <c>{ entity, columns, rows, total, truncated }</c>.</summary>
    public Objet Agreger(Session session, string entite, ParametresAgregat p) => Executer(session, op => AgregerDans(op, entite, p, analyseSeule: false)!);

    /// <summary>
    /// Un composant agrégé est-il calculable pour la session (accès à l'entité, colonnes et filtre lisibles
    /// partout) ? C'est ce qui le retire de <c>/api/meta/app</c> (contrat d'API, « Métadonnées »).
    /// </summary>
    public bool Calculable(Session session, string entite, ParametresAgregat p)
    {
        try
        {
            Executer<Objet?>(session, op => AgregerDans(op, entite, p, analyseSeule: true), annuler: true);
            return true;
        }
        catch (ErreurMoteur)
        {
            return false;
        }
    }

    private Objet? AgregerDans(Operation op, string entite, ParametresAgregat p, bool analyseSeule)
    {
        {
        var e = EntiteConnue(entite);
        var roles = ExigerAcces(op, e);

        // Paramètres mal formés.
        var groupes = Liste(p.Group);
        var mesures = Liste(p.Measure);
        foreach (var g in groupes.Where(g => !ReGroupe.IsMatch(g))) throw ErreurMoteur.Requete($"regroupement « {g} » : colonne hors grammaire");
        foreach (var m in mesures.Where(m => !ReMesure.IsMatch(m))) throw ErreurMoteur.Requete($"mesure « {m} » : colonne hors grammaire");
        if (groupes.Count > 2) throw ErreurMoteur.Requete("group : au plus 2 regroupements");
        if (mesures.Count == 0) throw ErreurMoteur.Requete("measure : au moins une mesure est attendue");
        if (mesures.Count > 8) throw ErreurMoteur.Requete("measure : au plus 8 mesures");
        var cles = groupes.Concat(mesures).ToList();
        if (cles.GroupBy(c => c).FirstOrDefault(x => x.Count() > 1) is { } double_) throw ErreurMoteur.Requete($"colonne « {double_.Key} » en double");
        var tris = Liste(p.Sort);
        foreach (var t in tris.Where(t => !ReGroupe.IsMatch(t.TrimStart('-')) && !ReMesure.IsMatch(t.TrimStart('-'))))
            throw ErreurMoteur.Requete($"tri « {t} » : colonne hors grammaire");
        var limite = 500;
        if (!string.IsNullOrWhiteSpace(p.Limit))
        {
            if (!int.TryParse(p.Limit, NumberStyles.None, CultureInfo.InvariantCulture, out limite) || limite < 1 || limite > 500)
                throw ErreurMoteur.Requete("limit : un entier de 1 à 500 est attendu");
        }

        // Chemins, types, tri.
        var colonnes = new List<ColonneAgregat>();
        foreach (var g in groupes)
        {
            var deuxPoints = g.IndexOf(':');
            var granularite = deuxPoints < 0 ? null : g[..deuxPoints];
            var chemin = deuxPoints < 0 ? g : g[(deuxPoints + 1)..];
            var membre = MembreDuChemin(e, chemin, $"regroupement « {g} »");
            ControlerRegroupement(g, granularite, membre);
            colonnes.Add(new ColonneAgregat(g, true, null, granularite, chemin, membre));
        }
        foreach (var m in mesures)
        {
            if (m == "count")
            {
                colonnes.Add(new ColonneAgregat(m, false, "count", null, null, null));
                continue;
            }
            var deuxPoints = m.IndexOf(':');
            var fonction = m[..deuxPoints];
            var chemin = m[(deuxPoints + 1)..];
            var membre = MembreDuChemin(e, chemin, $"mesure « {m} »");
            ControlerMesure(m, fonction, membre);
            colonnes.Add(new ColonneAgregat(m, false, fonction, null, chemin, membre));
        }
        var ordre = new List<(int Colonne, bool Descendant)>();
        foreach (var t in tris)
        {
            var descendant = t.StartsWith('-');
            var cle = descendant ? t[1..] : t;
            var index = cles.IndexOf(cle);
            if (index < 0) throw ErreurMoteur.Requete($"tri « {t} » : la colonne n'est ni dans group ni dans measure");
            ordre.Add((index, descendant));
        }
        if (ordre.Count == 0) ordre.AddRange(groupes.Select((_, i) => (i, false)));

        // Droits : « lisible partout ».
        var filtre = string.IsNullOrEmpty(p.Filter) ? null : LireFiltre(p.Filter);
        var cheminsFiltre = new List<string>();
        Variables(filtre, cheminsFiltre);
        cheminsFiltre = cheminsFiltre.Where(c => c.Length > 0 && c != "id").ToList();
        if (!op.Session.EstSysteme)
        {
            foreach (var c in colonnes.Where(c => c.Chemin is not null))
                if (Droits.NiveauPartout(roles, c.Chemin!.Split('.')[0]) < Niveau.Lecture)
                    throw ErreurMoteur.Interdit($"agrégat sur un attribut que vous ne pouvez pas lire partout : {c.Chemin}");
            foreach (var c in cheminsFiltre.Where(c => Connu(e, c.Split('.')[0])))
                if (Droits.NiveauPartout(roles, c.Split('.')[0]) < Niveau.Lecture)
                    throw ErreurMoteur.Interdit($"agrégat sur un attribut que vous ne pouvez pas lire partout : {c}");
            foreach (var c in colonnes.Where(c => c.Chemin is not null && c.Chemin.Contains('.')))
                if (SuiteIllisible(op, e, c.Chemin!, partout: true) is { } refus)
                    throw refus.Statut == 403 ? ErreurMoteur.Interdit($"agrégat sur un attribut que vous ne pouvez pas lire partout : {c.Chemin}") : refus;
        }
        if (cheminsFiltre.FirstOrDefault(c => !Connu(e, c.Split('.')[0])) is { } inconnu) throw Inconnu(e, inconnu.Split('.')[0], "filter");
        foreach (var c in cheminsFiltre.Where(c => c.Contains('.')))
            if (SuiteIllisible(op, e, c, partout: true) is { } refus)
                throw refus.Statut == 403 ? ErreurMoteur.Interdit($"agrégat sur un attribut que vous ne pouvez pas lire partout : {c}") : refus;
        ControlerSousEnsemble(filtre, "d'un agrégat");

        if (analyseSeule) return null;

        // Enregistrements : ceux d'une liste sans paramètre, puis le filtre.
        var requete = new RequeteSql(e);
        var traducteur = op.Traducteur();
        var conditions = new List<string> { Droits.Visibilite(op, e, requete) };
        var filtresEnMemoire = new List<JsonNode?>();
        if (filtre is not null) AjouterFiltre(traducteur, requete, filtre, conditions, filtresEnMemoire);
        var enMemoire = AgregatsEnMemoire || filtresEnMemoire.Count > 0 || colonnes.Any(c => CiteUnCalcul(e, c.Chemin));

        List<object?[]> rangees = enMemoire
            ? AgregerEnMemoire(op, e, requete, conditions, filtresEnMemoire, colonnes, groupes.Count)
            : AgregerEnSql(op, requete, traducteur, conditions, colonnes, groupes.Count);

        // Présentation des valeurs, tri, limite.
        foreach (var rangee in rangees)
            for (var i = 0; i < colonnes.Count; i++)
                rangee[i] = ValeurDeColonne(op, colonnes[i], rangee[i]);
        var comparateurs = colonnes.Select(ComparateurDe).ToList();
        int Comparer(object?[] a, object?[] b)
        {
            foreach (var (i, descendant) in ordre)
            {
                var c = Comparaison.AvecSens(a[i], b[i], descendant, comparateurs[i]);
                if (c != 0) return c;
            }
            for (var i = 0; i < groupes.Count; i++)
            {
                var c = Comparaison.AvecSens(a[i], b[i], false, comparateurs[i]);
                if (c != 0) return c;
            }
            return 0;
        }
        var triees = rangees.Order(Comparer<object?[]>.Create(Comparer)).ToList();
        var rendues = triees.Take(limite).ToList();
        return new Objet
        {
            ["entity"] = e.Reference,
            ["columns"] = colonnes.Select(c => (object?)DescriptionDeColonne(c)).ToList(),
            ["rows"] = rendues.Select(r =>
            {
                var o = new Objet();
                for (var i = 0; i < colonnes.Count; i++) o[colonnes[i].Cle] = r[i];
                return (object?)o;
            }).ToList(),
            ["total"] = (decimal)triees.Count,
            ["truncated"] = triees.Count > rendues.Count,
        };
        }
    }

    /// <summary>Membre au bout d'un chemin qui ne traverse que des relations vers un enregistrement (<c>400</c> sinon).</summary>
    private Membre MembreDuChemin(Entite e, string chemin, string colonne)
    {
        var courante = e;
        Membre? membre = null;
        var segments = chemin.Split('.');
        for (var i = 0; i < segments.Length; i++)
        {
            if (i > 0)
            {
                if (membre is not Relation { VersUn: true } r)
                    throw ErreurMoteur.Requete($"{colonne} : « {segments[i - 1]} » n'est pas une relation vers un enregistrement");
                courante = Modele.Entite(r.Target);
            }
            membre = courante.Membre(segments[i]);
            if (membre is null || membre.Hidden)
                throw ErreurMoteur.Requete($"{colonne} : « {segments[i]} » n'est ni un attribut ni une relation de « {courante.Name} »");
        }
        if (membre is Relation { VersUn: false }) throw ErreurMoteur.Requete($"{colonne} : « {membre.Label} » est une relation vers plusieurs enregistrements");
        return membre!;
    }

    private static string Nature(Membre m) => m switch
    {
        Relation => "une relation",
        Attribut { Type: "enum" } => "une énumération",
        Attribut { Type: "text", Options.Multiline: true } => "un texte multiligne",
        Attribut { Type: "text" or "email" or "phone" or "url" } => "un texte",
        Attribut { Type: "boolean" } => "un booléen",
        Attribut { Type: "date" } => "une date",
        Attribut { Type: "datetime" } => "une date-heure",
        Attribut { Type: "time" } => "une heure",
        Attribut { Type: "file" or "image" } => "un fichier",
        _ => "un nombre",
    };

    private static void ControlerRegroupement(string cle, string? granularite, Membre membre)
    {
        var refus = $"regroupement « {cle} » : « {membre.Label} » est {Nature(membre)}";
        switch (membre)
        {
            case Relation:
                if (granularite is not null) throw ErreurMoteur.Requete($"{refus}, sans granularité possible");
                return;
            case Attribut { Type: "date" }:
                return;
            case Attribut { Type: "datetime" }:
                if (granularite is null) throw ErreurMoteur.Requete($"{refus} : une granularité (day, month, year) est obligatoire");
                return;
            case Attribut { Type: "text", Options.Multiline: true }:
                throw ErreurMoteur.Requete($"{refus}, qui ne se regroupe pas");
            // Ni téléphone ni adresse web (docs/metamodele.md, « Agrégats ») : ce ne sont pas des catégories.
            case Attribut { Type: "text" or "email" or "enum" or "boolean" or "integer" }:
                if (granularite is not null) throw ErreurMoteur.Requete($"{refus}, sans granularité possible");
                return;
            default:
                throw ErreurMoteur.Requete($"{refus}, qui ne se regroupe pas");
        }
    }

    private static void ControlerMesure(string cle, string fonction, Membre membre)
    {
        var nombre = membre is Attribut { Type: "integer" or "decimal" or "amount" };
        var ok = fonction switch
        {
            "countDistinct" => membre is Relation || membre is Attribut a && a.Type is not ("file" or "image") && !(a.Type == "text" && a.Options.Multiline),
            "sum" or "avg" => nombre,
            _ => nombre || membre is Attribut { Type: "date" or "datetime" or "time" },
        };
        if (ok) return;
        var attendu = fonction switch
        {
            "sum" => "une somme porte sur un nombre",
            "avg" => "une moyenne porte sur un nombre",
            "countDistinct" => "ce type ne se compte pas",
            _ => "un minimum ou un maximum porte sur un nombre, une date ou une heure",
        };
        throw ErreurMoteur.Requete($"mesure « {cle} » : {attendu}, « {membre.Label} » est {Nature(membre)}");
    }

    /// <summary>Le chemin cite-t-il un attribut calculé (ou un affichage calculé) ? Le calcul se fait alors en mémoire.</summary>
    private bool CiteUnCalcul(Entite e, string? chemin)
    {
        if (chemin is null) return false;
        var courante = e;
        foreach (var segment in chemin.Split('.'))
        {
            var membre = courante.Membre(segment);
            if (membre is Attribut { EstCalcule: true }) return true;
            if (membre is Relation r) courante = Modele.Entite(r.Target);
        }
        return false;
    }

    /// <summary>Échelle d'un attribut numérique pour l'agrégat : la sienne, 0 pour un entier, 2 pour un montant sans échelle.</summary>
    /// <summary>Échelle d'un attribut mesuré : 0 pour un entier ou un décimal sans échelle déclarée, 2 pour un montant sans échelle.</summary>
    private static int Echelle(Attribut a) => a.Type switch
    {
        "amount" => a.Options.Scale ?? 2,
        "decimal" => a.Options.Scale ?? 0,
        _ => 0,
    };

    private Objet DescriptionDeColonne(ColonneAgregat c)
    {
        var o = new Objet { ["key"] = c.Cle, ["kind"] = c.Groupe ? "group" : "measure" };
        if (c.Fonction is not null) o["function"] = c.Fonction;
        if (c.Granularite is not null) o["granularity"] = c.Granularite;
        if (c.Chemin is not null) o["path"] = c.Chemin;
        string? suffixe = c.Granularite ?? (c.Fonction is "count" or null ? null : c.Fonction);
        o["label"] = c.Fonction == "count" ? "Nombre" : suffixe is null ? c.Membre!.Label : $"{c.Membre!.Label} ({Suffixes[suffixe]})";
        if (c.Granularite is not null) o["type"] = "text";
        else if (c.Fonction is "count" or "countDistinct") o["type"] = "integer";
        else if (c.Relation is { } r)
        {
            o["type"] = "relation";
            o["target"] = r.Target;
        }
        else
        {
            var a = c.Attribut!;
            if (c.Fonction == "avg")
            {
                o["type"] = a.Type == "amount" ? "amount" : "decimal";
                if (a.Type == "amount" && (a.Options.Currency ?? Modele.App.Locale.Currency) is { } devise) o["currency"] = devise;
                o["scale"] = (decimal)(Echelle(a) + 2);
            }
            else
            {
                o["type"] = a.Type;
                if (a.Type == "enum") o["enum"] = a.Enum;
                if (a.Type == "amount" && (a.Options.Currency ?? Modele.App.Locale.Currency) is { } devise) o["currency"] = devise;
                if (a.Type is "decimal" or "amount") o["scale"] = (decimal)Echelle(a);
            }
        }
        return o;
    }

    private static string MotifDeGranularite(string granularite) => granularite switch
    {
        "year" => "YYYY",
        "month" => "YYYY-MM",
        _ => "YYYY-MM-DD",
    };

    private List<object?[]> AgregerEnSql(Operation op, RequeteSql requete, TraducteurFiltres traducteur, List<string> conditions,
        List<ColonneAgregat> colonnes, int nombreDeGroupes)
    {
        var expressions = new List<string>();
        foreach (var c in colonnes)
        {
            if (c.Fonction == "count")
            {
                expressions.Add("COUNT(*)");
                continue;
            }
            var (sql, _) = traducteur.ColonneDe(requete, c.Chemin!);
            if (c.Groupe)
            {
                if (c.Attribut is { Type: "datetime" })
                {
                    var fuseau = requete.Parametre(Fuseau.Id, NpgsqlDbType.Text);
                    expressions.Add($"to_char({sql} AT TIME ZONE CAST({fuseau} AS text), '{MotifDeGranularite(c.Granularite!)}')");
                }
                else if (c.Attribut is { Type: "date" })
                    expressions.Add($"to_char({sql}, '{MotifDeGranularite(c.Granularite ?? "day")}')");
                else expressions.Add(sql);
                continue;
            }
            expressions.Add(c.Fonction switch
            {
                "countDistinct" => $"COUNT(DISTINCT {sql})",
                // Somme d'un décimal ou d'un montant : arrondie à l'échelle de sa colonne (contrat-api.md, « Agrégat »).
                "sum" => c.Attribut!.Type is "decimal" or "amount" ? $"COALESCE(ROUND(SUM({sql})::numeric, {Echelle(c.Attribut)}), 0)" : $"COALESCE(SUM({sql}), 0)",
                "avg" => $"ROUND(AVG({sql})::numeric, {Echelle(c.Attribut!) + 2})",
                "min" => $"MIN({sql})",
                _ => $"MAX({sql})",
            });
        }
        var groupBy = nombreDeGroupes == 0 ? "" : " GROUP BY " + string.Join(", ", Enumerable.Range(1, nombreDeGroupes));
        var where = string.Join(" AND ", conditions.Select(c => $"({c})"));
        var sqlComplet = $"SELECT {string.Join(", ", expressions)} FROM {requete.From()} WHERE {where}{groupBy}";
        return op.Magasin.Lignes(sqlComplet, requete.Parametres);
    }

    private List<object?[]> AgregerEnMemoire(Operation op, Entite e, RequeteSql requete, List<string> conditions, List<JsonNode?> filtresEnMemoire,
        List<ColonneAgregat> colonnes, int nombreDeGroupes)
    {
        var candidats = CandidatsEnMemoire(op, requete, string.Join(" AND ", conditions.Select(c => $"({c})")));
        IEnumerable<Vue> vues = op.Vues(e, candidats);
        foreach (var filtre in filtresEnMemoire)
        {
            var (expr, parametres) = Operation.ExpressionDeFiltre(filtre);
            vues = vues.Where(v => Evaluateur.Verite(op.Evaluer(expr, v, parametres))).ToList();
        }
        object? Lire(Vue v, ColonneAgregat c) => Evaluateur.LireVariable(c.Chemin!, new Portee(v)) switch
        {
            Vue cible => cible.Id,
            var x => x,
        };
        object? Cle(Vue v, ColonneAgregat c)
        {
            var valeur = Lire(v, c);
            if (valeur is not string s || c.Attribut is null) return valeur;
            if (c.Attribut.Type == "datetime" && Temps.LireInstant(s, Fuseau) is { } instant)
                return Granulariser(Temps.EcrireDate(instant.InZone(Fuseau).Date), c.Granularite!);
            if (c.Attribut.Type == "date" && Temps.LireDate(s) is { } date) return Granulariser(Temps.EcrireDate(date), c.Granularite ?? "day");
            return valeur;
        }
        var groupes = new Dictionary<string, (object?[] Cles, List<Vue> Vues)>(StringComparer.Ordinal);
        foreach (var v in vues)
        {
            var clesDuGroupe = colonnes.Take(nombreDeGroupes).Select(c => Cle(v, c)).ToArray();
            var empreinte = Valeurs.Ecrire(clesDuGroupe.ToList());
            if (!groupes.TryGetValue(empreinte, out var groupe)) groupes[empreinte] = groupe = (clesDuGroupe, []);
            groupe.Vues.Add(v);
        }
        if (nombreDeGroupes == 0 && groupes.Count == 0) groupes[""] = ([], []);
        var resultat = new List<object?[]>();
        foreach (var (clesDuGroupe, membres) in groupes.Values)
        {
            var rangee = new object?[colonnes.Count];
            for (var i = 0; i < nombreDeGroupes; i++) rangee[i] = clesDuGroupe[i];
            for (var i = nombreDeGroupes; i < colonnes.Count; i++)
            {
                var c = colonnes[i];
                if (c.Fonction == "count")
                {
                    rangee[i] = (decimal)membres.Count;
                    continue;
                }
                var valeurs = membres.Select(v => Lire(v, c)).Where(x => x is not null and not "").ToList();
                rangee[i] = c.Fonction switch
                {
                    "countDistinct" => (decimal)valeurs.Select(x => Valeurs.Ecrire(x)).Distinct(StringComparer.Ordinal).Count(),
                    "sum" => c.Attribut!.Type is "decimal" or "amount"
                        ? Math.Round(valeurs.OfType<decimal>().Sum(), Echelle(c.Attribut), MidpointRounding.AwayFromZero)
                        : valeurs.OfType<decimal>().Sum(),
                    "avg" => valeurs.OfType<decimal>().ToList() is { Count: > 0 } nombres
                        ? Math.Round(nombres.Sum() / nombres.Count, Echelle(c.Attribut!) + 2, MidpointRounding.AwayFromZero)
                        : null,
                    "min" => valeurs.Count == 0 ? null : valeurs.Aggregate((a, b) => Comparaison.ComparerValeurs(a!, b!) <= 0 ? a : b),
                    _ => valeurs.Count == 0 ? null : valeurs.Aggregate((a, b) => Comparaison.ComparerValeurs(a!, b!) >= 0 ? a : b),
                };
            }
            resultat.Add(rangee);
        }
        return resultat;
    }

    private static string Granulariser(string date, string granularite) => granularite switch
    {
        "year" => date[..4],
        "month" => date[..7],
        _ => date,
    };

    /// <summary>Valeur rendue d'une colonne : une relation <c>{ id, _display }</c>, un instant au format servi, un nombre décimal.</summary>
    private object? ValeurDeColonne(Operation op, ColonneAgregat c, object? valeur)
    {
        if (valeur is null) return null;
        if (c.Fonction is null or "min" or "max" && c.Granularite is null && c.Relation is { } r && valeur is string id)
            return Lien(op.Vue(Modele.Entite(r.Target), id)) ?? new Objet { ["id"] = id, ["_display"] = null };
        if (c.Attribut is { Type: "datetime" } && c.Granularite is null && valeur is string s && Temps.LireInstant(s, Fuseau) is { } i)
            return Temps.EcrireInstantServi(i);
        return valeur;
    }

    private Func<object, object, int>? ComparateurDe(ColonneAgregat c)
    {
        if (!c.Groupe || c.Granularite is not null) return null;
        if (c.Attribut is { Type: "enum", Enum: { } en } && Modele.Enums.TryGetValue(en, out var enumeration)) return Comparaison.OrdreEnum(enumeration);
        if (c.Attribut is { Type: "text" or "email" or "phone" or "url" })
            return (a, b) => a is string x && b is string y ? Comparaison.Textes(x, y) : 0;
        return null;
    }
}
