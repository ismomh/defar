using System.Text.Json.Nodes;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;

namespace Defar.Socle.Tests;

/// <summary>
/// Vecteurs de conformité des agrégats (tests/vecteurs/agregats.json), rejoués sur PostgreSQL par le GROUP BY
/// paramétré et par le calcul en mémoire : l'agrégat porte sur <c>vecteurs:Ligne</c>, calculé par le système.
/// </summary>
public sealed class VecteursAgregats : IDisposable
{
    public static readonly JsonObject Document = JsonNode.Parse(File.ReadAllText(Depot.Chemin("tests", "vecteurs", "agregats.json")))!.AsObject();
    private readonly Dictionary<string, ApplicationDeTest> parFuseau = new(StringComparer.Ordinal);

    /// <summary>Modèle résolu des vecteurs, comme tests/vecteurs/modele-agregats.js le construit.</summary>
    public static ModeleResolu Modele(string fuseau)
    {
        var entites = new JsonObject();
        foreach (var (nom, e) in Document["entites"]!.AsObject())
        {
            var membres = new JsonObject();
            foreach (var (m, d) in e!["membres"]!.AsObject())
            {
                if (d!["relation"] is { } relation)
                    membres[m] = new JsonObject
                    {
                        ["kind"] = "relation", ["relation"] = relation.DeepClone(), ["target"] = $"vecteurs:{d["target"]}", ["name"] = m, ["label"] = d["label"]!.DeepClone(),
                    };
                else
                {
                    var attribut = new JsonObject { ["kind"] = "attribute" };
                    foreach (var (cle, valeur) in d.AsObject()) attribut[cle] = valeur?.DeepClone();
                    if (d["enum"] is { } en) attribut["enum"] = $"vecteurs:{en}";
                    attribut["name"] = m;
                    membres[m] = attribut;
                }
            }
            entites[$"vecteurs:{nom}"] = new JsonObject
            {
                ["module"] = "vecteurs", ["name"] = nom, ["label"] = new JsonObject { ["singular"] = nom, ["plural"] = $"{nom}s" },
                ["display"] = e["display"]?.DeepClone(), ["key"] = null, ["referenceList"] = false,
                ["behaviors"] = new JsonObject { ["audit"] = false, ["softDelete"] = false, ["optimisticLock"] = false, ["history"] = false },
                ["members"] = membres, ["constraints"] = new JsonArray(), ["validations"] = new JsonArray(), ["workflows"] = new JsonArray(),
            };
        }
        var enums = new JsonObject();
        foreach (var (nom, codes) in Document["enums"]!.AsObject())
            enums[$"vecteurs:{nom}"] = new JsonObject
            {
                ["label"] = nom,
                ["values"] = new JsonArray(codes!.AsArray().Select(c => (JsonNode)new JsonObject { ["code"] = c!.DeepClone(), ["label"] = c.DeepClone() }).ToArray()),
            };
        var modele = new JsonObject
        {
            ["format"] = "defar-modele/1",
            ["app"] = new JsonObject
            {
                ["name"] = "vecteurs", ["label"] = "Vecteurs des agrégats", ["version"] = "1.0.0",
                ["locale"] = new JsonObject { ["language"] = "fr", ["timezone"] = fuseau, ["currency"] = "XOF" }, ["designSystem"] = new JsonObject(),
                ["auth"] = new JsonObject(),
            },
            ["modules"] = new JsonObject { ["vecteurs"] = new JsonObject { ["name"] = "vecteurs", ["label"] = "Vecteurs", ["origin"] = "local" } },
            ["roles"] = new JsonObject(), ["menu"] = new JsonArray(), ["enums"] = enums, ["entities"] = entites,
            ["rules"] = new JsonObject(), ["moduleRoles"] = new JsonObject(), ["features"] = new JsonObject(), ["screens"] = new JsonObject(),
            ["workflows"] = new JsonArray(), ["events"] = new JsonObject(), ["subscriptions"] = new JsonArray(),
            ["notifications"] = new JsonObject(), ["elements"] = new JsonArray(), ["seed"] = new JsonArray(), ["toImplement"] = new JsonArray(),
        };
        return ChargeurModele.Charger(modele.ToJsonString());
    }

    public ApplicationDeTest App(string fuseau)
    {
        if (!parFuseau.TryGetValue(fuseau, out var app))
        {
            var schema = "defar_vecteurs_agregats_" + new string(fuseau.ToLowerInvariant().Select(c => char.IsLetterOrDigit(c) ? c : '_').ToArray());
            parFuseau[fuseau] = app = new ApplicationDeTest(Modele(fuseau), new JsonObject(), schema);
        }
        return app;
    }

    public void Dispose()
    {
        foreach (var app in parFuseau.Values) app.Dispose();
    }
}

public class VecteursAgregatsTests(VecteursAgregats vecteurs) : IClassFixture<VecteursAgregats>
{
    public static TheoryData<string, bool> Cas()
    {
        var cas = new TheoryData<string, bool>();
        foreach (var v in VecteursAgregats.Document["vecteurs"]!.AsArray())
        {
            cas.Add(v!["nom"]!.GetValue<string>(), false);
            cas.Add(v["nom"]!.GetValue<string>(), true);
        }
        return cas;
    }

    [Theory]
    [MemberData(nameof(Cas))]
    public void Vecteur(string nom, bool enMemoire)
    {
        var v = VecteursAgregats.Document["vecteurs"]!.AsArray().Single(x => x!["nom"]!.GetValue<string>() == nom)!;
        var app = vecteurs.App(v["fuseau"]?.GetValue<string>() ?? "UTC");
        var moteur = app.Moteur;

        // Identifiants des vecteurs (« l1 », « s2 ») : des UUID qui gardent leur ordre.
        var ids = v["donnees"]!.AsObject().SelectMany(p => p.Value!.AsArray().Select(l => l!["id"]!.GetValue<string>()))
            .Distinct().Order(StringComparer.Ordinal).Select((id, i) => (id, uuid: $"00000000-0000-4000-8000-{i + 1:D12}"))
            .ToDictionary(p => p.id, p => p.uuid, StringComparer.Ordinal);
        var jeux = new List<JeuDonnees>();
        foreach (var (entite, lignes) in v["donnees"]!.AsObject())
        {
            var rangees = new JsonArray();
            foreach (var ligne in lignes!.AsArray())
            {
                var copie = ligne!.DeepClone().AsObject();
                copie["id"] = ids[ligne["id"]!.GetValue<string>()];
                foreach (var (m, d) in VecteursAgregats.Document["entites"]![entite]!["membres"]!.AsObject())
                    if (d!["relation"] is not null && copie[m] is JsonValue lien) copie[m] = ids[lien.GetValue<string>()];
                rangees.Add(copie);
            }
            jeux.Add(new JeuDonnees($"vecteurs:{entite}", rangees));
        }
        moteur.Reinitialiser(null, jeux);

        var requete = v["requete"]!;
        string? Liste(string cle) => requete[cle] is JsonArray a ? string.Join(",", a.Select(x => x!.GetValue<string>())) : null;
        moteur.AgregatsEnMemoire = enMemoire;
        Objet resultat;
        try
        {
            resultat = moteur.Agreger(Session.Systeme, "vecteurs:Ligne",
                new ParametresAgregat(Liste("group"), Liste("measure"), null, Liste("sort"), requete["limit"]?.ToJsonString()));
        }
        finally
        {
            moteur.AgregatsEnMemoire = false;
        }

        var attendues = v["rangees"]!.AsArray().Select(r => (Objet)Valeurs.DepuisJson(r)!).ToList();
        var rendues = ((List<object?>)resultat["rows"]!).Cast<Objet>().ToList();
        Assert.Equal(attendues.Count, rendues.Count);
        for (var i = 0; i < attendues.Count; i++)
        {
            Assert.Equal(attendues[i].Keys.ToList(), rendues[i].Keys.ToList());
            foreach (var (cle, attendu) in attendues[i])
            {
                var rendu = rendues[i][cle];
                if (attendu is IReadOnlyDictionary<string, object?> lien)
                {
                    var objet = Assert.IsAssignableFrom<IReadOnlyDictionary<string, object?>>(rendu);
                    Assert.Equal(ids[(string)lien["id"]!], objet["id"]);
                    Assert.Equal(lien["_display"], objet["_display"]);
                }
                else Assert.True(Valeurs.EgalesJson(attendu, rendu), $"rangée {i}, « {cle} » : attendu {Valeurs.Ecrire(attendu)}, rendu {Valeurs.Ecrire(rendu)}");
            }
        }
        Assert.Equal(v["total"]!.GetValue<decimal>(), resultat["total"]);
        Assert.Equal(v["tronque"]!.GetValue<bool>(), resultat["truncated"]);
        if (v["colonnes"] is JsonArray colonnes)
            Assert.True(Valeurs.EgalesJson(Valeurs.DepuisJson(colonnes), resultat["columns"]),
                $"colonnes : attendu {colonnes.ToJsonString()}, rendu {Valeurs.Ecrire(resultat["columns"])}");
        Assert.Equal("vecteurs:Ligne", resultat["entity"]);
    }
}
