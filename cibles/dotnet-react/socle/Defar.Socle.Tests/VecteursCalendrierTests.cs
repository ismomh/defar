using System.Text.Json.Nodes;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Moteur;
using NodaTime;

namespace Defar.Socle.Tests;

/// <summary>Vecteurs de tests/vecteurs/calendrier.json (huit listes), rejoués par <see cref="Calendrier"/>.</summary>
public class VecteursCalendrierTests
{
    private static readonly JsonObject Document = JsonNode.Parse(File.ReadAllText(Depot.Chemin("tests", "vecteurs", "calendrier.json")))!.AsObject();

    private static readonly string[] Listes = ["fenetres", "filtres", "requetes", "jours", "ordre", "empilement", "lignes", "couleurs"];

    private static readonly Comparaison Francais = new("fr", DateTimeZone.Utc);

    public static TheoryData<string, string> Cas()
    {
        var cas = new TheoryData<string, string>();
        foreach (var liste in Listes)
            foreach (var v in Document[liste]!.AsArray())
                cas.Add(liste, (string)v!["nom"]!);
        return cas;
    }

    [Fact]
    public void Aucun_vecteur_perdu()
    {
        Assert.Equal(Listes.Order(), Document.Select(p => p.Key).Order());
        Assert.Equal(Document.Sum(p => p.Value!.AsArray().Count), Cas().Count);
        Assert.True(Cas().Count >= 45);
    }

    private static LocalDate D(JsonNode? n) => Temps.LireDate((string)n!)!.Value;

    private static string? S(JsonNode? n) => n is JsonValue v ? (string)v! : null;

    private static void Egal(JsonNode? attendu, JsonNode? obtenu) =>
        Assert.True(JsonNode.DeepEquals(attendu, obtenu), $"attendu {attendu?.ToJsonString()}, obtenu {obtenu?.ToJsonString()}");

    [Theory]
    [MemberData(nameof(Cas))]
    public void Vecteur(string liste, string nom)
    {
        var v = Document[liste]!.AsArray().Single(x => (string)x!["nom"]! == nom)!.AsObject();
        var attendu = v["attendu"];
        switch (liste)
        {
            case "fenetres":
            {
                var (debut, fin) = Calendrier.Fenetre((string)v["vue"]!, D(v["jour"]), S(v["precedente"]));
                Egal(attendu, new JsonObject { ["debut"] = Temps.EcrireDate(debut), ["fin"] = Temps.EcrireDate(fin) });
                break;
            }
            case "filtres":
            {
                var p = v["periode"]!;
                var periode = new PeriodeCalendrier((string)p["from"]!, S(p["to"]), (string)p["type"]!, p["toObligatoire"]?.GetValue<bool>() ?? false);
                Egal(attendu, Calendrier.Filtre(periode, D(v["debut"]), D(v["fin"])));
                break;
            }
            case "requetes":
            {
                var membres = v["membres"]!.AsObject();
                var (size, sort, fields, filter) = Calendrier.Requete(v["composant"]!.AsObject(),
                    m => ((string)membres[m]!["type"]!, membres[m]!["required"]?.GetValue<bool>() ?? false), D(v["debut"]), D(v["fin"]));
                Egal(attendu, new JsonObject
                {
                    ["size"] = size, ["sort"] = sort, ["fields"] = new JsonArray([.. fields.Select(f => (JsonNode)f)]), ["filter"] = filter,
                });
                break;
            }
            case "jours":
            {
                var fuseau = Temps.Fuseau(S(v["fuseau"]) ?? "UTC");
                var jours = Calendrier.Jours((string)v["type"]!, (string)v["debut"]!, S(v["fin"]), fuseau);
                Egal(attendu, new JsonArray([.. jours.Select(j => (JsonNode)Temps.EcrireDate(j))]));
                break;
            }
            case "ordre":
            {
                var elements = v["elements"]!.AsArray().Select(e => new Calendrier.Element((string)e!["id"]!, (string)e["debut"]!, S(e["fin"]), (string)e["texte"]!));
                Egal(attendu, new JsonArray([.. Calendrier.Ordonner(elements, Francais).Select(e => (JsonNode)e.Id)]));
                break;
            }
            case "empilement":
            {
                var elements = v["elements"]!.AsArray().Select(e => ((string)e!["id"]!, (IReadOnlyCollection<LocalDate>)e["jours"]!.AsArray().Select(D).ToList()));
                var rangees = Calendrier.Empiler(elements);
                Egal(attendu, new JsonArray([.. rangees.Select(r => (JsonNode)new JsonArray([.. r.Select(id => (JsonNode)id)]))]));
                break;
            }
            case "lignes":
            {
                var m = v["membre"]!;
                var membre = new MembreLigne((string)m["kind"]!, S(m["type"]), m["enum"]?.AsArray().Select(c => (string)c!).ToList());
                var lignes = Calendrier.Lignes(membre, v["valeurs"]!.AsArray().Select(Valeurs.DepuisJson), Francais);
                Egal(attendu, new JsonArray([.. lignes.Select(Valeurs.VersJson)]));
                break;
            }
            case "couleurs":
            {
                var rang = Calendrier.Couleur(S(v["code"]), v["codes"]!.AsArray().Select(c => (string)c!).ToList());
                Egal(attendu, rang is null ? null : JsonValue.Create(rang.Value));
                break;
            }
            default:
                Assert.Fail($"liste inconnue : {liste}");
                break;
        }
    }
}
