using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;

namespace Defar.Socle.Moteur;

// Validation d'un enregistrement (docs/execution.md, « Validation ») : membres, contraintes du domaine, règles
// de validation de l'entité ; à une écriture ultérieure, seuls les contrôles qui citent un membre changé.
public sealed partial class MoteurDonnees
{
    private static readonly ConcurrentDictionary<string, Regex> Motifs = new(StringComparer.Ordinal);

    /// <summary>
    /// Formes admises des types <c>email</c>, <c>phone</c> et <c>url</c>. La spécification renvoie aux
    /// « expressions de moteur.js » sans les donner (voir AVANCEMENT.md, « Écarts de spécification ») : ces
    /// expressions ont été établies en boîte noire contre la référence.
    /// </summary>
    internal static readonly IReadOnlyDictionary<string, Regex> Formats = new Dictionary<string, Regex>(StringComparer.Ordinal)
    {
        ["email"] = new(@"^[^\s@]+@[^\s@]+\.[^\s@]+$", RegexOptions.CultureInvariant),
        ["phone"] = new(@"^\+?[0-9][0-9 \-]*[0-9]$", RegexOptions.CultureInvariant),
        ["url"] = new(@"^https?://\S+$", RegexOptions.CultureInvariant),
    };

    private static readonly IReadOnlyDictionary<string, string> MessagesDeFormat = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["email"] = "n'est pas une adresse électronique",
        ["phone"] = "n'est pas un numéro de téléphone",
        ["url"] = "n'est pas une adresse web",
    };

    private static bool Vide(object? valeur) => valeur is null or "" || valeur is IReadOnlyList<object?> { Count: 0 } || valeur is System.Collections.ICollection { Count: 0 };

    /// <summary>
    /// Contrôles d'un enregistrement, toutes les erreurs dans l'ordre garanti. <paramref name="changes"/> :
    /// membres changés (<c>null</c> à la création : tout est contrôlé) ; <paramref name="malFormes"/> : membres
    /// dont la valeur reçue était mal formée (aucune autre erreur n'est rendue sur eux).
    /// </summary>
    internal List<ErreurChamp> Controler(Operation op, Entite e, Vue vue, ISet<string>? changes, ISet<string> malFormes)
    {
        var erreurs = new List<ErreurChamp>();
        var etendus = changes is null ? null : Etendre(e, changes);
        bool Cite(IEnumerable<string> membres) => etendus is null || membres.Any(m => m is "*" or "" || etendus.Contains(m));

        // 1. Membres.
        foreach (var membre in e.Membres)
        {
            if (membre is Attribut { EstCalcule: true } || malFormes.Contains(membre.Name)) continue;
            if (membre is Relation { Composition: false } r0 && (r0.Cardinalite == "oneToMany" || !Porteur.PorteLaRelation(e, r0))) continue;
            if (etendus is not null && !etendus.Contains(membre.Name)) continue;
            var valeur = membre is Relation { Composition: true } ? vue[membre.Name] : vue.Enregistrement.Valeur(membre.Name);
            if (Vide(valeur))
            {
                if (membre.Required) erreurs.Add(new ErreurChamp(membre.Name, "required", $"« {membre.Label} » est obligatoire"));
                continue;
            }
            if (membre is Relation relation)
            {
                if (relation.Composition) continue;
                var cible = Modele.Entite(relation.Target);
                var ids = relation.VersUn ? [valeur] : (IEnumerable<object?>)valeur!;
                if (ids.Any(id => id is not string s || op.Magasin.Lire(cible, s) is null))
                    erreurs.Add(new ErreurChamp(membre.Name, "reference", $"« {membre.Label} » : l'enregistrement désigné n'existe pas"));
                continue;
            }
            ControlerAttribut(op, e, (Attribut)membre, valeur!, vue.Id, erreurs);
        }

        // 2. Contraintes du domaine.
        foreach (var contrainte in e.Constraints)
        {
            if (!Cite(MembresCites(contrainte))) continue;
            if (ControlerContrainte(op, e, contrainte, vue, malFormes) is { } erreur) erreurs.Add(Citant(erreur, CitesParContrainte(e, contrainte)));
        }

        // 3. Règles de validation de l'entité.
        foreach (var reference in e.Validations)
        {
            if (!Modele.Regles.TryGetValue(reference, out var regle)) continue;
            if (etendus is not null && regle.Kind == "expr" && !ContientRegle(regle.Expr))
            {
                var cites = new List<string>();
                Variables(regle.Expr, cites);
                if (!Cite(cites.Select(c => c.Split('.')[0]))) continue;
            }
            var resultat = op.Evaluer(new JsonObject { ["rule"] = new JsonArray(reference, new JsonObject()) }, vue);
            if (!Evaluateur.Verite(resultat))
                erreurs.Add(Citant(new ErreurChamp("", "rule", regle.Message ?? regle.Label ?? $"la règle « {reference} » n'est pas respectée", reference),
                    CitesParRegle(e, regle)));
        }
        return erreurs;
    }

    // ------------------------------------------------------------------ membres cités par une erreur

    private static ErreurChamp Citant(ErreurChamp erreur, List<string>? cites) =>
        cites is null ? erreur with { CitesInconnus = true } : erreur with { Cites = cites };

    /// <summary>
    /// Membres cités par une contrainte du domaine (contrat d'API, « Validation d'une étape ») : <c>field</c>,
    /// <c>than</c>, <c>fields</c>, les variables de <c>expr</c> et de <c>when</c> ; inconnus (<c>null</c>) si elle
    /// appelle une règle.
    /// </summary>
    internal static List<string>? CitesParContrainte(Entite e, Contrainte c)
    {
        if (ContientRegle(c.Expr) || ContientRegle(c.When)) return null;
        var noms = new List<string>();
        if (c.Field is not null) noms.Add(c.Field);
        if (c.Than is not null) noms.Add(c.Than);
        if (c.Fields is not null) noms.AddRange(c.Fields);
        Variables(c.Expr, noms);
        Variables(c.When, noms);
        return Citer(e, noms);
    }

    /// <summary>Membres cités par une règle de validation : les variables d'une règle à expression ; inconnus pour une règle appelée ou à implémenter.</summary>
    internal static List<string>? CitesParRegle(Entite e, Regle regle)
    {
        if (regle.Kind != "expr" || ContientRegle(regle.Expr)) return null;
        var noms = new List<string>();
        Variables(regle.Expr, noms);
        return Citer(e, noms);
    }

    /// <summary>
    /// Membres enregistrés désignés par des chemins : le premier segment, s'il est un membre de l'entité (les variables
    /// de <c>map</c> ou <c>reduce</c> sont ignorées) ; un attribut calculé est remplacé par les membres qu'il lit, de
    /// proche en proche ; un calcul à implémenter ou qui appelle une règle rend les membres inconnus (<c>null</c>).
    /// </summary>
    internal static List<string>? Citer(Entite e, IEnumerable<string> chemins)
    {
        var cites = new List<string>();
        var vus = new HashSet<string>(StringComparer.Ordinal);
        var aVoir = new Queue<string>(chemins.Select(c => c.Split('.')[0]));
        while (aVoir.Count > 0)
        {
            var nom = aVoir.Dequeue();
            if (!vus.Add(nom) || e.Membre(nom) is not { } membre) continue;
            if (membre is Attribut { EstCalcule: true } calcule)
            {
                if (calcule.Computed!.ToImplement || ContientRegle(calcule.Computed.Expr)) return null;
                var lus = new List<string>();
                Variables(calcule.Computed.Expr, lus);
                foreach (var lu in lus) aVoir.Enqueue(lu.Split('.')[0]);
                continue;
            }
            cites.Add(nom);
        }
        return cites;
    }

    /// <summary>Membres changés, plus les attributs calculés qui en dépendent de proche en proche (un calcul qui appelle une règle change toujours).</summary>
    private static HashSet<string> Etendre(Entite e, ISet<string> changes)
    {
        var resultat = new HashSet<string>(changes, StringComparer.Ordinal);
        bool ajoute;
        do
        {
            ajoute = false;
            foreach (var a in e.Attributs.Where(a => a.EstCalcule && !resultat.Contains(a.Name)))
            {
                var toujours = a.Computed!.ToImplement || ContientRegle(a.Computed.Expr);
                var cites = new List<string>();
                Variables(a.Computed.Expr, cites);
                if (toujours || cites.Any(c => c.Length == 0 || resultat.Contains(c.Split('.')[0])))
                {
                    resultat.Add(a.Name);
                    ajoute = true;
                }
            }
        } while (ajoute);
        return resultat;
    }

    /// <summary>L'expression appelle-t-elle une règle (opérateur <c>rule</c>) ?</summary>
    internal static bool ContientRegle(JsonNode? expression) => expression switch
    {
        JsonObject o => o.Any(p => p.Key == "rule" || ContientRegle(p.Value)),
        JsonArray a => a.Any(ContientRegle),
        _ => false,
    };

    private static IEnumerable<string> MembresCites(Contrainte c)
    {
        if (ContientRegle(c.Expr) || ContientRegle(c.When)) return ["*"];
        var cites = new List<string>();
        if (c.Field is not null) cites.Add(c.Field);
        if (c.Than is not null) cites.Add(c.Than);
        if (c.Fields is not null) cites.AddRange(c.Fields);
        var variables = new List<string>();
        Variables(c.Expr, variables);
        Variables(c.When, variables);
        cites.AddRange(variables);
        return cites.Select(x => x.Split('.')[0]);
    }

    private static string Borne(object? valeur) => valeur switch
    {
        decimal d => Valeurs.EcrireNombre(d),
        null => "",
        _ => valeur.ToString() ?? "",
    };

    private void ControlerAttribut(Operation op, Entite e, Attribut a, object valeur, string id, List<ErreurChamp> erreurs)
    {
        var o = a.Options;
        var l = a.Label;
        if (valeur is string texte)
        {
            if (o.MaxLength is { } max && texte.Length > max)
                erreurs.Add(new ErreurChamp(a.Name, "maxLength", $"« {l} » ne doit pas dépasser {max} caractères"));
            if (o.Pattern is { } motif)
            {
                var re = Motifs.GetOrAdd(motif, p => new Regex($"^(?:{p})$", RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1)));
                if (!re.IsMatch(texte)) erreurs.Add(new ErreurChamp(a.Name, "pattern", $"« {l} » n'a pas la forme attendue"));
            }
            if (Formats.TryGetValue(a.Type, out var forme) && !forme.IsMatch(texte))
                erreurs.Add(new ErreurChamp(a.Name, "format", $"« {l} » {MessagesDeFormat[a.Type]}"));
            if (a.Type == "enum" && (a.Enum is null || !Modele.Enums.TryGetValue(a.Enum, out var en) || en.Values.All(v => v.Code != texte)))
                erreurs.Add(new ErreurChamp(a.Name, "format", $"« {l} » : « {texte} » n'est pas une valeur possible"));
        }
        if (valeur is decimal nombre)
        {
            var decimales = Decimales(nombre);
            if (o.Scale is { } echelle && decimales > echelle)
                erreurs.Add(new ErreurChamp(a.Name, "format", $"« {l} » admet au plus {echelle} décimale(s)"));
            else if (o.Precision is { } precision && ChiffresEntiers(nombre) + (o.Scale ?? decimales) > precision)
                erreurs.Add(new ErreurChamp(a.Name, "format",
                    $"« {l} » admet au plus {precision} chiffre(s)" + (o.Scale is { } s ? $" dont {s} décimale(s)" : "")));
        }
        var minimum = Valeurs.DepuisJson(o.Min);
        var maximum = Valeurs.DepuisJson(o.Max);
        if (minimum is not null && Evaluateur.Comparer(valeur, minimum, Fuseau) is < 0)
            erreurs.Add(new ErreurChamp(a.Name, "min", $"« {l} » doit être au moins {Borne(minimum)}"));
        if (maximum is not null && Evaluateur.Comparer(valeur, maximum, Fuseau) is > 0)
            erreurs.Add(new ErreurChamp(a.Name, "max", $"« {l} » doit être au plus {Borne(maximum)}"));
        if (o.NotInPast && valeur is string quand)
        {
            var passe = a.Type switch
            {
                "date" => Temps.LireDate(quand) is { } d && d < op.Aujourdhui,
                "datetime" => Temps.LireInstant(quand, Fuseau) is { } i && i < op.Maintenant,
                _ => false,
            };
            if (passe) erreurs.Add(new ErreurChamp(a.Name, "notInPast", $"« {l} » ne peut pas être dans le passé"));
        }
        if (o.Unique && op.Magasin.ExisteAutre(e, [(a, valeur)], id))
            erreurs.Add(new ErreurChamp(a.Name, "unique", $"« {l} » : cette valeur est déjà utilisée"));
    }

    /// <summary>Nombre de décimales significatives (<c>1.50</c> en a une).</summary>
    internal static int Decimales(decimal d)
    {
        var texte = Valeurs.EcrireNombre(d);
        var point = texte.IndexOf('.');
        return point < 0 ? 0 : texte.Length - point - 1;
    }

    /// <summary>Chiffres de la partie entière (<c>0.5</c> n'en compte aucun).</summary>
    internal static int ChiffresEntiers(decimal d)
    {
        var entier = decimal.Truncate(Math.Abs(d));
        return entier == 0 ? 0 : entier.ToString(CultureInfo.InvariantCulture).Length;
    }

    private static readonly IReadOnlyDictionary<string, string> Comparatifs = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["after"] = "après", ["before"] = "avant", ["greaterThan"] = "supérieur à", ["lessThan"] = "inférieur à",
    };

    private ErreurChamp? ControlerContrainte(Operation op, Entite e, Contrainte c, Vue vue, ISet<string> malFormes)
    {
        object? Lire(string chemin) => Normaliser(Evaluateur.LireVariable(chemin, new Portee(vue)));
        string Libelle(string? chemin) => chemin is not null && e.Membre(chemin.Split('.')[0]) is { } m ? m.Label : chemin ?? "";
        bool MalForme(string? chemin) => chemin is not null && malFormes.Contains(chemin.Split('.')[0]);

        if (c.Rule != "requiredIf" && c.When is not null && !Evaluateur.Verite(op.Evaluer(c.When, vue))) return null;
        switch (c.Rule)
        {
            case "after" or "before" or "greaterThan" or "lessThan":
            {
                if (MalForme(c.Field) || MalForme(c.Than)) return null;
                var valeur = Lire(c.Field!);
                var autre = c.Than is not null ? Lire(c.Than) : Valeurs.DepuisJson(c.Value);
                if (Vide(valeur) || Vide(autre)) return null;
                var comparaison = Evaluateur.Comparer(valeur, autre, Fuseau);
                if (comparaison is null) return null;
                var ok = c.Rule is "after" or "greaterThan" ? comparaison > 0 : comparaison < 0;
                if (ok) return null;
                var reference = c.Than is not null ? $"« {Libelle(c.Than)} »" : Borne(autre);
                return new ErreurChamp(c.Field!, c.Rule, c.Message ?? $"« {Libelle(c.Field)} » doit être {Comparatifs[c.Rule]} {reference}");
            }
            case "between":
            {
                if (MalForme(c.Field)) return null;
                var valeur = Lire(c.Field!);
                if (Vide(valeur)) return null;
                var min = Valeurs.DepuisJson(c.Min);
                var max = Valeurs.DepuisJson(c.Max);
                var ok = (min is null || Evaluateur.Comparer(valeur, min, Fuseau) is >= 0) && (max is null || Evaluateur.Comparer(valeur, max, Fuseau) is <= 0);
                return ok ? null : new ErreurChamp(c.Field!, "between", c.Message ?? $"« {Libelle(c.Field)} » doit être compris entre {Borne(min)} et {Borne(max)}");
            }
            case "requiredIf":
            {
                if (MalForme(c.Field)) return null;
                if (!Vide(Lire(c.Field!))) return null;
                if (!Evaluateur.Verite(op.Evaluer(c.When, vue))) return null;
                return new ErreurChamp(c.Field!, "requiredIf", c.Message ?? $"« {Libelle(c.Field)} » est obligatoire");
            }
            case "unique":
            {
                var champs = c.Fields ?? (c.Field is not null ? [c.Field] : []);
                if (champs.Count == 0 || champs.Any(MalForme)) return null;
                var valeurs = new List<(Membre, object?)>();
                foreach (var champ in champs)
                {
                    if (e.Membre(champ) is not { } m || !Porteur.EstStocke(e, m)) return null;
                    var v = vue.Enregistrement.Valeur(champ);
                    if (Vide(v)) return null;
                    valeurs.Add((m, v));
                }
                if (!op.Magasin.ExisteAutre(e, valeurs, vue.Id)) return null;
                return new ErreurChamp(champs[0], "unique",
                    c.Message ?? $"un autre enregistrement a déjà ces valeurs : {string.Join(", ", champs.Select(x => $"« {Libelle(x)} »"))}");
            }
            case "expr":
            {
                if (Evaluateur.Verite(op.Evaluer(c.Expr, vue))) return null;
                return new ErreurChamp("", "expr", c.Message ?? c.Description ?? "une contrainte de l'enregistrement n'est pas respectée");
            }
            default:
                return null;
        }
    }

    /// <summary>Une vue lue par un chemin devient sa valeur comparable (une relation, son identifiant).</summary>
    private static object? Normaliser(object? valeur) => valeur is Vue v ? v.Id : valeur;
}
