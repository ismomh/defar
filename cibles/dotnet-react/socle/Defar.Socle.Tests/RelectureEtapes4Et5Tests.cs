using System.Text.Json.Nodes;

namespace Defar.Socle.Tests;

/// <summary>
/// suivi-achats retouché pour atteindre les refus de la création suivie d'une transition que les exemples
/// n'exercent pas : « soumettre » réservée au directeur (la demandeuse ne peut plus la déclencher) et « viser »
/// (à approbation) possible dès le brouillon.
/// </summary>
public sealed class ApiAchatsTransitionsRestreintes() : ApiEssai("suivi-achats", "defar_relecture45_achats", source =>
{
    var transitions = source["workflows"]!.AsArray().Single(w => (string)w!["entity"]! == "achats:DemandeAchat")!["transitions"]!.AsArray();
    transitions.Single(t => (string)t!["id"]! == "soumettre")!["roles"] = new JsonArray("achats:directeur");
    transitions.Single(t => (string)t!["id"]! == "viser")!["from"] = new JsonArray("BROUILLON", "SOUMISE");
});

/// <summary>
/// Relecture adverse des étapes 4 et 5 : la création suivie d'une transition ne contourne ni la permission de la
/// transition ni son approbation (contrat d'API, « Création suivie d'une transition », point 2), dans l'ordre
/// approbation → permission → garde ; rien n'est créé et aucun événement n'est émis ; <c>_allowed</c> des valeurs
/// par défaut l'annonce (<c>forbidden</c>).
/// </summary>
public class RelectureEtapes4Et5Tests(ApiAchatsTransitionsRestreintes a) : IClassFixture<ApiAchatsTransitionsRestreintes>
{
    private const string Demandes = "/api/data/achats/DemandeAchat";

    private static Dictionary<string, string?> Q(params (string Cle, string? Valeur)[] p) => p.ToDictionary(x => x.Cle, x => x.Valeur);

    private JsonObject Demande(bool lignes = true) => new()
    {
        ["objet"] = "Chaises de réunion", ["categorie"] = a.Id("achats:CategorieAchat", "MOB"), ["dateBesoin"] = "2027-02-01",
        ["lignes"] = lignes
            ? new JsonArray(new JsonObject { ["designation"] = "Chaise", ["quantite"] = 12, ["unite"] = a.Id("achats:UniteMesure", "U"), ["prixUnitaire"] = 25000 })
            : new JsonArray(),
    };

    private (int Demandes, int Evenements) Compter() =>
        (a.Appeler("GET", Demandes, "awa").Json!["total"]!.GetValue<int>(),
         a.Appeler("GET", "/api/essai/evenements", parametres: Q(("depuis", "0"))).Json!["total"]!.GetValue<int>());

    [Fact]
    public void Les_valeurs_par_defaut_disent_forbidden()
    {
        a.Reinitialiser();
        var permis = a.Appeler("GET", $"{Demandes}/defaults", "awa").Json!["_allowed"]!;
        Assert.Empty(permis["transitions"]!.AsArray());
        Assert.Equal("forbidden", (string)permis["unavailable"]!["soumettre"]!["code"]!);
        Assert.Equal("forbidden", (string)permis["unavailable"]!["viser"]!["code"]!);
        Assert.Equal("state", (string)permis["unavailable"]!["commander"]!["code"]!);
    }

    [Fact]
    public void Ni_la_permission_ni_l_approbation_ne_se_contournent_a_la_creation()
    {
        a.Reinitialiser();
        var avant = Compter();
        var approbation = a.Appeler("POST", Demandes, "awa", Demande().ToJsonString(), Q(("transition", "viser")));
        Assert.Equal((403, "transition-forbidden"), (approbation.Statut, approbation.Code));
        var permission = a.Appeler("POST", Demandes, "awa", Demande().ToJsonString(), Q(("transition", "soumettre")));
        Assert.Equal((403, "transition-forbidden"), (permission.Statut, permission.Code));
        // La permission passe avant la garde (sans ligne, « soumissible » est fausse) : 403, pas 409.
        var garde = a.Appeler("POST", Demandes, "awa", Demande(lignes: false).ToJsonString(), Q(("transition", "soumettre")));
        Assert.Equal((403, "transition-forbidden"), (garde.Statut, garde.Code));
        // La validation à blanc oppose les mêmes refus.
        Assert.Equal(403, a.Appeler("POST", $"{Demandes}/validate", "awa", Demande().ToJsonString(), Q(("transition", "soumettre"))).Statut);
        Assert.Equal(403, a.Appeler("POST", $"{Demandes}/validate", "awa", Demande().ToJsonString(), Q(("transition", "viser"))).Statut);
        Assert.Equal(avant, Compter());
        // Sans transition, la création reste permise.
        Assert.Equal(201, a.Appeler("POST", Demandes, "awa", Demande().ToJsonString()).Statut);
    }
}
