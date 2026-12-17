using System.Text.Json.Nodes;
using Defar.Socle.Api;
using Defar.Socle.Json;
using Defar.Socle.Moteur;

namespace Defar.Socle.Tests;

/// <summary>Table des routes, sans base ni modèle : choix de la route, ordre des refus, erreurs inattendues.</summary>
public class RouteurTests
{
    private sealed class Jeton : IAuthentification
    {
        public Session? Authentifier(Requete requete) => requete.Autorisation switch
        {
            null => null,
            "Bearer bon" => new Session("u1", "Utilisateur", [], new HashSet<string>()),
            _ => throw new ErreurAuthentification("jeton refusé"),
        };

        public string Defi => "Bearer";
    }

    private static Routeur Table(bool essai = false)
    {
        var r = new Routeur(new Jeton(), essai);
        r.Ajouter("GET", "/api/data/{module}/{entite}/{id}", q => Reponse.Json(new Objet { ["id"] = q.Variable("id") }));
        r.Ajouter("GET", "/api/data/{module}/{entite}/aggregate", _ => Reponse.Json("agregat"));
        r.Ajouter("PATCH", "/api/data/{module}/{entite}/{id}", q => Reponse.Json(q.Utilisateur.Login));
        r.Ajouter("GET", "/api/public", _ => Reponse.Json("public"), anonyme: true);
        r.Ajouter("GET", "/api/panne", _ => throw new InvalidOperationException("détail interne"), anonyme: true);
        return r;
    }

    private static (int Statut, JsonNode? Json, Reponse Brute) Appeler(Routeur r, string methode, string chemin, string? autorisation = null)
    {
        var reponse = r.Traiter(new Requete { Methode = methode, Chemin = chemin, Autorisation = autorisation });
        var octets = reponse.OctetsDuCorps();
        return (reponse.Statut, octets.Length == 0 ? null : JsonNode.Parse(octets), reponse);
    }

    [Fact]
    public void Un_segment_litteral_l_emporte_sur_une_variable()
    {
        Assert.Equal("agregat", Appeler(Table(), "GET", "/api/data/m/E/aggregate", "Bearer bon").Json!.GetValue<string>());
        Assert.Equal("a/b", Appeler(Table(), "GET", "/api/data/m/E/a%2Fb", "Bearer bon").Json!["id"]!.GetValue<string>());
    }

    [Fact]
    public void Faute_de_route_pour_la_methode_la_route_a_variable_est_prise()
    {
        // Comme la référence : PATCH …/aggregate désigne l'enregistrement d'id « aggregate ».
        Assert.Equal("u1", Appeler(Table(), "PATCH", "/api/data/m/E/aggregate", "Bearer bon").Json!.GetValue<string>());
    }

    [Fact]
    public void Ordre_des_refus_chemin_methode_puis_authentification()
    {
        Assert.Equal(404, Appeler(Table(), "GET", "/api/rien", "Bearer mauvais").Statut);
        Assert.Equal(405, Appeler(Table(), "DELETE", "/api/data/m/E/1", "Bearer mauvais").Statut);
        var refus = Appeler(Table(), "GET", "/api/data/m/E/1", "Bearer mauvais");
        Assert.Equal(401, refus.Statut);
        Assert.Equal("jeton refusé", refus.Json!["detail"]!.GetValue<string>());
        Assert.Equal("Bearer", refus.Brute.Entetes!["WWW-Authenticate"]);
        Assert.Equal("authentification requise", Appeler(Table(), "GET", "/api/data/m/E/1").Json!["detail"]!.GetValue<string>());
        // Une route anonyme ignore un jeton refusé.
        Assert.Equal(200, Appeler(Table(), "GET", "/api/public", "Bearer mauvais").Statut);
    }

    [Fact]
    public void Une_erreur_inattendue_ne_livre_son_detail_qu_en_essai()
    {
        var production = Appeler(Table(), "GET", "/api/panne");
        Assert.Equal(500, production.Statut);
        Assert.Equal("internal", production.Json!["code"]!.GetValue<string>());
        Assert.DoesNotContain("détail interne", production.Json.ToJsonString());

        var essai = Appeler(Table(essai: true), "GET", "/api/panne");
        Assert.Equal(500, essai.Statut);
        Assert.Contains("détail interne", essai.Json!["detail"]!.GetValue<string>());
    }
}
