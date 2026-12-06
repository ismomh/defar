using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using Defar.Socle.Json;
using NodaTime;

namespace Defar.Socle.Expressions;

/// <summary>Ce que lit <c>var</c> : les données courantes (enregistrement, élément d'une liste) et les paramètres d'une règle.</summary>
public sealed record Portee(object? Donnees, IReadOnlyDictionary<string, object?>? Parametres = null)
{
    public Portee AvecDonnees(object? donnees) => this with { Donnees = donnees };
}

/// <summary>
/// Évaluateur des expressions du modèle : JSON Logic limité à la bibliothèque fermée d'opérateurs, avec les
/// écarts de docs/expressions.md (égalité sans conversion, comparaisons et arithmétique fausses ou vides sur
/// <c>null</c>, sous-chaîne sans tenir compte de la casse), nombres en décimal exact et temps par NodaTime.
/// Toute l'expression est contrôlée avant d'être évaluée (opérateurs connus, arités).
/// </summary>
public static class Evaluateur
{
    /// <summary>Contrôle puis évalue <paramref name="expression"/> sur <paramref name="donnees"/>.</summary>
    public static object? Evaluer(JsonNode? expression, object? donnees, ContexteEvaluation contexte,
        IReadOnlyDictionary<string, object?>? parametres = null)
    {
        Controler(expression);
        return EvaluerControlee(expression, new Portee(donnees, parametres), contexte);
    }

    /// <summary>Évalue une expression déjà contrôlée.</summary>
    public static object? EvaluerControlee(JsonNode? expression, Portee portee, ContexteEvaluation contexte)
    {
        try
        {
            return new Execution(contexte).Eval(expression, portee);
        }
        catch (OverflowException)
        {
            throw new ErreurEvaluation("depassement", "un calcul dépasse la portée des décimaux de la cible");
        }
        catch (ErreurDepassement e)
        {
            throw new ErreurEvaluation("depassement", e.Message);
        }
    }

    // ------------------------------------------------------------------ contrôle d'ensemble

    /// <summary>
    /// Refuse un opérateur inconnu (même dans une branche qui ne serait pas évaluée), un nombre d'arguments
    /// impossible, un nom de variable calculé et un appel de règle mal formé.
    /// </summary>
    public static void Controler(JsonNode? expression)
    {
        switch (expression)
        {
            case JsonArray liste:
                foreach (var element in liste) Controler(element);
                return;
            case JsonObject objet when objet.Count == 1:
                var (nom, argument) = objet.First();
                ControlerOperateur(nom, argument);
                return;
            default:
                return; // littéral, ou objet de données (zéro ou plusieurs clés)
        }
    }

    private static void ControlerOperateur(string nom, JsonNode? argument)
    {
        if (!Operateurs.Connu(nom))
            throw new ErreurEvaluation("operateur-inconnu", $"opérateur inconnu : « {nom} »");
        switch (nom)
        {
            case "var":
                ControlerVar(argument);
                return;
            case "rule":
                ControlerRegle(argument);
                return;
        }
        var arguments = Operateurs.Arguments(nom, argument);
        var (min, max) = Operateurs.Arite(nom);
        if (arguments.Count < min || (max >= 0 && arguments.Count > max))
        {
            var attendu = max < 0 ? $"au moins {min}" : min == max ? $"{min}" : $"{min} à {max}";
            throw new ErreurEvaluation("arite-operateur", $"« {nom} » prend {attendu} argument(s), et non {arguments.Count}");
        }
        foreach (var a in arguments) Controler(a);
    }

    private static void ControlerVar(JsonNode? argument)
    {
        var arguments = argument is JsonArray t ? t.ToList() : [argument];
        if (arguments.Count > 2)
            throw new ErreurEvaluation("arite-operateur", "« var » prend un nom et, au plus, une valeur par défaut");
        if (arguments.Count >= 1 && !EstNomLitteral(arguments[0]))
            throw new ErreurEvaluation("variable-invalide", "le nom d'une variable est un texte écrit tel quel : il ne se calcule pas");
        if (arguments.Count == 2) Controler(arguments[1]);
    }

    private static bool EstNomLitteral(JsonNode? noeud) =>
        noeud is null || (noeud is JsonValue v && (v.GetValueKind() is System.Text.Json.JsonValueKind.String or System.Text.Json.JsonValueKind.Number));

    private static void ControlerRegle(JsonNode? argument)
    {
        var (_, parametres) = LireAppelRegle(argument);
        if (parametres is null) return;
        foreach (var (_, valeur) in parametres)
            if (valeur is not JsonValue v || v.GetValueKind() != System.Text.Json.JsonValueKind.String) Controler(valeur);
    }

    /// <summary>Lit <c>"nom"</c>, <c>["nom"]</c> ou <c>["nom", { paramètres }]</c>.</summary>
    internal static (string Nom, JsonObject? Parametres) LireAppelRegle(JsonNode? argument)
    {
        if (argument is JsonValue v && v.TryGetValue<string>(out var seul)) return (seul, null);
        if (argument is JsonArray t && t.Count is 1 or 2 && t[0] is JsonValue n && n.TryGetValue<string>(out var nom))
        {
            if (t.Count == 1 || t[1] is null) return (nom, null);
            if (t[1] is JsonObject parametres) return (nom, parametres);
        }
        throw new ErreurEvaluation("arite-operateur", "appel de règle mal formé : { \"rule\": \"nom\" } ou { \"rule\": [\"nom\", { paramètres }] }");
    }

    // ------------------------------------------------------------------ sémantique commune (exposée aux traducteurs)

    /// <summary>Vérité (écart 4) : sont faux <c>null</c>, <c>false</c>, <c>0</c>, <c>""</c> et <c>[]</c>.</summary>
    public static bool Verite(object? valeur) => valeur switch
    {
        null => false,
        bool b => b,
        decimal d => d != 0m,
        string s => s.Length > 0,
        IReadOnlyList<object?> l => l.Count > 0,
        _ => true,
    };

    /// <summary>Égalité sans conversion (écart 1, et choix des vecteurs pour les listes et les objets).</summary>
    public static bool Egal(object? a, object? b, DateTimeZone fuseau)
    {
        if (a is null || b is null) return a is null && b is null;
        if (a is IReadOnlyDictionary<string, object?> oa)
        {
            if (!oa.TryGetValue("id", out var ida) || ida is null) return false;
            if (b is IReadOnlyDictionary<string, object?> ob)
                return ob.TryGetValue("id", out var idb) && idb is not null && Egal(ida, idb, fuseau);
            return b is string && Egal(ida, b, fuseau);
        }
        if (b is IReadOnlyDictionary<string, object?>) return Egal(b, a, fuseau);
        switch (a)
        {
            case decimal da: return b is decimal db && da == db;
            case bool ba: return b is bool bb && ba == bb;
            case string sa when b is string sb:
                if (string.Equals(sa, sb, StringComparison.Ordinal)) return true;
                var nx = Temps.NatureDe(sa);
                if (nx != Temps.NatureDe(sb)) return false;
                return nx switch
                {
                    Nature.Instant => Temps.LireInstant(sa, fuseau) == Temps.LireInstant(sb, fuseau),
                    Nature.Heure => Temps.LireHeure(sa) == Temps.LireHeure(sb),
                    Nature.Date => Temps.LireDate(sa) == Temps.LireDate(sb),
                    _ => false,
                };
            case IReadOnlyList<object?> la when b is IReadOnlyList<object?> lb:
                if (la.Count != lb.Count) return false;
                for (var i = 0; i < la.Count; i++) if (!Egal(la[i], lb[i], fuseau)) return false;
                return true;
            default:
                return false;
        }
    }

    /// <summary>
    /// Ordre de deux valeurs de même nature (deux nombres, deux dates, deux instants, deux heures, deux
    /// textes, ces derniers dans l'ordre des points de code) ; <c>null</c> si elles ne se comparent pas.
    /// </summary>
    public static int? Comparer(object? a, object? b, DateTimeZone fuseau)
    {
        if (a is decimal x && b is decimal y) return x.CompareTo(y);
        if (a is not string sa || b is not string sb) return null;
        var na = Temps.NatureDe(sa);
        if (na != Temps.NatureDe(sb)) return null;
        return na switch
        {
            Nature.Date => Temps.LireDate(sa)!.Value.CompareTo(Temps.LireDate(sb)!.Value),
            Nature.Instant => Temps.LireInstant(sa, fuseau)!.Value.CompareTo(Temps.LireInstant(sb, fuseau)!.Value),
            Nature.Heure => Temps.LireHeure(sa)!.Value.CompareTo(Temps.LireHeure(sb)!.Value),
            _ => Valeurs.ComparerPointsDeCode(sa, sb),
        };
    }

    /// <summary>Sous-chaîne sans tenir compte de la casse (écart 5) ; les accents comptent.</summary>
    public static bool Contient(string texte, string morceau) =>
        texte.ToLowerInvariant().Contains(morceau.ToLowerInvariant(), StringComparison.Ordinal);

    /// <summary>Appartenance (<c>in</c>) : à une liste par l'égalité, à un texte comme sous-chaîne.</summary>
    public static bool Appartient(object? valeur, object? ensemble, DateTimeZone fuseau) => ensemble switch
    {
        IReadOnlyList<object?> liste => liste.Any(e => Egal(valeur, e, fuseau)),
        string texte => valeur is string morceau && Contient(texte, morceau),
        _ => false,
    };

    /// <summary>Lit un chemin (<c>salle.type.code</c>) : paramètres d'abord, puis données ; <c>null</c> dès qu'une étape manque.</summary>
    public static object? LireVariable(string chemin, Portee portee)
    {
        if (chemin.Length == 0) return portee.Donnees;
        var segments = chemin.Split('.');
        object? courant;
        if (portee.Parametres is not null && portee.Parametres.TryGetValue(segments[0], out var parametre)) courant = parametre;
        else courant = Etape(portee.Donnees, segments[0]);
        for (var i = 1; i < segments.Length && courant is not null; i++) courant = Etape(courant, segments[i]);
        return courant;
    }

    private static object? Etape(object? valeur, string segment) => valeur switch
    {
        IReadOnlyDictionary<string, object?> objet => objet.TryGetValue(segment, out var v) ? v : null,
        IReadOnlyList<object?> liste => int.TryParse(segment, NumberStyles.None, CultureInfo.InvariantCulture, out var rang)
                                        && rang < liste.Count ? liste[rang] : null,
        _ => null,
    };

    // ------------------------------------------------------------------ exécution

    private sealed class Execution(ContexteEvaluation contexte)
    {
        private DateTimeZone Fuseau => contexte.Fuseau;

        public object? Eval(JsonNode? expression, Portee portee)
        {
            switch (expression)
            {
                case null:
                    return null;
                case JsonValue valeur:
                    return Valeurs.DepuisJson(valeur);
                case JsonArray liste:
                    return liste.Select(e => Eval(e, portee)).ToList();
                case JsonObject objet when objet.Count == 1:
                    var (nom, argument) = objet.First();
                    return Operateur(nom, argument, portee);
                case JsonObject objet:
                    return Valeurs.DepuisJson(objet); // un objet à zéro ou plusieurs clés est une donnée
                default:
                    throw new InvalidOperationException();
            }
        }

        private object? Operateur(string nom, JsonNode? argument, Portee portee)
        {
            if (nom == "var") return Var(argument, portee);
            if (nom == "rule") return Regle(argument, portee);
            var args = Operateurs.Arguments(nom, argument);
            switch (nom)
            {
                case "==" or "===": return Egal(Eval(args[0], portee), Eval(args[1], portee), Fuseau);
                case "!=" or "!==": return !Egal(Eval(args[0], portee), Eval(args[1], portee), Fuseau);
                case "!": return !Verite(Eval(args[0], portee));
                case "!!": return Verite(Eval(args[0], portee));
                case "<" or "<=" or ">" or ">=": return Comparaison(nom, args, portee);
                case "and":
                {
                    object? dernier = true;
                    foreach (var a in args)
                    {
                        dernier = Eval(a, portee);
                        if (!Verite(dernier)) return dernier;
                    }
                    return dernier;
                }
                case "or":
                {
                    object? dernier = false;
                    foreach (var a in args)
                    {
                        dernier = Eval(a, portee);
                        if (Verite(dernier)) return dernier;
                    }
                    return dernier;
                }
                case "if" or "?:":
                {
                    var i = 0;
                    for (; i + 1 < args.Count; i += 2)
                        if (Verite(Eval(args[i], portee))) return Eval(args[i + 1], portee);
                    return i < args.Count ? Eval(args[i], portee) : null;
                }
                case "+" or "-" or "*" or "/" or "%" or "min" or "max": return Arithmetique(nom, args, portee);
                case "in": return Appartient(Eval(args[0], portee), Eval(args[1], portee), Fuseau);
                case "cat": return Cat(args, portee);
                case "substr": return Substr(args, portee);
                case "merge":
                {
                    var resultat = new List<object?>();
                    foreach (var a in args)
                    {
                        var v = Eval(a, portee);
                        if (v is IReadOnlyList<object?> l) resultat.AddRange(l);
                        else resultat.Add(v);
                    }
                    return resultat;
                }
                case "log": return Eval(args[0], portee);
                case "missing": return Missing(args, portee);
                case "missing_some": return MissingSome(args, portee);
                case "map" or "filter" or "all" or "none" or "some" or "reduce": return OperateurDeListe(nom, args, portee);
                case "today": return Temps.EcrireDate(contexte.Aujourdhui);
                case "now": return Temps.EcrireInstant(contexte.Maintenant);
                case "currentUser": return contexte.Utilisateur?.Enregistrement;
                case "hasRole":
                {
                    var role = Eval(args[0], portee);
                    if (role is not string r) throw new ErreurEvaluation("type-operande", $"hasRole attend le nom d'un rôle (texte), et non {Valeurs.Apercu(role)}");
                    return contexte.Utilisateur?.Roles.Contains(r) ?? false;
                }
                case "hoursBetween": return HoursBetween(Eval(args[0], portee), Eval(args[1], portee));
                case "daysBetween": return DaysBetween(Eval(args[0], portee), Eval(args[1], portee));
                default:
                    throw new ErreurEvaluation("operateur-inconnu", $"opérateur inconnu : « {nom} »");
            }
        }

        private object? Var(JsonNode? argument, Portee portee)
        {
            var arguments = argument is JsonArray t ? t.ToList() : [argument];
            var nom = arguments.Count == 0 || arguments[0] is null ? "" : NomDeVariable(arguments[0]!);
            var valeur = LireVariable(nom, portee);
            if (valeur is null && arguments.Count == 2) return Eval(arguments[1], portee);
            return valeur;
        }

        private static string NomDeVariable(JsonNode noeud)
        {
            var v = Valeurs.DepuisJson(noeud);
            return v switch
            {
                string s => s,
                decimal d when d >= 0 && decimal.Truncate(d) == d => Valeurs.EcrireNombre(d),
                _ => throw new ErreurEvaluation("variable-invalide", "le nom d'une variable est un texte (ou le rang entier d'un élément de liste)"),
            };
        }

        private object? Regle(JsonNode? argument, Portee portee)
        {
            var (nom, parametres) = LireAppelRegle(argument);
            var valeurs = new Objet();
            if (parametres is not null)
                foreach (var (cle, valeur) in parametres)
                    valeurs[cle] = valeur is JsonValue v && v.TryGetValue<string>(out var s) ? s : Eval(valeur, portee);
            if (contexte.Regles is null)
                throw new ErreurEvaluation("regle-sans-registre", $"règle inconnue : « {nom} » (aucun registre de règles)");
            return contexte.Regles.Appeler(nom, valeurs, portee.Donnees, contexte);
        }

        private bool Comparaison(string op, IReadOnlyList<JsonNode?> args, Portee portee)
        {
            var valeurs = args.Select(a => Eval(a, portee)).ToList();
            for (var i = 0; i + 1 < valeurs.Count; i++)
            {
                var c = Comparer(valeurs[i], valeurs[i + 1], Fuseau);
                if (c is null) return false;
                var ok = op switch { "<" => c < 0, "<=" => c <= 0, ">" => c > 0, _ => c >= 0 };
                if (!ok) return false;
            }
            return true;
        }

        private object? Arithmetique(string op, IReadOnlyList<JsonNode?> args, Portee portee)
        {
            var valeurs = args.Select(a => Eval(a, portee)).ToList();
            foreach (var v in valeurs)
                if (v is not null and not decimal)
                    throw new ErreurEvaluation("type-operande", $"« {op} » attend des nombres, et non {Valeurs.Apercu(v)}");
            if (valeurs.Any(v => v is null)) return null;
            var n = valeurs.Cast<decimal>().ToList();
            switch (op)
            {
                case "+": return n.Aggregate(0m, (s, x) => s + x);
                case "*": return n.Aggregate(1m, (s, x) => s * x);
                case "-": return n.Count == 1 ? -n[0] : n[0] - n[1];
                case "/": return n[1] == 0m ? null : n[0] / n[1];
                case "%": return n[1] == 0m ? null : n[0] % n[1];
                case "min": return n.Min();
                default: return n.Max();
            }
        }

        private string Cat(IReadOnlyList<JsonNode?> args, Portee portee)
        {
            var sb = new StringBuilder();
            foreach (var a in args)
            {
                var v = Eval(a, portee);
                sb.Append(v switch
                {
                    null => "",
                    string s => s,
                    decimal d => Valeurs.EcrireNombre(d),
                    bool b => b ? "true" : "false",
                    _ => throw new ErreurEvaluation("type-operande", $"« cat » n'écrit ni un enregistrement ni une liste : {Valeurs.Apercu(v)}"),
                });
            }
            return sb.ToString();
        }

        private object? Substr(IReadOnlyList<JsonNode?> args, Portee portee)
        {
            var source = Eval(args[0], portee);
            var debut = Eval(args[1], portee);
            var longueur = args.Count > 2 ? Eval(args[2], portee) : null;
            if (source is null || debut is null || (args.Count > 2 && longueur is null)) return null;
            if (source is not string texte) throw new ErreurEvaluation("type-operande", $"« substr » attend un texte, et non {Valeurs.Apercu(source)}");
            if (debut is not decimal d || decimal.Truncate(d) != d || (longueur is not null && (longueur is not decimal l0 || decimal.Truncate(l0) != l0)))
                throw new ErreurEvaluation("type-operande", "« substr » attend un rang et une longueur entiers");
            var car = texte.EnumerateRunes().Select(r => r.ToString()).ToList();
            var total = car.Count;
            var depart = (int)Math.Truncate(d);
            depart = depart < 0 ? Math.Max(total + depart, 0) : Math.Min(depart, total);
            var fin = total;
            if (longueur is decimal l)
            {
                var lg = (int)Math.Truncate(l);
                fin = lg < 0 ? total + lg : depart + lg;
                fin = Math.Clamp(fin, 0, total);
            }
            return fin <= depart ? "" : string.Concat(car.Skip(depart).Take(fin - depart));
        }

        /// <summary>Nom lu par <c>missing</c> : un texte, ou le rang entier d'un élément de liste, comme pour <c>var</c>.</summary>
        private static string NomManquant(object? nom) => nom switch
        {
            null => "",
            string s => s,
            decimal d when d >= 0 && decimal.Truncate(d) == d => Valeurs.EcrireNombre(d),
            _ => throw new ErreurEvaluation("variable-invalide", $"le nom d'une variable est un texte, et non {Valeurs.Apercu(nom)}"),
        };

        private List<object?> Missing(IReadOnlyList<JsonNode?> args, Portee portee)
        {
            var valeurs = args.Select(a => Eval(a, portee)).ToList();
            var noms = valeurs.Count > 0 && valeurs[0] is IReadOnlyList<object?> premiere ? premiere : valeurs;
            var absents = new List<object?>();
            foreach (var nom in noms)
            {
                var chemin = NomManquant(nom);
                var v = LireVariable(chemin, portee);
                if (v is null || v is "") absents.Add(nom);
            }
            return absents;
        }

        private List<object?> MissingSome(IReadOnlyList<JsonNode?> args, Portee portee)
        {
            var minimum = Eval(args[0], portee);
            if (minimum is not decimal min) throw new ErreurEvaluation("type-operande", "« missing_some » attend un nombre minimal");
            var noms = Eval(args[1], portee) as IReadOnlyList<object?> ?? throw new ErreurEvaluation("type-operande", "« missing_some » attend une liste de noms");
            var absents = new List<object?>();
            foreach (var nom in noms)
            {
                var chemin = NomManquant(nom);
                var v = LireVariable(chemin, portee);
                if (v is null || v is "") absents.Add(nom);
            }
            return noms.Count - absents.Count >= min ? [] : absents;
        }

        private object? OperateurDeListe(string op, IReadOnlyList<JsonNode?> args, Portee portee)
        {
            var source = Eval(args[0], portee);
            var liste = source switch
            {
                null => [],
                IReadOnlyList<object?> l => l,
                _ => throw new ErreurEvaluation("type-operande", $"« {op} » attend une liste, et non {Valeurs.Apercu(source)}"),
            };
            var corps = args[1];
            switch (op)
            {
                case "map": return liste.Select(e => Eval(corps, portee.AvecDonnees(e))).ToList();
                case "filter": return liste.Where(e => Verite(Eval(corps, portee.AvecDonnees(e)))).ToList();
                case "all": return liste.Count > 0 && liste.All(e => Verite(Eval(corps, portee.AvecDonnees(e))));
                case "some": return liste.Any(e => Verite(Eval(corps, portee.AvecDonnees(e))));
                case "none": return !liste.Any(e => Verite(Eval(corps, portee.AvecDonnees(e))));
                default:
                {
                    var accumulateur = args.Count > 2 ? Eval(args[2], portee) : null;
                    foreach (var e in liste)
                        accumulateur = Eval(corps, portee.AvecDonnees(new Objet { ["current"] = e, ["accumulator"] = accumulateur }));
                    return accumulateur;
                }
            }
        }

        private object? HoursBetween(object? a, object? b)
        {
            if (a is null || b is null) return null;
            var debut = InstantDe(a, "hoursBetween");
            var fin = InstantDe(b, "hoursBetween");
            var ticks = (fin - debut).BclCompatibleTicks;
            return (decimal)ticks / (decimal)NodaConstants.TicksPerHour;
        }

        private Instant InstantDe(object v, string op)
        {
            if (v is string s && Temps.NatureDe(s) == Nature.Instant && Temps.LireInstant(s, Fuseau) is { } i) return i;
            throw new ErreurEvaluation("type-operande", $"« {op} » attend un instant, et non {Valeurs.Apercu(v)}");
        }

        private object? DaysBetween(object? a, object? b)
        {
            if (a is null || b is null) return null;
            var debut = JourDe(a);
            var fin = JourDe(b);
            return (decimal)Period.Between(debut, fin, PeriodUnits.Days).Days;
        }

        private LocalDate JourDe(object v)
        {
            if (v is string s)
            {
                if (Temps.LireDate(s) is { } d) return d;
                if (Temps.NatureDe(s) == Nature.Instant && Temps.LireInstant(s, Fuseau) is { } i) return i.InZone(Fuseau).Date;
            }
            throw new ErreurEvaluation("type-operande", $"« daysBetween » attend une date ou un instant, et non {Valeurs.Apercu(v)}");
        }
    }
}
