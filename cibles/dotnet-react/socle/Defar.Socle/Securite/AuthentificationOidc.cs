using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Defar.Socle.Api;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;

namespace Defar.Socle.Securite;

/// <summary>
/// Réglages OIDC de la production (section <c>Defar:Oidc</c>, à défaut les variables <c>DEFAR_OIDC_*</c>, les mêmes
/// que pour la cible spring-react) : émetteur (obligatoire hors essai), clés de signature si elles ne se découvrent
/// pas par l'émetteur (<c>https:</c>, <c>http:</c> ou <c>file:</c>), client public et portée publiés au client web,
/// audiences exigées.
/// </summary>
public sealed class OptionsOidc
{
    public string? Emetteur { get; set; }
    public string? JwkSetUri { get; set; }
    public string? ClientId { get; set; }
    public string Scope { get; set; } = "openid profile";

    /// <summary>
    /// Audiences admises, séparées par des virgules (<c>DEFAR_OIDC_AUDIENCES</c>) ; aucune : le nom de l'application.
    /// L'audience est toujours exigée (contrat-api.md, « Authentification »).
    /// </summary>
    public string? Audiences { get; set; }

    /// <summary>Types admis dans l'en-tête <c>typ</c> d'un jeton, quand il est présent (RFC 9068 pour <c>at+jwt</c>).</summary>
    public static readonly IReadOnlyList<string> TypesAdmis = ["JWT", "at+jwt", "application/at+jwt"];

    /// <summary>
    /// Écart d'horloge toléré avec l'émetteur sur les dates du jeton (<c>exp</c>, <c>nbf</c>) : <c>DEFAR_OIDC_TOLERANCE</c>,
    /// comme la cible spring-react (<c>60s</c> par défaut ; <c>90s</c>, <c>2m</c>, <c>500ms</c>, <c>PT1M</c> ou un nombre
    /// de secondes).
    /// </summary>
    public string? Tolerance { get; set; }

    public TimeSpan DureeTolerance => LireDuree(Tolerance);

    /// <summary>Durée écrite comme dans la configuration Spring (<c>60s</c>, <c>2m</c>, <c>500ms</c>, ISO 8601 <c>PT60S</c>) ou en secondes.</summary>
    public static TimeSpan LireDuree(string? texte)
    {
        var t = (texte ?? "").Trim();
        if (t.Length == 0) return TimeSpan.FromSeconds(60);
        TimeSpan duree;
        var m = System.Text.RegularExpressions.Regex.Match(t, "^([0-9]+)(ms|s|m|h)?$");
        if (m.Success)
        {
            var n = long.Parse(m.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture);
            duree = m.Groups[2].Value switch
            {
                "ms" => TimeSpan.FromMilliseconds(n),
                "m" => TimeSpan.FromMinutes(n),
                "h" => TimeSpan.FromHours(n),
                _ => TimeSpan.FromSeconds(n),
            };
        }
        else if (t.StartsWith('P') || t.StartsWith('p'))
        {
            try { duree = System.Xml.XmlConvert.ToTimeSpan(t.ToUpperInvariant()); }
            catch (FormatException) { throw new InvalidOperationException($"DEFAR_OIDC_TOLERANCE : durée illisible « {texte} »"); }
        }
        else throw new InvalidOperationException($"DEFAR_OIDC_TOLERANCE : durée illisible « {texte} » (60s, 2m, PT1M)");
        if (duree < TimeSpan.Zero) throw new InvalidOperationException("DEFAR_OIDC_TOLERANCE : une durée positive est attendue");
        return duree;
    }

    public IReadOnlyList<string> ListeAudiences =>
        (Audiences ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    /// <summary>Audiences exigées : celles de la configuration, à défaut le nom de l'application.</summary>
    public IReadOnlyList<string> AudiencesExigees(string nomApplication) => ListeAudiences.Count > 0 ? ListeAudiences : [nomApplication];
}

/// <summary>Une personne déclarée par la configuration (<c>Defar:Annuaire</c>) : connue de l'annuaire avant de s'être présentée.</summary>
public sealed class PersonneConfiguree
{
    public string Login { get; set; } = "";
    public string? Libelle { get; set; }
    public List<string> Roles { get; set; } = [];
}

/// <summary>
/// Serveur de ressources OIDC (contrat d'API, « Authentification ») : le jeton porteur est vérifié par
/// <c>JwtBearer</c> dans l'habillage HTTP (<see cref="Verifier"/>), avant que le routeur ne résolve la requête ;
/// le routeur ne fait que lire le verdict (refus : <c>401</c> avec la raison). L'identité vient des revendications :
/// identifiant de connexion (<c>auth.user.claim</c>, à défaut <c>preferred_username</c>), libellé (<c>name</c>), rôles
/// applicatifs (<c>auth.rolesClaim</c>, chemin pointé ; à défaut <c>roles</c>, sinon <c>realm_access.roles</c>), dont
/// seuls ceux de l'application sont gardés. Le jeton identifie ; le modèle autorise. Chaque utilisateur authentifié est
/// inscrit dans l'annuaire (libellé et rôles du dernier jeton).
/// </summary>
public sealed class AuthentificationOidc(MoteurDonnees moteur, string? adresseMetadonnees = null) : IAuthentification
{
    public const string Schema = JwtBearerDefaults.AuthenticationScheme;

    /// <summary>Chemin des métadonnées de la ressource protégée (RFC 9728).</summary>
    public const string CheminMetadonnees = "/.well-known/oauth-protected-resource";

    /// <summary>
    /// Défi du <c>401</c> : <c>Bearer</c>, avec l'adresse des métadonnées de la ressource protégée (RFC 9728) quand l'adresse
    /// publique de l'application est configurée (jamais déduite de l'en-tête <c>Host</c> d'une requête).
    /// </summary>
    public string Defi => adresseMetadonnees is null ? "Bearer" : $"Bearer resource_metadata=\"{adresseMetadonnees}\"";

    /// <summary>Adresse des métadonnées RFC 9728 d'après l'adresse publique (<c>https://app.exemple.org</c>) ; <c>null</c> sans elle.</summary>
    public static string? AdresseDesMetadonnees(string? adressePublique) =>
        string.IsNullOrWhiteSpace(adressePublique) ? null : adressePublique.Trim().TrimEnd('/') + CheminMetadonnees;

    /// <summary>
    /// Métadonnées de la ressource protégée (RFC 9728) : la ressource (adresse publique, à défaut l'origine de la requête),
    /// l'émetteur, le nom de l'application ; jeton porté par l'en-tête seulement, sans lien avec un certificat client.
    /// </summary>
    public static JsonObject Metadonnees(string ressource, string emetteur, string nomApplication) => new()
    {
        ["resource"] = ressource,
        ["authorization_servers"] = new JsonArray(emetteur),
        ["resource_name"] = nomApplication,
        ["bearer_methods_supported"] = new JsonArray("header"),
        ["tls_client_certificate_bound_access_tokens"] = false,
    };

    public Session? Authentifier(Requete requete)
    {
        if (requete.Jeton is not { } jeton) return null;
        if (!jeton.Valide) throw new ErreurAuthentification(jeton.Echec ?? "jeton refusé");
        var charge = Charge(jeton.Brut);
        var modele = moteur.Modele;
        var revendication = modele.App.Auth.User?.Claim ?? "preferred_username";
        if (Chemin(charge, revendication) is not JsonValue v || !v.TryGetValue<string>(out var login) || login.Length == 0)
            throw new ErreurAuthentification($"le jeton ne porte pas l'identifiant de connexion (revendication « {revendication} »)");
        var libelle = Chemin(charge, "name") is JsonValue n && n.TryGetValue<string>(out var nom) && nom.Length > 0 ? nom : login;
        var source = modele.App.Auth.RolesClaim is { } declaree
            ? Chemin(charge, declaree)
            : Chemin(charge, "roles") ?? Chemin(charge, "realm_access.roles");
        var lus = source switch
        {
            JsonArray liste => liste.Select(r => r is JsonValue rv && rv.TryGetValue<string>(out var t) ? t : null).OfType<string>().ToList(),
            JsonValue seul when seul.TryGetValue<string>(out var t) => [t],
            _ => [],
        };
        var roles = lus.Where(modele.Roles.ContainsKey).Distinct(StringComparer.Ordinal).ToList();
        moteur.Annuaire.Presenter(new PersonneAnnuaire(login, libelle, roles));
        return moteur.Session(login, libelle, roles);
    }

    /// <summary>Charge utile d'un jeton déjà vérifié (JSON du deuxième segment).</summary>
    private static JsonObject Charge(string brut)
    {
        try
        {
            var jeton = new JsonWebToken(brut);
            return Valeurs.LireNoeud(Encoding.UTF8.GetString(Base64UrlEncoder.DecodeBytes(jeton.EncodedPayload))) as JsonObject
                   ?? throw new ErreurAuthentification("jeton illisible");
        }
        catch (Exception e) when (e is ArgumentException or JsonException or FormatException or SecurityTokenException)
        {
            throw new ErreurAuthentification("jeton illisible");
        }
    }

    /// <summary>Valeur d'une revendication par son chemin pointé (<c>realm_access.roles</c>) ; un nom qui contient un point est d'abord cherché tel quel.</summary>
    private static JsonNode? Chemin(JsonObject charge, string chemin)
    {
        if (charge.TryGetPropertyValue(chemin, out var direct)) return direct;
        JsonNode? courant = charge;
        foreach (var segment in chemin.Split('.'))
        {
            if (courant is not JsonObject o || !o.TryGetPropertyValue(segment, out courant)) return null;
        }
        return courant;
    }

    // ------------------------------------------------------------------ JwtBearer

    /// <summary>
    /// Inscrit la vérification des jetons (<c>AddJwtBearer</c>) : émetteur exigé ; clés découvertes par l'émetteur
    /// (<c>/.well-known/openid-configuration</c>), ou lues à l'adresse <c>JwkSetUri</c> (rafraîchies), ou dans un
    /// fichier JWKS (<c>file:</c>) ; dates contrôlées (tolérance <see cref="OptionsOidc.Tolerance"/>, 60 s par défaut), expiration exigée ; audience toujours
    /// exigée (configurée, à défaut le nom de l'application) ; en-tête <c>typ</c> facultatif, sinon <c>JWT</c> ou <c>at+jwt</c>.
    /// </summary>
    public static void Configurer(IServiceCollection services, OptionsOidc oidc, string nomApplication)
    {
        var emetteur = oidc.Emetteur ?? throw new InvalidOperationException("émetteur OIDC absent (DEFAR_OIDC_ISSUER)");
        var audiences = oidc.AudiencesExigees(nomApplication);
        services.AddAuthentication(Schema).AddJwtBearer(Schema, o =>
        {
            o.MapInboundClaims = false;
            o.RequireHttpsMetadata = emetteur.StartsWith("https://", StringComparison.OrdinalIgnoreCase);
            o.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = emetteur,
                ValidateAudience = true,
                ValidAudiences = audiences,
                // typ facultatif ; présent, il vaut JWT ou at+jwt (RFC 9068).
                TypeValidator = (type, _, _) => string.IsNullOrEmpty(type) || OptionsOidc.TypesAdmis.Contains(type, StringComparer.OrdinalIgnoreCase)
                    ? type
                    : throw new SecurityTokenInvalidTypeException($"type de jeton refusé : {type}") { InvalidType = type },
                ValidateLifetime = true,
                RequireExpirationTime = true,
                ClockSkew = oidc.DureeTolerance,
                ValidateIssuerSigningKey = true,
                RequireSignedTokens = true,
            };
            var jwks = oidc.JwkSetUri;
            if (string.IsNullOrWhiteSpace(jwks)) o.Authority = emetteur;
            else if (jwks.StartsWith("file:", StringComparison.OrdinalIgnoreCase) || !jwks.Contains("://", StringComparison.Ordinal))
            {
                var chemin = jwks.StartsWith("file:", StringComparison.OrdinalIgnoreCase) ? new Uri(jwks).LocalPath : jwks;
                o.TokenValidationParameters.IssuerSigningKeys = new JsonWebKeySet(File.ReadAllText(chemin)).GetSigningKeys();
            }
            else
                o.ConfigurationManager = new ConfigurationManager<OpenIdConnectConfiguration>(jwks, new RecuperateurJwks(emetteur),
                    new HttpDocumentRetriever { RequireHttps = jwks.StartsWith("https://", StringComparison.OrdinalIgnoreCase) });
        });
    }

    /// <summary>
    /// Vérifie le jeton porteur de la requête HTTP par <c>JwtBearer</c> ; <c>null</c> si l'en-tête <c>Authorization</c>
    /// ne porte pas de jeton porteur.
    /// </summary>
    public static async Task<ResultatJeton?> Verifier(HttpContext contexte)
    {
        var entete = contexte.Request.Headers.Authorization.ToString();
        if (!entete.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return null;
        var brut = entete[7..].Trim();
        if (brut.Length == 0) return new ResultatJeton(brut, false, "jeton porteur vide");
        var resultat = await contexte.AuthenticateAsync(Schema);
        return resultat.Succeeded ? new ResultatJeton(brut, true) : new ResultatJeton(brut, false, Raison(resultat.Failure));
    }

    /// <summary>Raison d'un refus, en français, pour le <c>detail</c> du <c>401</c>.</summary>
    public static string Raison(Exception? erreur) => erreur switch
    {
        SecurityTokenExpiredException => "jeton expiré",
        SecurityTokenNotYetValidException => "jeton pas encore valide",
        SecurityTokenNoExpirationException => "jeton sans date d'expiration",
        SecurityTokenInvalidIssuerException => "émetteur du jeton refusé",
        SecurityTokenInvalidAudienceException => "audience du jeton refusée",
        SecurityTokenInvalidTypeException => "type de jeton refusé",
        SecurityTokenSignatureKeyNotFoundException or SecurityTokenInvalidSignatureException => "signature du jeton invalide",
        SecurityTokenMalformedException or ArgumentException => "jeton illisible",
        InvalidOperationException => "clés de l'émetteur indisponibles",
        _ => "jeton refusé",
    };

    /// <summary>Lit un JWKS publié à une adresse comme une configuration OIDC (clés de signature, émetteur configuré).</summary>
    private sealed class RecuperateurJwks(string emetteur) : IConfigurationRetriever<OpenIdConnectConfiguration>
    {
        public async Task<OpenIdConnectConfiguration> GetConfigurationAsync(string address, IDocumentRetriever retriever, CancellationToken cancel)
        {
            var jwks = new JsonWebKeySet(await retriever.GetDocumentAsync(address, cancel));
            var configuration = new OpenIdConnectConfiguration { Issuer = emetteur, JsonWebKeySet = jwks };
            foreach (var cle in jwks.GetSigningKeys()) configuration.SigningKeys.Add(cle);
            return configuration;
        }
    }
}
