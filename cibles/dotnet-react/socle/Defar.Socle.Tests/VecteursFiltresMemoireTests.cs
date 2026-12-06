using System.Text.Json.Nodes;
using Defar.Socle.Expressions;
using Defar.Socle.Json;

namespace Defar.Socle.Tests;

/// <summary>Vecteurs de filtres (tests/vecteurs/filtres.json) évalués en mémoire.</summary>
public class VecteursFiltresMemoireTests
{
    internal static readonly Lazy<Dictionary<string, JsonObject>> Tous = new(() =>
        Depot.Vecteurs("filtres.json").Select(v => (JsonObject)v!).ToDictionary(v => v["nom"]!.GetValue<string>()));

    public static TheoryData<string> Noms() => new(Tous.Value.Keys);

    [Theory]
    [MemberData(nameof(Noms))]
    public void Filtre(string nom)
    {
        var cas = Tous.Value[nom];
        var contexte = Depot.Contexte(cas["contexte"]);
        Evaluateur.Controler(cas["filtre"]);
        var retenus = new List<string>();
        foreach (var e in cas["enregistrements"]!.AsArray())
        {
            var enregistrement = Valeurs.DepuisJson(e);
            if (Evaluateur.Verite(Evaluateur.Evaluer(cas["filtre"], enregistrement, contexte)))
                retenus.Add(e!["id"]!.GetValue<string>());
        }
        var attendus = cas["attendus"]!.AsArray().Select(a => a!.GetValue<string>()).ToList();
        Assert.Equal(attendus, retenus);
    }
}
