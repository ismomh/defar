using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json.Nodes;
using Defar.Socle.Configuration;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Defar.Socle.Tests;

/// <summary>
/// Hôte ASP.NET Core de gestion-salles en environnement « Essai », sur la boucle locale (port choisi par le
/// système) : AddDefar(), MapDefar(), schéma recréé, jeu d'essai chargé.
/// </summary>
public sealed class HoteEssai : IAsyncLifetime
{
    private WebApplication? app;
    private readonly string dossier = Path.Combine(Path.GetTempPath(), $"defar-hote-{Environment.ProcessId}-{Guid.NewGuid():N}");

    public HttpClient Client { get; private set; } = null!;

    public async Task InitializeAsync()
    {
        Directory.CreateDirectory(Path.Combine(dossier, "defar"));
        File.WriteAllText(Path.Combine(dossier, "defar", "modele.json"), Depot.ModeleResolu("gestion-salles"));
        File.WriteAllText(Path.Combine(dossier, "defar", "essai.json"), Depot.EssaiResolu("gestion-salles"));
        var builder = HoteEssaiTests.Constructeur(dossier);
        builder.AddDefar();
        app = builder.Build();
        app.MapDefar();
        await app.StartAsync();
        var adresse = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        Client = new HttpClient { BaseAddress = new Uri(adresse) };
    }

    public async Task DisposeAsync()
    {
        Client.Dispose();
        if (app is not null)
        {
            await app.StopAsync();
            await app.DisposeAsync();
        }
        Directory.Delete(dossier, recursive: true);
    }
}

/// <summary>
/// L'application d'essai servie par HTTP : en-têtes de sécurité, CORS ouvert en essai, documents de problème,
/// dépôt de fichier en multipart, garde du mode essai (refus d'une configuration OIDC de production).
/// </summary>
public class HoteEssaiTests(HoteEssai hote) : IClassFixture<HoteEssai>
{
    private readonly HttpClient client = hote.Client;

    /// <summary>Constructeur d'hôte en environnement Essai sur la base de test, schéma <c>defar_api_hote</c>.</summary>
    internal static WebApplicationBuilder Constructeur(string dossier, string environnement = ExtensionsDefar.EnvironnementEssai)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = environnement, ContentRootPath = dossier });
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders();
        builder.Configuration["ConnectionStrings:Defar"] = Environment.GetEnvironmentVariable("DEFAR_TEST_PG");
        builder.Configuration["Defar:Schema"] = "defar_api_hote";
        return builder;
    }

    private static HttpRequestMessage Requete(HttpMethod methode, string chemin, string? persona = null)
    {
        var requete = new HttpRequestMessage(methode, chemin);
        if (persona is not null)
            requete.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes(persona + ":x")));
        return requete;
    }

    [Fact]
    public async Task Un_parametre_repete_vaut_sa_derniere_valeur()
    {
        // Relecture de la fin de l'étape 2 : la cible prenait la première valeur, la référence la dernière.
        var reponse = await client.SendAsync(Requete(HttpMethod.Get, "/api/data/reservations/Salle?size=1&size=2", "fatou"));
        Assert.Equal(HttpStatusCode.OK, reponse.StatusCode);
        var json = JsonNode.Parse(await reponse.Content.ReadAsStringAsync())!;
        Assert.Equal(2, json["size"]!.GetValue<int>());
        Assert.Equal(2, json["items"]!.AsArray().Count);
    }

    [Fact]
    public async Task La_sonde_et_les_en_tetes_de_securite()
    {
        var r = await client.GetAsync("/sante");
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("{\"status\":\"UP\"}", await r.Content.ReadAsStringAsync());
        Assert.Equal("nosniff", r.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", r.Headers.GetValues("X-Frame-Options").Single());
        Assert.Equal("same-origin", r.Headers.GetValues("Referrer-Policy").Single());
    }

    [Fact]
    public async Task Un_refus_est_un_document_de_probleme_avec_son_defi()
    {
        var r = await client.GetAsync("/api/meta/app");
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        Assert.Equal("application/problem+json", r.Content.Headers.ContentType!.MediaType);
        Assert.Equal("Basic", r.Headers.WwwAuthenticate.Single().Scheme);
        var probleme = JsonNode.Parse(await r.Content.ReadAsStringAsync())!;
        Assert.Equal("unauthenticated", probleme["code"]!.GetValue<string>());
    }

    [Fact]
    public async Task En_essai_le_cors_est_ouvert_et_la_prevol_rend_204()
    {
        var prevol = Requete(HttpMethod.Options, "/api/meta/app");
        prevol.Headers.Add("Origin", "http://localhost:5173");
        prevol.Headers.Add("Access-Control-Request-Method", "POST");
        var r = await client.SendAsync(prevol);
        Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        Assert.Equal("http://localhost:5173", r.Headers.GetValues("Access-Control-Allow-Origin").Single());
        Assert.Contains("PATCH", r.Headers.GetValues("Access-Control-Allow-Methods").Single());
    }

    [Fact]
    public async Task Les_donnees_se_lisent_avec_la_persona()
    {
        var r = await client.SendAsync(Requete(HttpMethod.Get, "/api/data/reservations/Salle?sort=nom&size=2", "awa"));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("application/json", r.Content.Headers.ContentType!.MediaType);
        var page = JsonNode.Parse(await r.Content.ReadAsStringAsync())!;
        Assert.Equal(["Baobab", "Flamboyant"], page["items"]!.AsArray().Select(i => i!["nom"]!.GetValue<string>()));
    }

    [Fact]
    public async Task Un_fichier_se_depose_en_multipart_et_se_relit()
    {
        using var formulaire = new MultipartFormDataContent();
        var contenu = new ByteArrayContent([137, 80, 78, 71]);
        contenu.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        formulaire.Add(contenu, "file", "plan.png");
        formulaire.Add(new StringContent("reservations:Salle"), "entity");
        formulaire.Add(new StringContent("photo"), "attribute");
        var depot = Requete(HttpMethod.Post, "/api/files", "fatou");
        depot.Content = formulaire;
        var r = await client.SendAsync(depot);
        Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        var fichier = JsonNode.Parse(await r.Content.ReadAsStringAsync())!;
        Assert.Equal("plan.png", fichier["name"]!.GetValue<string>());

        var relu = await client.SendAsync(Requete(HttpMethod.Get, $"/api/files/{fichier["id"]}", "fatou"));
        Assert.Equal(HttpStatusCode.OK, relu.StatusCode);
        Assert.Equal("image/png", relu.Content.Headers.ContentType!.MediaType);
        Assert.Equal([137, 80, 78, 71], await relu.Content.ReadAsByteArrayAsync());
    }

    [Fact]
    public async Task L_horloge_d_essai_est_servie()
    {
        var r = JsonNode.Parse(await client.GetStringAsync("/api/essai/horloge"))!;
        Assert.True(r["frozen"]!.GetValue<bool>());
        Assert.Equal("2027-01-04T08:00:00Z", r["instant"]!.GetValue<string>());
    }

    [Fact]
    public void Le_mode_essai_refuse_une_configuration_oidc_de_production()
    {
        var builder = Constructeur(Path.GetTempPath());
        builder.Configuration["DEFAR_OIDC_ISSUER"] = "https://idp.exemple.test/realms/defar";
        var erreur = Assert.Throws<InvalidOperationException>(() => builder.AddDefar());
        Assert.Contains("mode essai refusé", erreur.Message);
        Assert.Contains("DEFAR_OIDC_ISSUER", erreur.Message);
    }
}
