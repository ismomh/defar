using System.Text.Json.Nodes;
using Defar.Socle.Modele;

namespace Defar.Socle.Tests;

/// <summary>
/// Modèle des cas de filtres : le bloc JSON (au format de domain.json) de la section « Modèle des cas » de
/// tests/vecteurs/README.md, lu sur place et résolu à la main en defar-modele/1 (module <c>essai</c>, tous
/// les comportements par défaut, entité des utilisateurs <c>essai:Agent</c>).
/// </summary>
public static class ModeleDesVecteurs
{
    public const string Module = "essai";

    public static readonly Lazy<ModeleResolu> Modele = new(Construire);

    private static ModeleResolu Construire()
    {
        var readme = File.ReadAllText(Depot.Chemin("tests", "vecteurs", "README.md"));
        var section = readme.IndexOf("### Modèle des cas", StringComparison.Ordinal);
        var debut = readme.IndexOf("```json", section, StringComparison.Ordinal) + "```json".Length;
        var fin = readme.IndexOf("```", debut, StringComparison.Ordinal);
        var domaine = JsonNode.Parse(readme[debut..fin])!.AsObject();

        string Q(string nom) => $"{Module}:{nom}";
        var enums = new JsonObject();
        foreach (var (nom, e) in domaine["enums"]!.AsObject())
            enums[Q(nom)] = new JsonObject
            {
                ["label"] = nom,
                ["values"] = new JsonArray(e!["values"]!.AsArray().Select(v => (JsonNode)new JsonObject
                    { ["code"] = v!["code"]!.DeepClone(), ["label"] = v["code"]!.DeepClone() }).ToArray()),
            };

        var entites = new JsonObject();
        foreach (var (nom, e) in domaine["entities"]!.AsObject())
        {
            var membres = new JsonObject();
            foreach (var (attribut, a) in e!["attributes"]?.AsObject() ?? [])
            {
                var type = a!["type"]!.GetValue<string>();
                membres[attribut] = type == "reference"
                    ? new JsonObject { ["kind"] = "relation", ["relation"] = "manyToOne", ["target"] = Q(a["reference"]!.GetValue<string>()),
                        ["reference"] = true, ["name"] = attribut, ["label"] = attribut }
                    : new JsonObject { ["kind"] = "attribute", ["type"] = type, ["name"] = attribut, ["label"] = attribut };
                if (type == "enum") membres[attribut]!["enum"] = Q(a["enum"]!.GetValue<string>());
            }
            foreach (var (relation, r) in e["relations"]?.AsObject() ?? [])
                membres[relation] = new JsonObject { ["kind"] = "relation", ["relation"] = r!["kind"]!.DeepClone(),
                    ["target"] = Q(r["target"]!.GetValue<string>()), ["name"] = relation, ["label"] = relation };
            entites[Q(nom)] = new JsonObject
            {
                ["module"] = Module, ["name"] = nom, ["label"] = new JsonObject { ["singular"] = nom, ["plural"] = nom + "s" },
                ["display"] = null, ["key"] = null, ["referenceList"] = false,
                ["behaviors"] = new JsonObject { ["audit"] = true, ["softDelete"] = true, ["optimisticLock"] = true, ["history"] = false },
                ["members"] = membres, ["constraints"] = new JsonArray(), ["validations"] = new JsonArray(), ["workflows"] = new JsonArray(),
            };
        }

        var modele = new JsonObject
        {
            ["format"] = "defar-modele/1",
            ["app"] = new JsonObject
            {
                ["name"] = "vecteurs", ["label"] = "Vecteurs de filtres", ["version"] = "1.0.0",
                ["locale"] = new JsonObject { ["language"] = "fr", ["timezone"] = "UTC" }, ["designSystem"] = new JsonObject(),
                ["auth"] = new JsonObject { ["provider"] = null, ["user"] = new JsonObject { ["entity"] = Q("Agent"), ["login"] = "nomComplet" } },
            },
            ["modules"] = new JsonObject { [Module] = new JsonObject { ["name"] = Module, ["label"] = Module, ["version"] = "1.0.0", ["origin"] = "local" } },
            ["roles"] = new JsonObject(), ["menu"] = new JsonArray(), ["enums"] = enums, ["entities"] = entites,
            ["rules"] = new JsonObject(), ["moduleRoles"] = new JsonObject(), ["features"] = new JsonObject(), ["screens"] = new JsonObject(),
            ["workflows"] = new JsonArray(), ["events"] = new JsonObject(), ["subscriptions"] = new JsonArray(),
            ["notifications"] = new JsonObject(), ["elements"] = new JsonArray(), ["seed"] = new JsonArray(), ["toImplement"] = new JsonArray(),
        };
        var charge = ChargeurModele.ChargerAvecControle(modele);
        if (charge.ProprietesNonDecrites.Count > 0)
            throw new InvalidOperationException("modèle des vecteurs : " + string.Join(", ", charge.ProprietesNonDecrites));
        return charge.Modele;
    }
}
