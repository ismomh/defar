using System.Text.Json.Nodes;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using NodaTime;
using NpgsqlTypes;

namespace Defar.Socle.Donnees;

/// <summary>
/// Le filtre sort du sous-ensemble traduisible en requête (<c>filtre-non-traduisible</c>).
/// <see cref="AttributCalcule"/> : il lit un attribut calculé, que le moteur peut filtrer en mémoire.
/// </summary>
public sealed class ErreurFiltre(string message, bool attributCalcule = false) : Exception(message)
{
    public string Code => "filtre-non-traduisible";
    public bool AttributCalcule { get; } = attributCalcule;
}

/// <summary>Paramètre lié d'une requête : les valeurs ne sont jamais écrites dans le SQL.</summary>
public sealed record ParametreSql(string Nom, object Valeur, NpgsqlDbType Type);

/// <summary>
/// Requête en cours de construction sur une entité : alias de la table principale, jointures externes le long
/// des chemins, paramètres liés. Plusieurs conditions (droits, filtre d'écran, filtre de l'API) se traduisent
/// dans la même requête et partagent jointures et paramètres.
/// </summary>
public sealed class RequeteSql(Entite entite, string alias = "t0")
{
    private readonly List<ParametreSql> parametres = [];
    private readonly OrderedDictionary<string, (string Alias, string Sql)> jointures = new(StringComparer.Ordinal);

    public Entite Entite { get; } = entite;
    public string Alias { get; } = alias;
    public IReadOnlyList<ParametreSql> Parametres => parametres;
    public IEnumerable<string> Jointures => jointures.Values.Select(j => j.Sql);

    public string Parametre(object valeur, NpgsqlDbType type)
    {
        var nom = $"p{parametres.Count}";
        parametres.Add(new ParametreSql(nom, valeur, type));
        return $"@{nom}";
    }

    /// <summary>Alias de la jointure externe nommée <paramref name="cle"/>, créée au premier besoin.</summary>
    public string Jointure(string cle, Func<string, string> sql)
    {
        if (jointures.TryGetValue(cle, out var j)) return j.Alias;
        var alias = $"t{jointures.Count + 1}";
        jointures[cle] = (alias, sql(alias));
        return alias;
    }

    /// <summary><c>FROM … LEFT JOIN …</c> de la requête.</summary>
    public string From() =>
        $"{NomsSql.Guillemets(NomsSql.Table(Entite))} {Alias}" + string.Concat(Jointures.Select(j => "\n" + j));

    /// <summary>Identifiants des enregistrements vivants qui satisfont <paramref name="condition"/>.</summary>
    public string SelectionnerIdentifiants(string condition)
    {
        var vivants = Entite.Behaviors.SoftDelete ? $" AND NOT {Alias}.\"_supprime\"" : "";
        return $"SELECT {Alias}.\"id\" FROM {From()}\nWHERE ({condition}){vivants}\nORDER BY {Alias}.\"_ordre\"";
    }
}

/// <summary>Implémentation d'une règle « à implémenter » d'usage <c>filter</c> : elle rend une expression sur l'entité.</summary>
public delegate JsonNode? FiltreAImplementer(Regle regle, IReadOnlyDictionary<string, object?> parametres, ContexteEvaluation contexte);

/// <summary>
/// Traduction d'un filtre (sous-ensemble traduisible de docs/expressions.md) en condition SQL paramétrée pour
/// PostgreSQL. La condition retient exactement ce que retient l'évaluateur en mémoire : chaque prédicat
/// produit vaut <c>TRUE</c> ou <c>FALSE</c>, jamais <c>NULL</c>, si bien qu'une négation retient les valeurs
/// vides ; deux valeurs vides sont égales ; une constante n'est jamais convertie vers le type de la colonne ;
/// les textes s'ordonnent par points de code ; un chemin à travers des relations devient des jointures
/// externes (une relation vide, ou vers un enregistrement supprimé, donne une valeur vide). Ce qui ne lit pas
/// l'enregistrement (<c>today</c>, <c>now</c>, <c>currentUser</c>, <c>hasRole</c>, littéraux) est évalué avant
/// la requête.
/// </summary>
public sealed class TraducteurFiltres(ModeleResolu modele, ContexteEvaluation contexte, FiltreAImplementer? filtresAImplementer = null)
{
    private readonly ModeleResolu modele = modele;
    private readonly ContexteEvaluation contexte = contexte;
    private readonly FiltreAImplementer? filtresAImplementer = filtresAImplementer;

    private abstract record Operande;
    private sealed record Constante(object? Valeur) : Operande;
    private sealed record Colonne(string Sql, Famille Famille) : Operande;

    /// <summary>Paramètres visibles d'une règle développée : nom → opérande.</summary>
    private sealed class Portee(IReadOnlyDictionary<string, Operande>? parametres)
    {
        public static readonly Portee Vide = new(null);
        public IReadOnlyDictionary<string, Operande>? Parametres { get; } = parametres;

        public bool EstParametre(string nom, out Operande operande)
        {
            operande = null!;
            return Parametres is not null && Parametres.TryGetValue(nom, out operande!);
        }

        public IReadOnlyDictionary<string, object?>? ValeursConstantes() =>
            Parametres?.Where(p => p.Value is Constante).ToDictionary(p => p.Key, p => ((Constante)p.Value).Valeur);
    }

    /// <summary>Traduit <paramref name="filtre"/> en condition sur l'entité de <paramref name="requete"/>.</summary>
    public string Traduire(RequeteSql requete, JsonNode? filtre)
    {
        try
        {
            Evaluateur.Controler(filtre);
        }
        catch (ErreurEvaluation e)
        {
            throw new ErreurFiltre(e.Message);
        }
        return new Traduction(this, requete).Predicat(filtre, Portee.Vide);
    }

    /// <summary>
    /// Traduit le filtre d'un rôle (<c>moduleRoles.*.entities.*.filter</c>) : <c>null</c> retient tout ;
    /// <c>{ expr }</c> et <c>{ rule, with }</c> se traduisent ; une partie à implémenter fournit son expression
    /// par <paramref name="aImplementer"/>.
    /// </summary>
    public string TraduireFiltreDeRole(RequeteSql requete, FiltreRole? filtre, Func<FiltreRole, JsonNode?>? aImplementer = null)
    {
        if (filtre is null) return "TRUE";
        if (filtre.ToImplement)
            return aImplementer is null
                ? throw new ErreurFiltre($"la partie « {filtre.Element} » n'est pas implémentée")
                : Traduire(requete, aImplementer(filtre));
        if (filtre.Rule is not null)
            return Traduire(requete, new JsonObject { ["rule"] = new JsonArray(filtre.Rule, filtre.With?.DeepClone() ?? new JsonObject()) });
        return Traduire(requete, filtre.Expr);
    }

    /// <summary>
    /// Colonne au bout d'un chemin (<c>salle.nom</c>), avec ses jointures externes dans <paramref name="requete"/> :
    /// pour un tri, une recherche ou un regroupement. Une relation donne l'identifiant de la cible.
    /// </summary>
    public (string Sql, Famille Famille) ColonneDe(RequeteSql requete, string chemin)
    {
        var colonne = new Traduction(this, requete).CheminPublic(chemin);
        return (colonne.Sql, colonne.Famille);
    }

    private sealed class Traduction(TraducteurFiltres t, RequeteSql requete)
    {
        internal Colonne CheminPublic(string chemin) => Chemin(chemin);

        private DateTimeZone Fuseau => t.contexte.Fuseau;
        private const int ProfondeurMax = 32;
        private int profondeur;

        // ------------------------------------------------ prédicats (TRUE/FALSE, jamais NULL)

        public string Predicat(JsonNode? expression, Portee portee)
        {
            if (!LitEnregistrement(expression, portee))
                return Evaluateur.Verite(Evaluer(expression, portee)) ? "TRUE" : "FALSE";
            if (expression is not JsonObject { Count: 1 } objet)
                throw new ErreurFiltre($"expression non traduisible en requête : {expression?.ToJsonString()}");
            var (op, argument) = objet.First();
            var args = Operateurs.Arguments(op, argument);
            switch (op)
            {
                case "var":
                    return Verite(Operande(expression, portee));
                case "!!":
                    return Predicat(args[0], portee);
                case "!":
                    return $"(NOT {Predicat(args[0], portee)})";
                case "and" or "or":
                    if (args.Count == 0) return op == "and" ? "TRUE" : "FALSE";
                    return "(" + string.Join(op == "and" ? " AND " : " OR ", args.Select(a => Predicat(a, portee))) + ")";
                case "==" or "===":
                    return Egalite(Operande(args[0], portee), Operande(args[1], portee));
                case "!=" or "!==":
                    return $"(NOT {Egalite(Operande(args[0], portee), Operande(args[1], portee))})";
                case "<" or "<=" or ">" or ">=":
                {
                    var operandes = args.Select(a => Operande(a, portee)).ToList();
                    var parties = new List<string>();
                    for (var i = 0; i + 1 < operandes.Count; i++) parties.Add(Comparaison(op, operandes[i], operandes[i + 1]));
                    return parties.Count == 1 ? parties[0] : "(" + string.Join(" AND ", parties) + ")";
                }
                case "in":
                    return Appartenance(args[0], args[1], portee);
                case "rule":
                    return Regle(argument, portee);
                default:
                    throw new ErreurFiltre($"l'opérateur « {op} » n'est pas traduisible en requête");
            }
        }

        private string Regle(JsonNode? argument, Portee portee)
        {
            var (nom, parametres) = Evaluateur.LireAppelRegle(argument);
            var operandes = new Dictionary<string, Operande>(StringComparer.Ordinal);
            if (parametres is not null)
                foreach (var (cle, valeur) in parametres)
                    operandes[cle] = valeur is JsonValue v && v.TryGetValue<string>(out var s) ? new Constante(s) : Operande(valeur, portee);
            return Developper(nom, operandes);
        }

        /// <summary>Développe une règle nommée sur place (docs/expressions.md, « Sous-ensemble traduisible »).</summary>
        private string Developper(string reference, IReadOnlyDictionary<string, Operande> parametres)
        {
            if (++profondeur > ProfondeurMax) throw new ErreurFiltre($"règles imbriquées trop profondément (« {reference} »)");
            try
            {
                if (!t.modele.Regles.TryGetValue(reference, out var regle))
                    throw new ErreurFiltre($"règle inconnue : « {reference} »");
                if (regle.Usage is not ("filter" or "condition"))
                    throw new ErreurFiltre($"la règle « {reference} » (usage {regle.Usage}) n'est pas un filtre");
                var portee = new Portee(parametres);
                switch (regle.Kind)
                {
                    case "expr":
                        return Predicat(regle.Expr, portee);
                    case "call":
                    {
                        var avec = new Dictionary<string, Operande>(StringComparer.Ordinal);
                        foreach (var (cle, valeur) in regle.With ?? [])
                            avec[cle] = valeur is JsonValue v && v.TryGetValue<string>(out var s) ? new Constante(s) : Operande(valeur, portee);
                        return Developper(regle.Rule ?? throw new ErreurFiltre($"la règle « {reference} » n'appelle aucune règle"), avec);
                    }
                    case "platform" when regle.Name == "currentUser":
                    {
                        if (!parametres.TryGetValue("field", out var champ) || champ is not Constante { Valeur: string nomChamp })
                            throw new ErreurFiltre("currentUser attend le paramètre « field » (nom d'un champ)");
                        var utilisateur = t.contexte.Utilisateur?.Enregistrement;
                        if (utilisateur is null) return "FALSE"; // sans enregistrement lié, l'utilisateur ne voit rien
                        return Egalite(Chemin(nomChamp), new Constante(utilisateur));
                    }
                    case "toImplement" when regle.Usage == "filter":
                    {
                        if (t.filtresAImplementer is null)
                            throw new ErreurFiltre($"la partie « {regle.Element} » n'est pas implémentée");
                        var valeurs = parametres.ToDictionary(p => p.Key, p => p.Value is Constante c ? c.Valeur
                            : throw new ErreurFiltre($"le paramètre « {p.Key} » d'une règle à implémenter doit être connu avant la requête"));
                        return Predicat(t.filtresAImplementer(regle, valeurs, t.contexte), Portee.Vide);
                    }
                    default:
                        throw new ErreurFiltre($"la règle « {reference} » ({regle.Kind}) n'est pas traduisible en requête");
                }
            }
            finally
            {
                profondeur--;
            }
        }

        // ------------------------------------------------ opérandes

        private Operande Operande(JsonNode? expression, Portee portee)
        {
            if (!LitEnregistrement(expression, portee)) return new Constante(Evaluer(expression, portee));
            if (expression is JsonObject { Count: 1 } objet && objet.First() is var (op, argument) && op == "var")
            {
                var arguments = argument is JsonArray a ? a.ToList() : [argument];
                if (arguments.Count > 1) throw new ErreurFiltre("une valeur par défaut de « var » n'est pas traduisible en requête");
                var chemin = arguments.Count == 0 || arguments[0] is null ? "" : Valeurs.DepuisJson(arguments[0]) switch
                {
                    string s => s,
                    decimal d => Valeurs.EcrireNombre(d),
                    _ => throw new ErreurFiltre("nom de variable invalide"),
                };
                var premier = chemin.Split('.')[0];
                if (portee.EstParametre(premier, out var parametre))
                {
                    if (chemin.Contains('.')) throw new ErreurFiltre($"chemin à travers un paramètre non traduisible : « {chemin} »");
                    return parametre;
                }
                return Chemin(chemin);
            }
            throw new ErreurFiltre($"valeur non traduisible en requête : {expression?.ToJsonString()}");
        }

        /// <summary>Colonne au bout d'un chemin (<c>salle.type.code</c>), avec les jointures externes nécessaires.</summary>
        private Colonne Chemin(string chemin)
        {
            var entite = requete.Entite;
            var alias = requete.Alias;
            if (chemin.Length == 0) return new Colonne($"{alias}.\"id\"", Famille.Identifiant);
            var segments = chemin.Split('.');
            var cleJointure = "";
            for (var i = 0; i < segments.Length; i++)
            {
                var segment = segments[i];
                var dernier = i == segments.Length - 1;
                if (segment == "id")
                {
                    if (!dernier) throw new ErreurFiltre($"chemin invalide : « {chemin} »");
                    return new Colonne($"{alias}.\"id\"", Famille.Identifiant);
                }
                var membre = entite.Membre(segment);
                if (membre is null || membre.Hidden)
                    throw new ErreurFiltre($"« {segment} » n'est pas un membre de {entite.Reference} (chemin « {chemin} »)");
                switch (membre)
                {
                    case Attribut a:
                        if (a.EstCalcule)
                            throw new ErreurFiltre($"l'attribut calculé « {segment} » n'a pas de colonne", attributCalcule: true);
                        if (!dernier) throw new ErreurFiltre($"chemin invalide : « {chemin} » (« {segment} » n'est pas une relation)");
                        return new Colonne($"{alias}.{NomsSql.Guillemets(NomsSql.Colonne(a))}", TypesSql.FamilleDe(a));
                    case Relation r:
                    {
                        if (!r.VersUn) throw new ErreurFiltre($"« {segment} » mène à plusieurs enregistrements : non traduisible en requête");
                        var cible = t.modele.Entite(r.Target);
                        var porte = Porteur.PorteLaRelation(entite, r);
                        if (dernier && porte && !cible.Behaviors.SoftDelete)
                            return new Colonne($"{alias}.{NomsSql.Guillemets(NomsSql.Colonne(r))}", Famille.Identifiant);
                        cleJointure += "." + segment;
                        var aliasSource = alias;
                        var entiteSource = entite;
                        alias = requete.Jointure(cleJointure, a =>
                        {
                            var table = NomsSql.Guillemets(NomsSql.Table(cible));
                            var condition = porte
                                ? $"{a}.\"id\" = {aliasSource}.{NomsSql.Guillemets(NomsSql.Colonne(r))}"
                                : $"{a}.{NomsSql.Guillemets(NomsSql.Colonne(cible.Membre(r.Inverse!) ?? throw new ErreurFiltre($"inverse « {r.Inverse} » introuvable")))} = {aliasSource}.\"id\"";
                            var vivants = cible.Behaviors.SoftDelete ? $" AND NOT {a}.\"_supprime\"" : "";
                            return $"LEFT JOIN {table} {a} ON {condition}{vivants}";
                        });
                        entite = cible;
                        if (dernier) return new Colonne($"{alias}.\"id\"", Famille.Identifiant);
                        break;
                    }
                }
            }
            throw new InvalidOperationException();
        }

        // ------------------------------------------------ comparaisons

        private string Egalite(Operande a, Operande b)
        {
            switch (a, b)
            {
                case (Constante x, Constante y):
                    return Evaluateur.Egal(x.Valeur, y.Valeur, Fuseau) ? "TRUE" : "FALSE";
                case (Constante x, Colonne c):
                    return Egalite(c, x);
                case (Colonne c, Constante x):
                {
                    if (x.Valeur is null) return $"({c.Sql} IS NULL)";
                    var p = Parametre(c.Famille, x.Valeur, pourEgalite: true);
                    return p is null ? "FALSE" : $"({c.Sql} IS NOT NULL AND {c.Sql} = {p})";
                }
                case (Colonne x, Colonne y):
                    return x.Famille == y.Famille
                        ? $"({x.Sql} IS NOT DISTINCT FROM {y.Sql})"
                        : $"({x.Sql} IS NULL AND {y.Sql} IS NULL)";
                default:
                    throw new InvalidOperationException();
            }
        }

        private static readonly HashSet<Famille> Ordonnees = [Famille.Texte, Famille.Nombre, Famille.Date, Famille.Instant, Famille.Heure];

        private string Comparaison(string op, Operande a, Operande b)
        {
            string gauche, droite;
            Famille famille;
            switch (a, b)
            {
                case (Constante x, Constante y):
                {
                    var c = Evaluateur.Comparer(x.Valeur, y.Valeur, Fuseau);
                    var ok = c is not null && op switch { "<" => c < 0, "<=" => c <= 0, ">" => c > 0, _ => c >= 0 };
                    return ok ? "TRUE" : "FALSE";
                }
                case (Colonne c, Constante x):
                {
                    var p = x.Valeur is null || !Ordonnees.Contains(c.Famille) ? null : Parametre(c.Famille, x.Valeur, pourEgalite: false);
                    if (p is null) return "FALSE";
                    (gauche, droite, famille) = (c.Sql, p, c.Famille);
                    break;
                }
                case (Constante x, Colonne c):
                {
                    var p = x.Valeur is null || !Ordonnees.Contains(c.Famille) ? null : Parametre(c.Famille, x.Valeur, pourEgalite: false);
                    if (p is null) return "FALSE";
                    (gauche, droite, famille) = (p, c.Sql, c.Famille);
                    break;
                }
                case (Colonne x, Colonne y):
                    if (x.Famille != y.Famille || !Ordonnees.Contains(x.Famille)) return "FALSE";
                    (gauche, droite, famille) = (x.Sql, y.Sql, x.Famille);
                    break;
                default:
                    throw new InvalidOperationException();
            }
            if (famille == Famille.Texte) (gauche, droite) = ($"({gauche} COLLATE \"C\")", $"({droite} COLLATE \"C\")");
            return $"COALESCE({gauche} {op} {droite}, FALSE)";
        }

        private string Appartenance(JsonNode? element, JsonNode? ensemble, Portee portee)
        {
            var aiguille = Operande(element, portee);
            if (ensemble is JsonArray liste)
            {
                if (liste.Count == 0) return "FALSE";
                return "(" + string.Join(" OR ", liste.Select(e => Egalite(aiguille, Operande(e, portee)))) + ")";
            }
            var botte = Operande(ensemble, portee);
            switch (aiguille, botte)
            {
                case (_, Constante { Valeur: IReadOnlyList<object?> valeurs }):
                    if (valeurs.Count == 0) return "FALSE";
                    return "(" + string.Join(" OR ", valeurs.Select(v => Egalite(aiguille, new Constante(v)))) + ")";
                case (Constante { Valeur: string morceau }, Colonne { Famille: Famille.Texte } c):
                    return $"COALESCE(strpos(lower({c.Sql}), lower({requete.Parametre(morceau, NpgsqlDbType.Text)})) > 0, FALSE)";
                case (Colonne { Famille: Famille.Texte } c, Constante { Valeur: string texte }):
                    return $"COALESCE(strpos(lower({requete.Parametre(texte, NpgsqlDbType.Text)}), lower({c.Sql})) > 0, FALSE)";
                case (Constante, Colonne):
                case (Colonne, Constante):
                    return "FALSE"; // pas de sous-chaîne hors des textes, pas de conversion
                default:
                    throw new ErreurFiltre("« in » entre deux valeurs de l'enregistrement n'est pas traduisible en requête");
            }
        }

        private static string Verite(Operande operande) => operande switch
        {
            Constante c => Evaluateur.Verite(c.Valeur) ? "TRUE" : "FALSE",
            Colonne { Famille: Famille.Texte } c => $"({c.Sql} IS NOT NULL AND {c.Sql} <> '')",
            Colonne { Famille: Famille.Nombre } c => $"({c.Sql} IS NOT NULL AND {c.Sql} <> 0)",
            Colonne { Famille: Famille.Booleen } c => $"({c.Sql} IS TRUE)",
            Colonne c => $"({c.Sql} IS NOT NULL)",
            _ => throw new InvalidOperationException(),
        };

        /// <summary>
        /// Paramètre lié d'une constante comparée à une colonne de <paramref name="famille"/>, ou <c>null</c>
        /// si la constante n'est pas de cette nature (aucune conversion : la comparaison est alors fausse).
        /// </summary>
        private string? Parametre(Famille famille, object valeur, bool pourEgalite)
        {
            switch (famille)
            {
                case Famille.Nombre when valeur is decimal d:
                    return requete.Parametre(d, NpgsqlDbType.Numeric);
                case Famille.Texte when valeur is string s:
                    return requete.Parametre(s, NpgsqlDbType.Text);
                case Famille.Booleen when valeur is bool b && pourEgalite:
                    return requete.Parametre(b, NpgsqlDbType.Boolean);
                case Famille.Date when valeur is string s && Temps.LireDate(s) is { } date:
                    return requete.Parametre(date.ToDateOnly(), NpgsqlDbType.Date);
                case Famille.Instant when valeur is string s && Temps.NatureDe(s) == Nature.Instant && Temps.LireInstant(s, Fuseau) is { } instant:
                    return requete.Parametre(instant.ToDateTimeUtc(), NpgsqlDbType.TimestampTz);
                case Famille.Heure when valeur is string s && Temps.LireHeure(s) is { } heure:
                    return requete.Parametre(heure.ToTimeOnly(), NpgsqlDbType.Time);
                case Famille.Identifiant or Famille.Fichier when pourEgalite:
                {
                    var id = valeur switch
                    {
                        string s => s,
                        IReadOnlyDictionary<string, object?> o when o.TryGetValue("id", out var v) && v is string s => s,
                        _ => null,
                    };
                    // Un texte qui n'est pas un UUID ne désigne aucun enregistrement : l'égalité est fausse.
                    return id is not null && IdentifiantRecu.Lire(id, out var guid) ? requete.Parametre(guid, NpgsqlDbType.Uuid) : null;
                }
                default:
                    return null;
            }
        }

        // ------------------------------------------------ évaluation avant la requête

        private object? Evaluer(JsonNode? expression, Portee portee)
        {
            try
            {
                return Evaluateur.EvaluerControlee(expression, new Expressions.Portee(null, portee.ValeursConstantes()), t.contexte);
            }
            catch (ErreurEvaluation e)
            {
                throw new ErreurFiltre($"évaluation avant la requête impossible : {e.Message}");
            }
        }

        /// <summary>L'expression lit-elle l'enregistrement (variable hors paramètres constants, règle) ?</summary>
        private static bool LitEnregistrement(JsonNode? expression, Portee portee)
        {
            switch (expression)
            {
                case JsonArray liste:
                    return liste.Any(e => LitEnregistrement(e, portee));
                case JsonObject { Count: 1 } objet:
                {
                    var (op, argument) = objet.First();
                    if (op == "rule") return true;
                    if (op == "var")
                    {
                        var arguments = argument is JsonArray a ? a.ToList() : [argument];
                        var nom = arguments.Count == 0 || arguments[0] is null ? "" : Valeurs.DepuisJson(arguments[0])?.ToString() ?? "";
                        if (nom.Length == 0) return true;
                        if (portee.EstParametre(nom.Split('.')[0], out var p)) return p is Colonne;
                        return true;
                    }
                    if (Operateurs.DeListe.Contains(op))
                    {
                        // Le corps d'un opérateur de liste lit l'élément, pas l'enregistrement.
                        var args = Operateurs.Arguments(op, argument);
                        return args.Count > 0 && LitEnregistrement(args[0], portee)
                               || args.Skip(1).Any(x => ReferenceParametreColonne(x, portee));
                    }
                    return Operateurs.Arguments(op, argument).Any(x => LitEnregistrement(x, portee));
                }
                default:
                    return false;
            }
        }

        private static bool ReferenceParametreColonne(JsonNode? expression, Portee portee) => expression switch
        {
            JsonArray l => l.Any(e => ReferenceParametreColonne(e, portee)),
            JsonObject { Count: 1 } o when o.First().Key == "rule" => true,
            JsonObject { Count: 1 } o when o.First().Key == "var" =>
                Valeurs.DepuisJson(o.First().Value is JsonArray a ? a.FirstOrDefault() : o.First().Value) is string n
                && portee.EstParametre(n.Split('.')[0], out var p) && p is Colonne,
            JsonObject { Count: 1 } o => Operateurs.Arguments(o.First().Key, o.First().Value).Any(e => ReferenceParametreColonne(e, portee)),
            _ => false,
        };
    }
}
