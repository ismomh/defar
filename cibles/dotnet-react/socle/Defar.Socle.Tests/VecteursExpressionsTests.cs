using System.Text.Json.Nodes;
using Defar.Socle.Expressions;
using Defar.Socle.Json;

namespace Defar.Socle.Tests;

/// <summary>Vecteurs de conformité des expressions (tests/vecteurs/expressions.json), tous, « (choix) » compris.</summary>
public class VecteursExpressionsTests
{
    private static readonly Lazy<Dictionary<string, JsonObject>> Tous = new(() =>
        Depot.Vecteurs("expressions.json").Select(v => (JsonObject)v!).ToDictionary(v => v["nom"]!.GetValue<string>()));

    public static TheoryData<string> Noms() => new(Tous.Value.Keys);

    [Theory]
    [MemberData(nameof(Noms))]
    public void Vecteur(string nom)
    {
        var v = Tous.Value[nom];
        var contexte = Depot.Contexte(v["contexte"]);
        var donnees = Valeurs.DepuisJson(v["donnees"]) ?? new Objet();
        var parametres = v["params"] is JsonObject p ? (IReadOnlyDictionary<string, object?>)Valeurs.DepuisJson(p)! : null;
        if (v["erreur"]?.GetValue<bool>() == true)
        {
            Assert.ThrowsAny<ErreurEvaluation>(() => Evaluateur.Evaluer(v["expr"], donnees, contexte, parametres));
            return;
        }
        var attendu = Valeurs.DepuisJson(v["attendu"]);
        var obtenu = Evaluateur.Evaluer(v["expr"], donnees, contexte, parametres);
        Assert.True(Valeurs.EgalesJson(attendu, obtenu), $"attendu {Valeurs.Ecrire(attendu)}, obtenu {Valeurs.Ecrire(obtenu)}");
    }

    [Fact]
    public void Tous_les_vecteurs_sont_lus()
    {
        Assert.Equal(Depot.Vecteurs("expressions.json").Count, Tous.Value.Count);
    }
}
