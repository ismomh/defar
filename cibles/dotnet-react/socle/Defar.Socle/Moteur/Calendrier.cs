using System.Text.Json.Nodes;
using Defar.Socle.Expressions;
using NodaTime;

namespace Defar.Socle.Moteur;

/// <summary>Période d'un calendrier : membres <c>from</c> et <c>to</c> (facultatif), type commun, fin obligatoire.</summary>
public sealed record PeriodeCalendrier(string From, string? To, string Type, bool ToObligatoire);

/// <summary>Valeur d'une ligne de planning (<c>lane</c>) : membre de l'entité qui la porte.</summary>
public sealed record MembreLigne(string Kind, string? Type = null, IReadOnlyList<string>? Enum = null);

/// <summary>
/// Calculs d'un calendrier (docs/contrat-api.md, « Calendrier »), figés par <c>tests/vecteurs/calendrier.json</c> :
/// fenêtre d'une vue, filtre de fenêtre, requête de liste, jours d'un élément, ordre, empilement, lignes, couleurs.
/// Le serveur ne s'en sert pas pour répondre (le calendrier n'a pas d'appel propre) ; ils servent aux interfaces et
/// à qui lit un calendrier, et le socle les tient conformes au contrat.
/// </summary>
public static class Calendrier
{
    /// <summary>Premier et dernier jour affichés, compris : mois civil, semaine du lundi au dimanche ; <c>list</c> reprend la vue précédente (mois par défaut).</summary>
    public static (LocalDate Debut, LocalDate Fin) Fenetre(string vue, LocalDate jour, string? precedente = null)
    {
        if (vue == "list") vue = precedente ?? "month";
        return vue switch
        {
            "month" => (new LocalDate(jour.Year, jour.Month, 1), new LocalDate(jour.Year, jour.Month, CalendarSystem.Iso.GetDaysInMonth(jour.Year, jour.Month))),
            "week" => (jour.PlusDays(-((int)jour.DayOfWeek - 1)), jour.PlusDays(7 - (int)jour.DayOfWeek)),
            _ => throw new ArgumentException($"vue inconnue : {vue}"),
        };
    }

    private static JsonObject Var(string nom) => new() { ["var"] = nom };

    private static JsonObject Op(string op, params JsonNode?[] args) => new() { [op] = new JsonArray(args) };

    /// <summary>Prédicats de la fenêtre <c>debut</c>..<c>fin</c> (jours compris), sans la conjonction qui les réunit.</summary>
    public static List<JsonNode> Predicats(PeriodeCalendrier periode, LocalDate debut, LocalDate fin)
    {
        var d1 = Temps.EcrireDate(debut);
        var d2 = Temps.EcrireDate(fin);
        // Bornes d'instant sans décalage : le serveur les lit dans le fuseau de l'application ; fin exclue.
        var t1 = d1 + "T00:00";
        var t2 = Temps.EcrireDate(fin.PlusDays(1)) + "T00:00";
        var date = periode.Type == "date";
        if (periode.To is null)
            return date
                ? [Op("<=", d1, Var(periode.From), d2)]
                : [Op(">=", Var(periode.From), t1), Op("<", Var(periode.From), t2)];
        var premier = date ? Op("<=", Var(periode.From), d2) : Op("<", Var(periode.From), t2);
        JsonNode second = date ? Op(">=", Var(periode.To), d1) : Op(">", Var(periode.To), t1);
        if (!periode.ToObligatoire)
            second = Op("or", second, Op("and", Op("==", Var(periode.To), null), Op(">=", Var(periode.From), date ? d1 : t1)));
        return [premier, second];
    }

    /// <summary>Filtre de fenêtre seul : un prédicat seul tel quel, plusieurs dans une conjonction.</summary>
    public static JsonNode Filtre(PeriodeCalendrier periode, LocalDate debut, LocalDate fin) => Conjonction(Predicats(periode, debut, fin));

    private static JsonNode Conjonction(List<JsonNode> termes) => termes.Count == 1 ? termes[0] : new JsonObject { ["and"] = new JsonArray([.. termes]) };

    /// <summary>
    /// Paramètres de la liste qui alimente un calendrier : <c>size</c> 200, <c>sort</c> = <c>from</c>, <c>fields</c>
    /// (<c>from</c>, <c>to</c>, <c>lane</c>, <c>color</c>, <c>bind</c>, sans doublon), <c>filter</c> = conjonction à plat de la
    /// règle <c>filter</c> du composant, des filtres choisis et des prédicats de la fenêtre.
    /// </summary>
    public static (int Size, string Sort, IReadOnlyList<string> Fields, JsonNode Filter) Requete(
        JsonObject composant, Func<string, (string Type, bool Required)> membre, LocalDate debut, LocalDate fin, IEnumerable<JsonNode>? choisis = null)
    {
        var from = (string)composant["from"]!;
        var to = composant["to"] is JsonValue vt ? (string)vt! : null;
        var (type, _) = membre(from);
        var periode = new PeriodeCalendrier(from, to, type, to is not null && membre(to).Required);
        var champs = new List<string>();
        void Ajouter(string? c)
        {
            if (c is not null && !champs.Contains(c)) champs.Add(c);
        }
        Ajouter(from);
        Ajouter(to);
        Ajouter(composant["lane"]?.GetValue<string>());
        Ajouter(composant["color"]?.GetValue<string>());
        switch (composant["bind"])
        {
            case JsonValue b: Ajouter((string)b!); break;
            case JsonArray liste:
                foreach (var b in liste) Ajouter(b?.GetValue<string>());
                break;
        }
        var termes = new List<JsonNode>();
        if (composant["filter"] is JsonValue regle) termes.Add(new JsonObject { ["rule"] = (string)regle! });
        termes.AddRange((choisis ?? []).Select(f => f.DeepClone()));
        termes.AddRange(Predicats(periode, debut, fin));
        return (200, from, champs, Conjonction(termes));
    }

    /// <summary>
    /// Jours touchés par un élément, dans le fuseau : <c>date</c> du début à la fin compris (fin vide ou antérieure : le
    /// seul jour du début) ; <c>datetime</c> du jour local du début à celui de <c>fin − 1 ms</c> (fin vide ou pas après le
    /// début : le jour du début).
    /// </summary>
    public static List<LocalDate> Jours(string type, string debut, string? fin, DateTimeZone fuseau)
    {
        LocalDate premier, dernier;
        if (type == "date")
        {
            premier = Temps.LireDate(debut) ?? throw new ArgumentException($"date illisible : {debut}");
            dernier = fin is not null && Temps.LireDate(fin) is { } f && f > premier ? f : premier;
        }
        else
        {
            var a = Temps.LireInstant(debut, fuseau) ?? throw new ArgumentException($"instant illisible : {debut}");
            premier = a.InZone(fuseau).Date;
            dernier = fin is not null && Temps.LireInstant(fin, fuseau) is { } b && b > a ? (b - Duration.FromMilliseconds(1)).InZone(fuseau).Date : premier;
        }
        var jours = new List<LocalDate>();
        for (var j = premier; j <= dernier; j = j.PlusDays(1)) jours.Add(j);
        return jours;
    }

    /// <summary>Élément à ordonner : début et fin dans leur écriture servie (même nature), texte affiché.</summary>
    public sealed record Element(string Id, string Debut, string? Fin, string Texte);

    /// <summary>Ordre d'affichage : début croissant, fin décroissante (vide = début), texte à la française, identifiant.</summary>
    public static List<Element> Ordonner(IEnumerable<Element> elements, Comparaison comparaison)
    {
        var liste = elements.ToList();
        liste.Sort((x, y) =>
        {
            var c = comparaison.ComparerValeurs(x.Debut, y.Debut);
            if (c != 0) return c;
            c = comparaison.ComparerValeurs(y.Fin ?? y.Debut, x.Fin ?? x.Debut);
            if (c != 0) return c;
            c = comparaison.Textes(x.Texte, y.Texte);
            return c != 0 ? c : string.CompareOrdinal(x.Id, y.Id);
        });
        return liste;
    }

    /// <summary>Sous-rangées d'une ligne de planning : chaque élément, dans l'ordre, va dans la première où il ne chevauche rien (au jour près).</summary>
    public static List<List<string>> Empiler(IEnumerable<(string Id, IReadOnlyCollection<LocalDate> Jours)> elements)
    {
        var rangees = new List<(List<string> Ids, HashSet<LocalDate> Jours)>();
        foreach (var (id, jours) in elements)
        {
            var rangee = rangees.FirstOrDefault(r => !jours.Any(r.Jours.Contains));
            if (rangee.Ids is null)
            {
                rangee = ([], []);
                rangees.Add(rangee);
            }
            rangee.Ids.Add(id);
            rangee.Jours.UnionWith(jours);
        }
        return rangees.Select(r => r.Ids).ToList();
    }

    /// <summary>
    /// Lignes d'un planning : valeurs distinctes présentes (relation par identifiant), rangées comme les groupes d'un
    /// agrégat ; la valeur vide (<c>null</c> ou texte vide), « Non renseigné », en dernier. Aucun élément : aucune ligne.
    /// </summary>
    public static List<object?> Lignes(MembreLigne membre, IEnumerable<object?> valeurs, Comparaison comparaison)
    {
        var distinctes = new List<object>();
        var vide = false;
        foreach (var v in valeurs)
        {
            if (v is null || v is string { Length: 0 })
            {
                vide = true;
                continue;
            }
            var cle = Cle(v);
            if (!distinctes.Any(d => Cle(d) == cle)) distinctes.Add(v);
        }
        Func<object, object, int> ordre = membre is { Kind: "attribute", Type: "enum", Enum: { } codes }
            ? (a, b) => Rang(codes, a).CompareTo(Rang(codes, b)) is var c && c != 0 ? c : string.CompareOrdinal(a as string, b as string)
            : comparaison.ComparerValeurs;
        distinctes.Sort((a, b) => ordre(a, b));
        var lignes = distinctes.Cast<object?>().ToList();
        if (vide) lignes.Add(null);
        return lignes;
    }

    private static int Rang(IReadOnlyList<string> codes, object valeur) =>
        valeur is string s && IndexDe(codes, s) is var i and >= 0 ? i : int.MaxValue;

    private static int IndexDe(IReadOnlyList<string> codes, string code)
    {
        for (var i = 0; i < codes.Count; i++)
            if (codes[i] == code) return i;
        return -1;
    }

    private static string Cle(object v) => v is IReadOnlyDictionary<string, object?> o ? "id:" + o.GetValueOrDefault("id") : Json.Valeurs.Ecrire(v);

    /// <summary>Rang de couleur d'une valeur d'énumération : rang de déclaration modulo 6 ; <c>null</c> (neutre) pour une valeur vide ou inconnue.</summary>
    public static int? Couleur(string? code, IReadOnlyList<string> codes) =>
        code is not null && IndexDe(codes, code) is var i and >= 0 ? i % 6 : null;
}
