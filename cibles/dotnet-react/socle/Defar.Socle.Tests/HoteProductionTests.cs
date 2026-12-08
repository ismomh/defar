using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Defar.Socle.Configuration;
using Defar.Socle.Migrations;
using Defar.Socle.Modele;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace Defar.Socle.Tests;

/// <summary>
/// Hôte de production de gestion-salles (environnement « Production ») sur la boucle locale : base migrée au démarrage
/// (V1 écrite par le socle), vérifiée, jetons porteurs signés par une clé RSA de test et vérifiés par <c>JwtBearer</c>
/// contre un JWKS local (<c>file:</c>), audience exigée, une personne déclarée dans l'annuaire par la configuration.
/// </summary>
public sealed class HoteProduction : IAsyncLifetime
{
    public const string Emetteur = "https://identite.exemple.test/realms/defar";
    public const string Audience = "gestion-salles";
    public const string Schema = "defar_hote_production";
    public const string AdressePublique = "https://salles.exemple.test";
    public const string Defi = "Bearer resource_metadata=\"https://salles.exemple.test/.well-known/oauth-protected-resource\"";

    private WebApplication? app;
    private readonly string dossier = Path.Combine(Path.GetTempPath(), $"defar-production-{Environment.ProcessId}-{Guid.NewGuid():N}");

    public RSA Cle { get; } = RSA.Create(2048);
    public RSA Etrangere { get; } = RSA.Create(2048);
    public HttpClient Client { get; private set; } = null!;
    public ApplicationDefar Defar => app!.Services.GetRequiredService<ApplicationDefar>();

    public async Task InitializeAsync()
    {
        using (new BasePostgres(Schema)) { } // part d'un schéma absent : les migrations le créent
        Directory.CreateDirectory(Path.Combine(dossier, "defar"));
        Directory.CreateDirectory(Path.Combine(dossier, "migrations"));
        // Interface web construite (wwwroot/), sans icône : contrat-api.md, fichiers de l'interface web.
        Directory.CreateDirectory(Path.Combine(dossier, "wwwroot", "assets"));
        File.WriteAllText(Path.Combine(dossier, "wwwroot", "index.html"), "<!doctype html><title>interface</title>");
        File.WriteAllText(Path.Combine(dossier, "wwwroot", "assets", "app.js"), "console.log('interface');");
        var texte = Depot.ModeleResolu("gestion-salles");
        File.WriteAllText(Path.Combine(dossier, "defar", "modele.json"), texte);
        File.WriteAllText(Path.Combine(dossier, "migrations", "V1__initiale.sql"), Migration.Initiale(ChargeurModele.Charger(texte)).Sql);
        var jwk = JsonWebKeyConverter.ConvertFromRSASecurityKey(new RsaSecurityKey(Cle.ExportParameters(false)) { KeyId = "cle-test" });
        var jwks = new JsonObject
        {
            ["keys"] = new JsonArray(new JsonObject { ["kty"] = "RSA", ["kid"] = jwk.Kid, ["use"] = "sig", ["alg"] = "RS256", ["n"] = jwk.N, ["e"] = jwk.E }),
        };
        File.WriteAllText(Path.Combine(dossier, "jwks.json"), jwks.ToJsonString());

        var builder = HoteEssaiTests.Constructeur(dossier, "Production");
        builder.Configuration["Defar:Schema"] = Schema;
        builder.Configuration["Defar:Oidc:Emetteur"] = Emetteur;
        builder.Configuration["Defar:Oidc:JwkSetUri"] = new Uri(Path.Combine(dossier, "jwks.json")).AbsoluteUri;
        builder.Configuration["Defar:Oidc:ClientId"] = "gestion-salles-web";
        builder.Configuration["Defar:Oidc:Audiences"] = Audience;
        builder.Configuration["Defar:AdressePublique"] = AdressePublique;
        builder.Configuration["Defar:Annuaire:0:Login"] = "A009";
        builder.Configuration["Defar:Annuaire:0:Libelle"] = "Khady Sarr";
        builder.Configuration["Defar:Annuaire:0:Roles:0"] = "gestionnaire-salles";
        builder.Configuration["Defar:Annuaire:0:Roles:1"] = "inconnu";
        builder.AddDefar();
        app = builder.Build();
        app.MapDefar();
        await app.StartAsync();
        var adresse = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        Client = new HttpClient { BaseAddress = new Uri(adresse) };
    }

    /// <summary>Jeton RS256 signé par la clé de test (ou une autre), revendications complétées par défaut.</summary>
    public string Jeton(Dictionary<string, object> revendications, RSA? cle = null, string? emetteur = Emetteur, string? audience = Audience,
        DateTime? expire = null, DateTime? avant = null, string? typ = null)
    {
        var maintenant = DateTime.UtcNow;
        var descripteur = new SecurityTokenDescriptor
        {
            Issuer = emetteur,
            Audience = audience,
            Claims = revendications,
            IssuedAt = avant ?? maintenant.AddMinutes(-1),
            NotBefore = avant ?? maintenant.AddMinutes(-1),
            Expires = expire ?? maintenant.AddMinutes(10),
            SigningCredentials = new SigningCredentials(new RsaSecurityKey(cle ?? Cle) { KeyId = "cle-test" }, SecurityAlgorithms.RsaSha256),
        };
        if (typ is not null) descripteur.TokenType = typ;
        return new JsonWebTokenHandler { SetDefaultTimesOnTokenCreation = false }.CreateToken(descripteur);
    }

    public async Task DisposeAsync()
    {
        Client.Dispose();
        if (app is not null)
        {
            await app.StopAsync();
            await app.DisposeAsync();
        }
        using (new BasePostgres(Schema)) { }
        Directory.Delete(dossier, recursive: true);
        Cle.Dispose();
        Etrangere.Dispose();
    }
}

/// <summary>
/// Production : serveur de ressources OIDC (signature, émetteur, dates, audience, revendications du modèle), annuaire,
/// métadonnées publiques et OpenAPI hors essai, en-têtes de sécurité, base migrée et vérifiée au démarrage.
/// </summary>
public class HoteProductionTests(HoteProduction hote) : IClassFixture<HoteProduction>
{
    private readonly HttpClient client = hote.Client;

    private static readonly Dictionary<string, object> Fatou = new()
    {
        ["preferred_username"] = "A003", ["name"] = "Fatou Ndiaye", ["roles"] = new[] { "agent", "gestionnaire-salles", "admin-du-royaume" },
    };

    private async Task<(HttpStatusCode Statut, JsonNode? Json, HttpResponseMessage Reponse)> Appeler(string chemin, string? jeton = null, string schema = "Bearer")
    {
        using var requete = new HttpRequestMessage(HttpMethod.Get, chemin);
        if (jeton is not null) requete.Headers.Authorization = new AuthenticationHeaderValue(schema, jeton);
        var reponse = await client.SendAsync(requete);
        var texte = await reponse.Content.ReadAsStringAsync();
        return (reponse.StatusCode, texte.Length == 0 ? null : JsonNode.Parse(texte), reponse);
    }

    [Fact]
    public async Task Les_metadonnees_publiques_annoncent_l_emetteur()
    {
        var (statut, json, _) = await Appeler("/api/meta/public");
        Assert.Equal(HttpStatusCode.OK, statut);
        Assert.Equal("""{"mode":"oidc","issuer":"https://identite.exemple.test/realms/defar","clientId":"gestion-salles-web","scope":"openid profile"}""",
            json!["auth"]!.ToJsonString());
        Assert.False(json["trial"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Un_jeton_valide_ouvre_une_session_avec_les_roles_de_l_application()
    {
        var (statut, json, _) = await Appeler("/api/meta/session", hote.Jeton(Fatou));
        Assert.Equal(HttpStatusCode.OK, statut);
        Assert.Equal("A003", json!["login"]!.GetValue<string>());
        // Les rôles du jeton que l'application ne déclare pas sont ignorés.
        Assert.Equal("""["agent","gestionnaire-salles"]""", json["roles"]!.ToJsonString());
        Assert.Equal(HttpStatusCode.OK, (await Appeler("/api/data/reservations/TypeSalle", hote.Jeton(Fatou))).Statut);
        var personne = hote.Defar.Moteur.Annuaire.Trouver("A003");
        Assert.NotNull(personne);
        Assert.Equal("Fatou Ndiaye", personne.Libelle);
    }

    [Fact]
    public async Task Les_roles_se_lisent_aussi_dans_realm_access()
    {
        var jeton = hote.Jeton(new Dictionary<string, object>
        {
            ["preferred_username"] = "A004", ["realm_access"] = new Dictionary<string, object> { ["roles"] = new[] { "directeur", "offline_access" } },
        });
        var (statut, json, _) = await Appeler("/api/meta/session", jeton);
        Assert.Equal(HttpStatusCode.OK, statut);
        Assert.Equal("""["directeur"]""", json!["roles"]!.ToJsonString());
    }

    [Theory]
    [InlineData("sans", "authentification requise")]
    [InlineData("basic", "authentification requise")]
    [InlineData("expire", "jeton expiré")]
    [InlineData("futur", "jeton pas encore valide")]
    [InlineData("emetteur", "émetteur du jeton refusé")]
    [InlineData("audience", "audience du jeton refusée")]
    [InlineData("signature", "signature du jeton invalide")]
    [InlineData("illisible", "jeton illisible")]
    [InlineData("identifiant", "le jeton ne porte pas l'identifiant de connexion (revendication « preferred_username »)")]
    public async Task Un_jeton_refuse_vaut_401_avec_sa_raison(string cas, string raison)
    {
        var maintenant = DateTime.UtcNow;
        var (jeton, schema) = cas switch
        {
            "sans" => (null, "Bearer"),
            "basic" => (Convert.ToBase64String(Encoding.UTF8.GetBytes("A003:x")), "Basic"),
            "expire" => (hote.Jeton(Fatou, expire: maintenant.AddMinutes(-5), avant: maintenant.AddMinutes(-20)), "Bearer"),
            "futur" => (hote.Jeton(Fatou, avant: maintenant.AddMinutes(10), expire: maintenant.AddMinutes(20)), "Bearer"),
            "emetteur" => (hote.Jeton(Fatou, emetteur: "https://ailleurs.test"), "Bearer"),
            "audience" => (hote.Jeton(Fatou, audience: "une-autre-application"), "Bearer"),
            "signature" => (hote.Jeton(Fatou, cle: hote.Etrangere), "Bearer"),
            "illisible" => ("pas.un.jeton", "Bearer"),
            _ => (hote.Jeton(new Dictionary<string, object> { ["sub"] = "1234", ["roles"] = new[] { "agent" } }), "Bearer"),
        };
        var (statut, json, reponse) = await Appeler("/api/meta/app", jeton, schema);
        Assert.Equal(HttpStatusCode.Unauthorized, statut);
        Assert.Equal(HoteProduction.Defi, reponse.Headers.WwwAuthenticate.ToString());
        Assert.Equal("unauthenticated", json!["code"]!.GetValue<string>());
        Assert.Equal(raison, json["detail"]!.GetValue<string>());
    }

    /// <summary>
    /// Relecture adverse de l'étape 4 : jetons forgés qu'un serveur de ressources doit refuser (algorithme « none »,
    /// HMAC signé avec la clé publique, charge utile modifiée après signature, sans expiration, sans audience alors
    /// qu'une audience est exigée, clé inconnue) : toujours 401, jamais une session.
    /// </summary>
    [Theory]
    [InlineData("none")]
    [InlineData("hmac-cle-publique")]
    [InlineData("falsifie")]
    [InlineData("sans-expiration")]
    [InlineData("sans-audience")]
    [InlineData("cle-inconnue")]
    [InlineData("signature-vide")]
    public async Task Un_jeton_forge_vaut_401(string cas)
    {
        static string B64(string texte) => Base64UrlEncoder.Encode(texte);
        var maintenant = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var charge = $$"""{"iss":"{{HoteProduction.Emetteur}}","aud":"{{HoteProduction.Audience}}","preferred_username":"A003","roles":["gestionnaire-salles"],"iat":{{maintenant - 60}},"nbf":{{maintenant - 60}},"exp":{{maintenant + 600}}}""";
        string jeton;
        switch (cas)
        {
            case "none":
                jeton = $"{B64("""{"alg":"none","typ":"JWT"}""")}.{B64(charge)}.";
                break;
            case "hmac-cle-publique":
            {
                // Confusion d'algorithme : HS256 avec, pour secret, la clé publique publiée dans le JWKS.
                var publique = hote.Cle.ExportSubjectPublicKeyInfo();
                var entete = B64("""{"alg":"HS256","typ":"JWT","kid":"cle-test"}""");
                var signe = $"{entete}.{B64(charge)}";
                using var hmac = new HMACSHA256(publique);
                jeton = $"{signe}.{Base64UrlEncoder.Encode(hmac.ComputeHash(Encoding.ASCII.GetBytes(signe)))}";
                break;
            }
            case "falsifie":
            {
                var vrai = hote.Jeton(new Dictionary<string, object> { ["preferred_username"] = "A001", ["roles"] = new[] { "agent" } });
                var morceaux = vrai.Split('.');
                jeton = $"{morceaux[0]}.{B64(charge)}.{morceaux[2]}";
                break;
            }
            case "sans-expiration":
            {
                var descripteur = new SecurityTokenDescriptor
                {
                    Issuer = HoteProduction.Emetteur, Audience = HoteProduction.Audience, Claims = new Dictionary<string, object>(Fatou),
                    SigningCredentials = new SigningCredentials(new RsaSecurityKey(hote.Cle) { KeyId = "cle-test" }, SecurityAlgorithms.RsaSha256),
                };
                jeton = new JsonWebTokenHandler { SetDefaultTimesOnTokenCreation = false }.CreateToken(descripteur);
                Assert.DoesNotContain("\"exp\"", Encoding.UTF8.GetString(Base64UrlEncoder.DecodeBytes(jeton.Split('.')[1])));
                break;
            }
            case "sans-audience":
                jeton = hote.Jeton(Fatou, audience: null);
                break;
            case "cle-inconnue":
            {
                var descripteur = new SecurityTokenDescriptor
                {
                    Issuer = HoteProduction.Emetteur, Audience = HoteProduction.Audience, Claims = new Dictionary<string, object>(Fatou),
                    Expires = DateTime.UtcNow.AddMinutes(10), NotBefore = DateTime.UtcNow.AddMinutes(-1), IssuedAt = DateTime.UtcNow.AddMinutes(-1),
                    SigningCredentials = new SigningCredentials(new RsaSecurityKey(hote.Etrangere) { KeyId = "autre-cle" }, SecurityAlgorithms.RsaSha256),
                };
                jeton = new JsonWebTokenHandler { SetDefaultTimesOnTokenCreation = false }.CreateToken(descripteur);
                break;
            }
            default:
            {
                var morceaux = hote.Jeton(Fatou).Split('.');
                jeton = $"{morceaux[0]}.{morceaux[1]}.";
                break;
            }
        }
        var (statut, json, reponse) = await Appeler("/api/meta/session", jeton);
        Assert.Equal(HttpStatusCode.Unauthorized, statut);
        Assert.Equal("unauthenticated", json!["code"]!.GetValue<string>());
        Assert.Equal(HoteProduction.Defi, reponse.Headers.WwwAuthenticate.ToString());
    }

    [Fact]
    public async Task L_interface_web_est_servie_hors_de_l_api()
    {
        async Task<(HttpStatusCode, string, string?)> Lire(string chemin)
        {
            var reponse = await client.GetAsync(chemin);
            return (reponse.StatusCode, await reponse.Content.ReadAsStringAsync(), reponse.Content.Headers.ContentType?.MediaType);
        }
        // Routes du client (chemins sans extension) : index.html.
        foreach (var route in new[] { "/", "/reservations/Reservation/123", "/oidc/retour" })
        {
            var (statut, corps, type) = await Lire(route);
            Assert.Equal(HttpStatusCode.OK, statut);
            Assert.Equal("text/html", type);
            Assert.Contains("<title>interface</title>", corps);
        }
        var (statutJs, corpsJs, _) = await Lire("/assets/app.js");
        Assert.Equal(HttpStatusCode.OK, statutJs);
        Assert.Contains("interface", corpsJs);
        // Fichier absent : 404, jamais index.html ; l'icône demandée d'office par les navigateurs : 204 sans contenu.
        Assert.Equal(HttpStatusCode.NotFound, (await Lire("/assets/absent.js")).Item1);
        var (statutIcone, corpsIcone, _) = await Lire("/favicon.ico");
        Assert.Equal(HttpStatusCode.NoContent, statutIcone);
        Assert.Equal("", corpsIcone);
        // Sous /api/, l'API répond (document de problème), pas l'interface.
        var (statutApi, json, _) = await Appeler("/api/inconnu");
        Assert.Equal(HttpStatusCode.NotFound, statutApi);
        Assert.Equal("not-found", json!["code"]!.GetValue<string>());
    }

    [Fact]
    public async Task Le_mode_essai_n_existe_pas()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await Appeler("/api/essai/personas")).Statut);
        Assert.Equal(HttpStatusCode.NotFound, (await Appeler("/api/essai/horloge", hote.Jeton(Fatou))).Statut);
    }

    [Fact]
    public async Task L_openapi_declare_le_jeton_porteur()
    {
        var (statut, json, _) = await Appeler("/api/openapi.json", hote.Jeton(Fatou));
        Assert.Equal(HttpStatusCode.OK, statut);
        // contrat-api.md, « Document OpenAPI » (écart 52) : schéma « oidc », forme exacte.
        Assert.Equal("""[{"oidc":[]}]""", json!["security"]!.ToJsonString());
        Assert.Equal("""{"oidc":{"type":"http","scheme":"bearer","bearerFormat":"JWT","description":"Jeton porteur OIDC"}}""",
            json["components"]!["securitySchemes"]!.ToJsonString());
        Assert.Null(json["components"]!["securitySchemes"]!["essai"]);
    }

    [Fact]
    public async Task Les_en_tetes_de_securite_admettent_le_fournisseur_d_identite()
    {
        var (_, _, reponse) = await Appeler("/api/meta/public");
        var politique = reponse.Headers.GetValues("Content-Security-Policy").Single();
        Assert.Contains("connect-src 'self' https://identite.exemple.test;", politique);
        Assert.Contains("frame-ancestors 'none'", politique);
        Assert.Equal("DENY", reponse.Headers.GetValues("X-Frame-Options").Single());
        // CORS fermé hors essai : aucune origine déclarée.
        using var requete = new HttpRequestMessage(HttpMethod.Get, "/api/meta/public");
        requete.Headers.Add("Origin", "https://ailleurs.test");
        var cors = await client.SendAsync(requete);
        Assert.False(cors.Headers.Contains("Access-Control-Allow-Origin"));
    }

    [Fact]
    public void L_annuaire_connait_les_personnes_de_la_configuration()
    {
        var personne = hote.Defar.Moteur.Annuaire.Trouver("A009");
        Assert.NotNull(personne);
        Assert.Equal("Khady Sarr", personne.Libelle);
        Assert.Equal(["gestionnaire-salles"], personne.Roles);
    }

    [Fact]
    public void La_base_a_ete_migree_et_verifiee_au_demarrage()
    {
        var chaine = Environment.GetEnvironmentVariable("DEFAR_TEST_PG")!;
        using var connexion = new Npgsql.NpgsqlConnection(chaine);
        connexion.Open();
        using var commande = new Npgsql.NpgsqlCommand($"SELECT \"version\", \"nom\" FROM \"{HoteProduction.Schema}\".\"{ExecutantMigrations.TableSuivi}\"", connexion);
        using var lignes = commande.ExecuteReader();
        Assert.True(lignes.Read());
        Assert.Equal(1, lignes.GetInt32(0));
        Assert.Equal("initiale", lignes.GetString(1));
        Assert.False(lignes.Read());
        lignes.Close();
        Assert.True(VerificationBase.Verifier(chaine, HoteProduction.Schema, hote.Defar.Moteur.Modele).Conforme);
    }
    // ------------------------------------------------------------------ portage de la mise en production Java (7 décembre 2026)

    [Theory]
    [InlineData("at+jwt", HttpStatusCode.OK)]
    [InlineData("application/at+jwt", HttpStatusCode.OK)]
    [InlineData("JWT", HttpStatusCode.OK)]
    [InlineData("JOSE", HttpStatusCode.Unauthorized)]
    public async Task Le_type_du_jeton_est_facultatif_mais_JWT_ou_at_jwt(string typ, HttpStatusCode attendu)
    {
        var (statut, json, _) = await Appeler("/api/meta/session", hote.Jeton(Fatou, typ: typ));
        Assert.Equal(attendu, statut);
        if (attendu == HttpStatusCode.Unauthorized) Assert.Equal("type de jeton refusé", json!["detail"]!.GetValue<string>());
    }

    [Fact]
    public void L_audience_est_toujours_exigee_a_defaut_le_nom_de_l_application()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        var jwks = Path.GetTempFileName();
        try
        {
            File.WriteAllText(jwks, """{"keys":[]}""");
            Defar.Socle.Securite.AuthentificationOidc.Configurer(services,
                new Defar.Socle.Securite.OptionsOidc { Emetteur = HoteProduction.Emetteur, JwkSetUri = new Uri(jwks).AbsoluteUri }, "conges");
            using var fournisseur = services.BuildServiceProvider();
            var parametres = fournisseur.GetRequiredService<Microsoft.Extensions.Options.IOptionsMonitor<Microsoft.AspNetCore.Authentication.JwtBearer.JwtBearerOptions>>()
                .Get(Defar.Socle.Securite.AuthentificationOidc.Schema).TokenValidationParameters;
            Assert.True(parametres.ValidateAudience);
            Assert.Equal(["conges"], parametres.ValidAudiences);
            Assert.True(parametres.ValidateIssuer);
        }
        finally
        {
            File.Delete(jwks);
        }
    }

    [Fact]
    public async Task Les_metadonnees_de_la_ressource_protegee_viennent_de_l_adresse_publique()
    {
        using var requete = new HttpRequestMessage(HttpMethod.Get, "/.well-known/oauth-protected-resource");
        requete.Headers.Host = "attaquant.test"; // un en-tête Host forgé ne change rien
        var reponse = await client.SendAsync(requete);
        Assert.Equal(HttpStatusCode.OK, reponse.StatusCode);
        var json = JsonNode.Parse(await reponse.Content.ReadAsStringAsync())!;
        Assert.Equal(HoteProduction.AdressePublique, json["resource"]!.GetValue<string>());
        Assert.Equal($"[\"{HoteProduction.Emetteur}\"]", json["authorization_servers"]!.ToJsonString());
        Assert.Equal("gestion-salles", json["resource_name"]!.GetValue<string>());
        Assert.False(json["tls_client_certificate_bound_access_tokens"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Seul_le_retour_oidc_est_encadrable_et_par_l_application_seule()
    {
        using var retour = await client.GetAsync("/oidc/retour");
        Assert.Equal("SAMEORIGIN", retour.Headers.GetValues("X-Frame-Options").Single());
        var politique = retour.Headers.GetValues("Content-Security-Policy").Single();
        Assert.Contains("frame-ancestors 'self'", politique);
        Assert.Contains("frame-src 'self' https://identite.exemple.test;", politique);
        foreach (var chemin in new[] { "/", "/oidc/retour/autre", "/api/meta/public" })
        {
            using var autre = await client.GetAsync(chemin);
            Assert.Equal("DENY", autre.Headers.GetValues("X-Frame-Options").Single());
            Assert.Contains("frame-ancestors 'none'", autre.Headers.GetValues("Content-Security-Policy").Single());
        }
    }

    [Fact]
    public async Task L_annuaire_est_dans_la_base_et_un_porteur_sans_role_n_y_entre_pas()
    {
        var jeton = hote.Jeton(new Dictionary<string, object> { ["preferred_username"] = "A005", ["name"] = "Ousmane Ba", ["roles"] = new[] { "agent" } });
        Assert.Equal(HttpStatusCode.OK, (await Appeler("/api/meta/session", jeton)).Statut);
        var intrus = hote.Jeton(new Dictionary<string, object> { ["preferred_username"] = "X666", ["name"] = "Intrus", ["roles"] = new[] { "admin-du-royaume" } });
        var (statut, json, _) = await Appeler("/api/meta/session", intrus);
        Assert.Equal(HttpStatusCode.OK, statut); // authentifié, sans aucun rôle de l'application
        Assert.Equal("[]", json!["roles"]!.ToJsonString());

        using var connexion = new Npgsql.NpgsqlConnection(Environment.GetEnvironmentVariable("DEFAR_TEST_PG")!);
        connexion.Open();
        using var commande = new Npgsql.NpgsqlCommand(
            $"SELECT \"login\", \"libelle\", \"roles\"::text FROM \"{HoteProduction.Schema}\".\"defar_utilisateur\" WHERE \"login\" IN ('A005', 'X666')", connexion);
        using var lignes = commande.ExecuteReader();
        Assert.True(lignes.Read());
        Assert.Equal(("A005", "Ousmane Ba", "[\"agent\"]"), (lignes.GetString(0), lignes.GetString(1), lignes.GetString(2)));
        Assert.False(lignes.Read());
        Assert.Null(hote.Defar.Moteur.Annuaire.Trouver("X666"));
    }
}

/// <summary>
/// Relecture adverse de l'étape 4 : les réglages OIDC se disent « les mêmes que pour la cible spring-react », mais la
/// tolérance d'horloge (<c>DEFAR_OIDC_TOLERANCE</c>, 60 s par défaut) était figée. Elle se règle désormais, et
/// JwtBearer l'applique.
/// </summary>
public class ToleranceOidcTests
{
    [Theory]
    [InlineData(null, 60_000)]
    [InlineData("", 60_000)]
    [InlineData("60s", 60_000)]
    [InlineData("90", 90_000)]
    [InlineData("2m", 120_000)]
    [InlineData("500ms", 500)]
    [InlineData("PT1M30S", 90_000)]
    [InlineData("0s", 0)]
    public void La_tolerance_se_lit_comme_dans_spring(string? texte, long millisecondes) =>
        Assert.Equal(TimeSpan.FromMilliseconds(millisecondes), Defar.Socle.Securite.OptionsOidc.LireDuree(texte));

    [Theory]
    [InlineData("une minute")]
    [InlineData("-5s")]
    public void Une_tolerance_illisible_arrete_le_demarrage(string texte) =>
        Assert.Contains("DEFAR_OIDC_TOLERANCE", Assert.Throws<InvalidOperationException>(() => Defar.Socle.Securite.OptionsOidc.LireDuree(texte)).Message);

    [Fact]
    public void JwtBearer_applique_la_tolerance_configuree()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        var jwks = Path.GetTempFileName();
        try
        {
            File.WriteAllText(jwks, """{"keys":[]}""");
            Defar.Socle.Securite.AuthentificationOidc.Configurer(services,
                new Defar.Socle.Securite.OptionsOidc { Emetteur = HoteProduction.Emetteur, JwkSetUri = new Uri(jwks).AbsoluteUri, Tolerance = "5m" }, "gestion-salles");
            using var fournisseur = services.BuildServiceProvider();
            var options = fournisseur.GetRequiredService<Microsoft.Extensions.Options.IOptionsMonitor<Microsoft.AspNetCore.Authentication.JwtBearer.JwtBearerOptions>>()
                .Get(Defar.Socle.Securite.AuthentificationOidc.Schema);
            Assert.Equal(TimeSpan.FromMinutes(5), options.TokenValidationParameters.ClockSkew);
        }
        finally
        {
            File.Delete(jwks);
        }
    }
}

/// <summary>Démarrage refusé : production sans émetteur, base qui ne correspond pas au modèle.</summary>
public class DemarrageProductionTests
{
    [Fact]
    public void Sans_emetteur_OIDC_la_production_refuse_de_demarrer()
    {
        var dossier = Directory.CreateTempSubdirectory("defar-sans-oidc-").FullName;
        try
        {
            Directory.CreateDirectory(Path.Combine(dossier, "defar"));
            File.WriteAllText(Path.Combine(dossier, "defar", "modele.json"), Depot.ModeleResolu("gestion-salles"));
            var builder = HoteEssaiTests.Constructeur(dossier, "Production");
            var erreur = Assert.Throws<InvalidOperationException>(() => builder.AddDefar());
            Assert.Contains("émetteur OIDC absent", erreur.Message);
        }
        finally
        {
            Directory.Delete(dossier, recursive: true);
        }
    }

    [Fact]
    public void Une_base_derivee_arrete_le_demarrage_avec_la_liste_des_ecarts()
    {
        const string schema = "defar_demarrage_derive";
        using var base_ = new BasePostgres(schema);
        var texte = Depot.ModeleResolu("gestion-salles");
        var modele = ChargeurModele.Charger(texte);
        base_.CreerSchema(modele);
        base_.Executer("ALTER TABLE \"reservations_salle\" ALTER COLUMN \"capacite\" TYPE text");
        var options = new OptionsDefar { ChaineConnexion = Environment.GetEnvironmentVariable("DEFAR_TEST_PG"), Schema = schema, AppliquerMigrations = false };
        var erreur = Assert.Throws<ErreurMigration>(() =>
            ExtensionsDefar.PreparerBase(modele, options, Path.GetTempPath(), Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance));
        Assert.Contains("1 écart(s)", erreur.Message);
        Assert.Contains("reservations_salle.capacite : type « text » au lieu de « bigint »", erreur.Message);
    }
}
