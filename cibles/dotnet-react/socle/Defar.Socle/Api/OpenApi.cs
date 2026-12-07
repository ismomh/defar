using System.Reflection;
using System.Text.Json.Nodes;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;

namespace Defar.Socle.Api;

/// <summary>
/// Document OpenAPI 3.1 de l'application <b>vu par l'utilisateur courant</b> (contrat d'API, « Document
/// OpenAPI »), produit depuis le modèle et non depuis des types : il se déduit de ce que sert
/// <c>/api/meta/app</c> à la session (<see cref="Meta.EntitesServies"/>) et des API déclarées des fonctionnalités
/// qui lui sont ouvertes. Les parties communes (chemins de l'application, objets <c>Probleme</c>, <c>Lien</c>…)
/// sont dans la ressource <c>OpenApiCommun.json</c>.
/// </summary>
public sealed class OpenApi(MoteurDonnees moteur, Meta meta)
{
    private static readonly Lazy<JsonObject> Commun = new(() =>
    {
        using var flux = Assembly.GetExecutingAssembly().GetManifestResourceStream("Defar.Socle.Api.OpenApiCommun.json")
                         ?? throw new InvalidOperationException("ressource OpenApiCommun.json absente");
        return JsonNode.Parse(flux)!.AsObject();
    });

    private ModeleResolu Modele => moteur.Modele;

    private const string ParametreId = "#/components/parameters/id";
    private const string ReponseProbleme = "#/components/responses/Probleme";

    private static JsonObject Ref(string cible) => new() { ["$ref"] = cible };
    private static JsonObject Schema(string nom) => Ref($"#/components/schemas/{nom}");
    private static JsonArray Tableau(params JsonNode?[] elements) => new(elements);
    private static JsonArray Textes(IEnumerable<string> textes) => new(textes.Select(t => (JsonNode?)JsonValue.Create(t)).ToArray());

    private static JsonObject Contenu(JsonNode schema, string type = "application/json") => new() { [type] = new JsonObject { ["schema"] = schema } };

    private static JsonObject Reponses(string statut, string description, JsonNode? schema)
    {
        var r = new JsonObject { ["description"] = description };
        if (schema is not null) r["content"] = Contenu(schema);
        return new JsonObject { [statut] = r, ["default"] = Ref(ReponseProbleme) };
    }

    private static JsonObject Operation(string id, string resume, string tag) => new()
    {
        ["operationId"] = id, ["summary"] = resume, ["tags"] = Tableau(tag),
    };

    private static JsonArray ParametresDeListe() => Tableau(
        Ref("#/components/parameters/page"), Ref("#/components/parameters/size"), Ref("#/components/parameters/sort"),
        Ref("#/components/parameters/q"), Ref("#/components/parameters/filter"), Ref("#/components/parameters/fields"),
        Ref("#/components/parameters/screen"));

    private static JsonObject Page(JsonNode schemaElement) => new()
    {
        ["type"] = "object",
        ["required"] = Tableau("items", "page", "size", "total"),
        ["properties"] = new JsonObject
        {
            ["items"] = new JsonObject { ["type"] = "array", ["items"] = schemaElement },
            ["page"] = new JsonObject { ["type"] = "integer" },
            ["size"] = new JsonObject { ["type"] = "integer" },
            ["total"] = new JsonObject { ["type"] = "integer" },
        },
    };

    private static string NomSchema(Entite e) => $"{e.Module}.{e.Name}";

    /// <summary>Le document pour la session ; <paramref name="essai"/> : authentification HTTP Basic déclarée, sinon jeton porteur.</summary>
    public JsonObject Document(Session session, bool essai)
    {
        var commun = Commun.Value;
        var servies = meta.EntitesServies(session);
        var parReference = servies.ToDictionary(s => s.Entite.Reference, StringComparer.Ordinal);
        var fonctionnalites = Droits.Fonctionnalites(Modele, session);

        var tags = new JsonArray { new JsonObject { ["name"] = "application" } };
        foreach (var m in Modele.Modules.Values) tags.Add(new JsonObject { ["name"] = m.Name, ["description"] = m.Label });

        var chemins = (JsonObject)commun["paths"]!.DeepClone();
        var schemas = (JsonObject)commun["schemas"]!.DeepClone();

        // Entités servies (hors lignes de composition, qui ne se lisent qu'à travers leur parent).
        foreach (var s in servies.Where(s => s.CompositionDe is null)) Chemins(session, s, parReference, chemins);

        // API déclarées des fonctionnalités ouvertes.
        foreach (var f in Modele.Fonctionnalites.Values.Where(f => fonctionnalites.Contains(f.Reference)))
            foreach (var api in f.Api) CheminApi(api, parReference, chemins);

        // Validation d'une étape de chaque assistant servi (contrat d'API, « Validation d'une étape »).
        foreach (var ecran in Modele.Ecrans.Values.Where(x => fonctionnalites.Contains(x.Feature)))
            CheminAssistant(session, ecran, parReference, chemins);

        // Schémas : enregistrement lu et écriture, entités servies puis lignes de composition.
        foreach (var s in servies.Where(s => s.CompositionDe is null).Concat(servies.Where(s => s.CompositionDe is not null)))
        {
            schemas[NomSchema(s.Entite)] = SchemaLecture(s, parReference);
            schemas[$"{NomSchema(s.Entite)}.ecriture"] = SchemaEcriture(s, parReference);
        }

        var schemesSecurite = essai
            ? (JsonObject)commun["securitySchemes"]!.DeepClone()
            : new JsonObject
            {
                ["bearer"] = new JsonObject
                {
                    ["type"] = "http", ["scheme"] = "bearer", ["bearerFormat"] = "JWT",
                    ["description"] = "Jeton porteur OIDC de l'émetteur configuré",
                },
            };

        var info = new JsonObject { ["title"] = Modele.App.Label };
        if (Modele.App.Version is not null) info["version"] = Modele.App.Version;
        else info["version"] = "0.0.0";
        return new JsonObject
        {
            ["openapi"] = commun["openapi"]!.DeepClone(),
            ["info"] = info,
            ["tags"] = tags,
            ["security"] = Tableau(new JsonObject { [essai ? "essai" : "bearer"] = new JsonArray() }),
            ["paths"] = chemins,
            ["components"] = new JsonObject
            {
                ["schemas"] = schemas,
                ["parameters"] = commun["parameters"]!.DeepClone(),
                ["responses"] = commun["responses"]!.DeepClone(),
                ["securitySchemes"] = schemesSecurite,
            },
        };
    }

    // ------------------------------------------------------------------ chemins d'une entité

    private void Chemins(Session session, EntiteServie s, IReadOnlyDictionary<string, EntiteServie> servies, JsonObject chemins)
    {
        var e = s.Entite;
        var nom = NomSchema(e);
        var pluriel = e.Label.Plural;
        var tag = e.Module;
        var racine = $"/api/data/{e.Module}/{e.Name}";

        var liste = new JsonObject
        {
            ["get"] = With(Operation($"lister.{nom}", $"Liste : {pluriel}", tag), o =>
            {
                o["parameters"] = ParametresDeListe();
                o["responses"] = Reponses("200", "Liste paginée", Page(Schema(nom)));
            }),
        };
        // Création suivie d'une transition (contrat d'API, « Création suivie d'une transition ») : paramètre
        // transition, énumération des transitions des workflows de l'entité, sur la création et sa validation.
        var transitions = Modele.Workflows.Where(w => w.Entity == e.Reference).SelectMany(w => w.Transitions).Select(t => t.Id).ToList();
        JsonArray? ParametreTransition() => transitions.Count == 0 ? null : Tableau(new JsonObject
        {
            ["name"] = "transition", ["in"] = "query",
            ["schema"] = new JsonObject { ["type"] = "string", ["enum"] = Textes(transitions) },
            ["description"] = "Transition déclenchée sur l'enregistrement créé, dans la même transaction (création seulement)",
        });
        if (s.Creer)
            liste["post"] = With(Operation($"creer.{nom}", $"Création : {pluriel}", tag), o =>
            {
                if (ParametreTransition() is { } parametres) o["parameters"] = parametres;
                o["requestBody"] = new JsonObject { ["required"] = true, ["content"] = Contenu(Schema($"{nom}.ecriture")) };
                o["responses"] = transitions.Count == 0
                    ? Reponses("201", "Enregistrement créé", Schema(nom))
                    : Reponses("201", "Enregistrement créé, ou { id } s'il n'est plus visible après la transition", EnregistrementOuId(nom));
            });
        chemins[racine] = liste;

        if (s.Creer)
            chemins[$"{racine}/defaults"] = new JsonObject
            {
                ["get"] = With(Operation($"defauts.{nom}", $"Valeurs par défaut : {pluriel}", tag),
                    o => o["responses"] = Reponses("200", "Valeurs par défaut (sans id) et permissions d'un enregistrement neuf", new JsonObject
                    {
                        ["type"] = "object", ["required"] = Tableau("_allowed"),
                        ["properties"] = new JsonObject { ["_allowed"] = Schema("PermissionsCreation") },
                    })),
            };
        if (s.Creer || s.Modifier)
            chemins[$"{racine}/validate"] = new JsonObject
            {
                ["post"] = With(Operation($"valider.{nom}", $"Validation sans enregistrement : {pluriel}", tag), o =>
                {
                    if (ParametreTransition() is { } parametres) o["parameters"] = parametres;
                    o["requestBody"] = new JsonObject { ["required"] = true, ["content"] = Contenu(Schema($"{nom}.ecriture")) };
                    o["responses"] = Reponses("200", "Erreurs de validation", Schema("Erreurs"));
                }),
            };
        chemins[$"{racine}/aggregate"] = new JsonObject { ["get"] = Agregat(session, s, nom, pluriel, tag) };

        var unique = new JsonObject
        {
            ["parameters"] = Tableau(Ref(ParametreId)),
            ["get"] = With(Operation($"lire.{nom}", $"Lecture : {pluriel}", tag),
                o => o["responses"] = Reponses("200", "Enregistrement", Schema(nom))),
        };
        if (s.Modifier)
            unique["patch"] = With(Operation($"modifier.{nom}", $"Modification : {pluriel}", tag), o =>
            {
                o["requestBody"] = new JsonObject { ["required"] = true, ["content"] = Contenu(Schema($"{nom}.ecriture")) };
                o["responses"] = Reponses("200", "Enregistrement modifié", Schema(nom));
            });
        if (s.Supprimer)
            unique["delete"] = With(Operation($"supprimer.{nom}", $"Suppression : {pluriel}", tag),
                o => o["responses"] = Reponses("204", "Supprimé", null));
        chemins[$"{racine}/{{id}}"] = unique;

        // Listes liées : oneToMany sans composition et manyToMany, vers une entité servie.
        foreach (var (m, _) in s.Membres)
        {
            if (m is not Relation r || !(r.Cardinalite == "manyToMany" || (r.Cardinalite == "oneToMany" && !r.Composition))) continue;
            if (!servies.TryGetValue(r.Target, out var cible) || cible.CompositionDe is not null) continue;
            chemins[$"{racine}/{{id}}/{r.Name}"] = new JsonObject
            {
                ["parameters"] = Tableau(Ref(ParametreId)),
                ["get"] = With(Operation($"lies.{nom}.{r.Name}", $"{r.Label} (enregistrements liés)", tag), o =>
                {
                    o["parameters"] = ParametresDeListe();
                    o["responses"] = Reponses("200", "Liste paginée", Page(Schema(NomSchema(cible.Entite))));
                }),
            };
        }

        // Transitions des workflows de l'entité, et leur validation à blanc.
        foreach (var w in Modele.Workflows.Where(w => w.Entity == e.Reference))
            foreach (var t in w.Transitions)
            {
                chemins[$"{racine}/{{id}}/transitions/{t.Id}"] = new JsonObject
                {
                    ["parameters"] = Tableau(Ref(ParametreId)),
                    ["post"] = With(Operation($"transition.{nom}.{t.Id}", $"Transition : {t.Label}", tag), o =>
                    {
                        o["requestBody"] = new JsonObject { ["content"] = Contenu(Schema("CorpsTransition")) };
                        o["responses"] = Reponses("200", "L'enregistrement, ou { id } s'il n'est plus visible", EnregistrementOuId(nom));
                    }),
                };
                chemins[$"{racine}/{{id}}/transitions/{t.Id}/validate"] = new JsonObject
                {
                    ["parameters"] = Tableau(Ref(ParametreId)),
                    ["post"] = With(Operation($"validerTransition.{nom}.{t.Id}", $"Validation à blanc : {t.Label}", tag), o =>
                    {
                        o["requestBody"] = new JsonObject { ["content"] = Contenu(Schema("CorpsTransition")) };
                        o["responses"] = Reponses("200", "Erreurs de validation", Schema("Erreurs"));
                    }),
                };
            }
    }

    /// <summary>L'enregistrement lu, ou <c>{ id }</c> s'il n'est plus visible (après une transition).</summary>
    private static JsonObject EnregistrementOuId(string nom) => new()
    {
        ["anyOf"] = Tableau(Schema(nom), new JsonObject
        {
            ["type"] = "object", ["required"] = Tableau("id"),
            ["properties"] = new JsonObject { ["id"] = new JsonObject { ["type"] = "string" } },
        }),
    };

    /// <summary>
    /// <c>…/aggregate</c> : les colonnes admises pour l'entité et la session sont énumérées dans la description des
    /// paramètres (membres directs lisibles partout ; nombres pour <c>sum</c>, <c>avg</c>, <c>min</c>, <c>max</c> ;
    /// dates et heures pour <c>min</c>, <c>max</c>).
    /// </summary>
    private JsonObject Agregat(Session session, EntiteServie s, string nom, string pluriel, string tag)
    {
        // Comme la référence : membres servis à la session (accès au moins en lecture), calculés compris.
        var groupes = new List<string>();
        var nombres = new List<string>();
        var dates = new List<string>();
        foreach (var (m, _) in s.Membres)
        {
            switch (m)
            {
                case Relation r:
                    if (r.VersUn) groupes.Add(r.Name);
                    continue;
                case Attribut { Type: "date" } a:
                    groupes.Add($"{a.Name} (day:, month:, year:)");
                    break;
                case Attribut { Type: "datetime" } a:
                    groupes.Add($"day:{a.Name}, month:{a.Name}, year:{a.Name}");
                    break;
                case Attribut { Type: "text", Options.Multiline: true }:
                    break;
                case Attribut { Type: "text" or "integer" or "enum" or "boolean" or "email" } a:
                    groupes.Add(a.Name);
                    break;
            }
            if (m is Attribut { Type: "integer" or "decimal" or "amount" } n) nombres.Add(n.Name);
            if (m is Attribut { Type: "date" or "datetime" or "time" } d) dates.Add(d.Name);
        }
        static string Ou(List<string> l) => l.Count == 0 ? "aucun" : string.Join(", ", l);
        return With(Operation($"agreger.{nom}", $"Agrégat : {pluriel}", tag), o =>
        {
            o["parameters"] = Tableau(
                new JsonObject
                {
                    ["name"] = "group", ["in"] = "query", ["schema"] = new JsonObject { ["type"] = "string" },
                    ["description"] = "Regroupements séparés par des virgules (0 à 2) : un chemin, ou day:, month:, year: devant une date. " +
                                      $"Membres directs admis : {Ou(groupes)}.",
                },
                new JsonObject
                {
                    ["name"] = "measure", ["in"] = "query", ["required"] = true, ["schema"] = new JsonObject { ["type"] = "string" },
                    ["description"] = "Mesures séparées par des virgules (1 à 8) : count, ou countDistinct:, sum:, avg:, min:, max: devant un chemin. " +
                                      $"Nombres (sum, avg, min, max) : {Ou(nombres)} ; dates et heures (min, max) : {Ou(dates)}.",
                },
                Ref("#/components/parameters/filter"),
                new JsonObject
                {
                    ["name"] = "sort", ["in"] = "query", ["schema"] = new JsonObject { ["type"] = "string" },
                    ["description"] = "Colonnes de group ou de measure séparées par des virgules, - devant pour décroissant (défaut : les regroupements)",
                },
                new JsonObject
                {
                    ["name"] = "limit", ["in"] = "query",
                    ["schema"] = new JsonObject { ["type"] = "integer", ["minimum"] = 1, ["maximum"] = 500, ["default"] = 500 },
                    ["description"] = "Nombre de groupes rendus, après le tri",
                });
            o["responses"] = Reponses("200", "Groupes et mesures", Schema("Agregat"));
        });
    }

    // ------------------------------------------------------------------ assistants

    /// <summary>
    /// <c>POST /api/screens/{module}/{écran}/validate</c> d'un écran qui porte un <c>wizard</c> dans le contenu servi :
    /// opération <c>validerEtape.&lt;module&gt;.&lt;écran&gt;</c>, paramètre <c>step</c> de 1 au nombre d'étapes, corps
    /// d'écriture de l'entité de l'écran, réponse <c>ErreursEtape</c>.
    /// </summary>
    private void CheminAssistant(Session session, Ecran ecran, IReadOnlyDictionary<string, EntiteServie> servies, JsonObject chemins)
    {
        if (ecran.Entity is null || ecran.Template != "wizard" || !servies.ContainsKey(ecran.Entity)) return;
        if (MoteurDonnees.EtapesDeLAssistant(session, ecran) is not { } etapes) return;
        var deuxPoints = ecran.Reference.IndexOf(':');
        var module = ecran.Reference[..deuxPoints];
        var court = ecran.Reference[(deuxPoints + 1)..];
        var nom = NomSchema(Modele.Entite(ecran.Entity));
        chemins[$"/api/screens/{module}/{court}/validate"] = new JsonObject
        {
            ["post"] = With(Operation($"validerEtape.{module}.{court}", $"Validation d'une étape : {ecran.Title ?? ecran.Reference}", module), o =>
            {
                o["parameters"] = Tableau(new JsonObject
                {
                    ["name"] = "step", ["in"] = "query", ["required"] = true,
                    ["schema"] = new JsonObject { ["type"] = "integer", ["minimum"] = 1, ["maximum"] = etapes.Nombre },
                    ["description"] = "Numéro de l'étape, à partir de 1 (étapes masquées comprises)",
                });
                o["requestBody"] = new JsonObject { ["required"] = true, ["content"] = Contenu(Schema($"{nom}.ecriture")) };
                o["responses"] = Reponses("200", "Erreurs jugeables à cette étape, chacune avec son étape", Schema("ErreursEtape"));
            }),
        };
    }

    // ------------------------------------------------------------------ API déclarées

    private void CheminApi(OperationApi api, IReadOnlyDictionary<string, EntiteServie> servies, JsonObject chemins)
    {
        var deuxPoints = api.Id.IndexOf(':');
        var module = api.Id[..deuxPoints];
        var court = api.Id[(deuxPoints + 1)..];
        var version = api.Source["version"] is JsonValue v ? v.ToJsonString() : "1";
        var racine = api.Visibility == "external" ? $"/api/external/v{version}/{module}/{court}" : $"/api/services/{module}/{court}";
        var resume = api.Label ?? api.Id;
        var op = Operation($"api.{module}.{court}", resume, module);
        EntiteServie? cible = api.Entity is not null && servies.TryGetValue(api.Entity, out var c) ? c : null;
        var nom = api.Entity is null ? null : NomSchema(Modele.Entite(api.Entity));
        var avecId = false;
        string methode;
        switch (api.Operation)
        {
            case "list":
                methode = "get";
                op["parameters"] = ParametresDeListe();
                op["responses"] = Reponses("200", "Liste paginée", Page(Schema(nom!)));
                break;
            case "read":
                methode = "get";
                avecId = true;
                op["responses"] = Reponses("200", "Enregistrement", Schema(nom!));
                break;
            case "create":
                methode = "post";
                op["requestBody"] = new JsonObject { ["required"] = true, ["content"] = Contenu(Schema($"{nom}.ecriture")) };
                op["responses"] = Reponses("201", "Enregistrement créé", Schema(nom!));
                break;
            case "update":
                methode = "patch";
                avecId = true;
                op["requestBody"] = new JsonObject { ["required"] = true, ["content"] = Contenu(Schema($"{nom}.ecriture")) };
                op["responses"] = Reponses("200", "Enregistrement modifié", Schema(nom!));
                break;
            case "delete":
                methode = "delete";
                avecId = true;
                op["responses"] = Reponses("204", "Supprimé", null);
                break;
            case "transition":
                methode = "post";
                avecId = true;
                op["requestBody"] = new JsonObject { ["content"] = Contenu(Schema("CorpsTransition")) };
                op["responses"] = Reponses("200", "Enregistrement", Schema(nom!));
                break;
            default: // custom
                methode = "post";
                op["requestBody"] = new JsonObject { ["content"] = Contenu(new JsonObject { ["type"] = "object" }) };
                op["responses"] = Reponses("200", "Résultat", new JsonObject());
                break;
        }
        if (api.Source["description"] is JsonValue d) op["description"] = d.GetValue<string>();
        if (api.Source["fields"] is JsonArray champs && cible is not null)
        {
            var visibles = cible.Membres.Select(x => x.Membre.Name).ToHashSet(StringComparer.Ordinal);
            op["x-defar-fields"] = Textes(champs.Select(x => x!.GetValue<string>()).Where(visibles.Contains));
        }
        var chemin = new JsonObject();
        if (avecId)
        {
            chemin["parameters"] = Tableau(Ref("#/components/parameters/recordId"));
            racine += "/{recordId}";
        }
        chemin[methode] = op;
        chemins[racine] = chemin;
    }

    // ------------------------------------------------------------------ schémas

    private JsonObject SchemaLecture(EntiteServie s, IReadOnlyDictionary<string, EntiteServie> servies)
    {
        var e = s.Entite;
        var o = new JsonObject { ["type"] = "object", ["title"] = e.Label.Singular };
        if (e.Description is not null) o["description"] = e.Description;
        o["required"] = Tableau("id", "_display");
        var proprietes = new JsonObject
        {
            ["id"] = new JsonObject { ["type"] = "string" },
            ["_display"] = new JsonObject { ["type"] = "string" },
        };
        if (e.Behaviors.OptimisticLock) proprietes["_version"] = new JsonObject { ["type"] = "integer" };
        if (e.Behaviors.Audit) proprietes["_audit"] = Schema("Audit");
        if (s.CompositionDe is null)
        {
            proprietes["_allowed"] = Schema("Permissions");
            proprietes["_approval"] = new JsonObject { ["anyOf"] = Tableau(Schema("Approbation"), new JsonObject { ["type"] = "null" }) };
        }
        foreach (var (m, acces) in s.Membres)
        {
            if (!MoteurDonnees.EstServi(e, m)) continue;
            var p = SchemaMembre(m, ecriture: false, servies);
            if (acces != "write") p["readOnly"] = true;
            proprietes[m.Name] = p;
        }
        o["properties"] = proprietes;
        return o;
    }

    private JsonObject SchemaEcriture(EntiteServie s, IReadOnlyDictionary<string, EntiteServie> servies)
    {
        var e = s.Entite;
        var proprietes = new JsonObject();
        // Une ligne de composition se désigne par son id quand on la modifie avec son parent.
        if (s.CompositionDe is not null) proprietes["id"] = new JsonObject { ["type"] = "string" };
        else if (e.Behaviors.OptimisticLock) proprietes["_version"] = new JsonObject { ["type"] = "integer" };
        foreach (var (m, acces) in s.Membres)
        {
            if (acces != "write" || !MoteurDonnees.EstServi(e, m)) continue;
            proprietes[m.Name] = SchemaMembre(m, ecriture: true, servies);
        }
        return new JsonObject
        {
            ["type"] = "object",
            ["title"] = $"{e.Label.Singular} (écriture)",
            ["properties"] = proprietes,
            ["patternProperties"] = new JsonObject { ["^_"] = new JsonObject() },
            ["additionalProperties"] = false,
        };
    }

    private static JsonObject NulOu(JsonNode schema) => new() { ["anyOf"] = Tableau(schema, new JsonObject { ["type"] = "null" }) };

    private JsonObject SchemaMembre(Membre m, bool ecriture, IReadOnlyDictionary<string, EntiteServie> servies)
    {
        JsonObject p;
        switch (m)
        {
            case Relation { Composition: true } r:
                p = new JsonObject { ["type"] = "array", ["items"] = Schema(NomSchema(Modele.Entite(r.Target)) + (ecriture ? ".ecriture" : "")) };
                break;
            case Relation { VersUn: true }:
                p = NulOu(Schema(ecriture ? "LienEcrit" : "Lien"));
                break;
            case Relation:
                p = new JsonObject { ["type"] = "array", ["items"] = Schema(ecriture ? "LienEcrit" : "Lien") };
                break;
            case Attribut { Type: "file" or "image" }:
                p = NulOu(Schema(ecriture ? "LienEcrit" : "Fichier"));
                break;
            case Attribut a:
                p = SchemaAttribut(a);
                break;
            default:
                throw new InvalidOperationException($"membre inattendu : {m.Name}");
        }
        p["title"] = m.Label;
        if (m.Description is not null) p["description"] = m.Description;
        return p;
    }

    private JsonObject SchemaAttribut(Attribut a)
    {
        var type = a.Type switch
        {
            "integer" => "integer",
            "decimal" or "amount" => "number",
            "boolean" => "boolean",
            _ => "string",
        };
        var p = new JsonObject { ["type"] = Tableau(type, "null") };
        switch (a.Type)
        {
            case "date": p["format"] = "date"; break;
            case "datetime": p["format"] = "date-time"; break;
            case "time": p["format"] = "time"; break;
            case "email": p["format"] = "email"; break;
            case "url": p["format"] = "uri"; break;
        }
        var o = a.Options;
        if (o.MaxLength is { } ml) p["maxLength"] = ml;
        if (o.Pattern is not null) p["pattern"] = $"^(?:{o.Pattern})$";
        if (type is "integer" or "number")
        {
            if (o.Min is JsonValue min && min.TryGetValue<decimal>(out _)) p["minimum"] = min.DeepClone();
            if (o.Max is JsonValue max && max.TryGetValue<decimal>(out _)) p["maximum"] = max.DeepClone();
        }
        if (a.Type == "enum" && a.Enum is not null && Modele.Enums.TryGetValue(a.Enum, out var en))
        {
            var codes = new JsonArray();
            foreach (var v in en.Values) codes.Add(v.Code);
            codes.Add(null);
            p["enum"] = codes;
        }
        return p;
    }

    private static JsonObject With(JsonObject o, Action<JsonObject> remplir)
    {
        remplir(o);
        return o;
    }
}
