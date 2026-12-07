using System.Reflection;
using System.Text.Json.Nodes;
using Defar.Socle.Api;
using Defar.Socle.Donnees;
using Defar.Socle.Essai;
using Defar.Socle.Ilots;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;
using Defar.Socle.Processus;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Npgsql;

namespace Defar.Socle.Configuration;

/// <summary>
/// Réglages d'une application fabriquée (section <c>Defar</c> de la configuration ; variables d'environnement
/// <c>Defar__Dossier</c>…). La chaîne de connexion est <c>ConnectionStrings:Defar</c>, à défaut <c>DEFAR_PG</c>.
/// </summary>
public sealed class OptionsDefar
{
    /// <summary>Dossier du modèle résolu (<c>modele.json</c>) et, en mode essai, du jeu d'essai (<c>essai.json</c>) ; relatif au dossier de l'application.</summary>
    public string Dossier { get; set; } = "defar";

    /// <summary>Schéma PostgreSQL des tables de l'application.</summary>
    public string Schema { get; set; } = "defar";

    /// <summary>Chaîne de connexion Npgsql.</summary>
    public string? ChaineConnexion { get; set; }

    /// <summary>
    /// Origines admises par CORS hors essai (<c>Defar:CorsOrigines</c>, à défaut <c>DEFAR_CORS_ORIGINES</c>, liste
    /// séparée par des virgules) ; aucune par défaut. En mode essai, toute origine est admise, comme la référence.
    /// </summary>
    public string? CorsOrigines { get; set; }

    /// <summary>Assemblages où chercher les îlots (<c>[Ilot]</c>), en plus de l'assemblage d'entrée.</summary>
    public List<Assembly> AssemblagesIlots { get; } = [];
}

/// <summary>Le socle d'une application démarrée : moteur de données, mode essai s'il est actif, routeur de l'API.</summary>
public sealed record ApplicationDefar(MoteurDonnees Moteur, ModeEssai? Essai, Routeur Routeur);

/// <summary>
/// Branchement du socle dans une application ASP.NET Core : <c>builder.AddDefar()</c> puis <c>app.MapDefar()</c>.
/// Le mode essai n'est actif que dans l'environnement <c>Essai</c> (<c>ASPNETCORE_ENVIRONMENT=Essai</c>) ; il
/// refuse de démarrer si une configuration OIDC de production est présente. Hors essai, l'authentification est
/// celle de la production (jeton porteur OIDC : étape 4 du chantier ; d'ici là, toute route authentifiée répond
/// <c>401</c>).
/// </summary>
public static class ExtensionsDefar
{
    public const string EnvironnementEssai = "Essai";

    /// <summary>Variables qui désignent une configuration OIDC de production (refusées en mode essai).</summary>
    public static readonly string[] VariablesOidc = ["DEFAR_OIDC_ISSUER", "DEFAR_OIDC_JWK_SET_URI"];

    public static WebApplicationBuilder AddDefar(this WebApplicationBuilder builder, Action<OptionsDefar>? configurer = null)
    {
        var options = new OptionsDefar();
        builder.Configuration.GetSection("Defar").Bind(options);
        options.ChaineConnexion ??= builder.Configuration.GetConnectionString("Defar") ?? Environment.GetEnvironmentVariable("DEFAR_PG");
        options.CorsOrigines ??= Environment.GetEnvironmentVariable("DEFAR_CORS_ORIGINES");
        configurer?.Invoke(options);
        var essai = builder.Environment.IsEnvironment(EnvironnementEssai);
        if (essai)
        {
            var oidc = VariablesOidc.Where(v => !string.IsNullOrEmpty(builder.Configuration[v] ?? Environment.GetEnvironmentVariable(v)))
                .Concat(builder.Configuration.GetSection("Defar:Oidc").GetChildren().Where(c => !string.IsNullOrEmpty(c.Value)).Select(c => c.Path))
                .ToList();
            if (oidc.Count > 0)
                throw new InvalidOperationException(
                    $"mode essai refusé : une configuration OIDC de production est présente ({string.Join(", ", oidc)})");
        }
        if (string.IsNullOrWhiteSpace(options.ChaineConnexion))
            throw new InvalidOperationException("chaîne de connexion absente : ConnectionStrings:Defar ou DEFAR_PG");

        var dossier = Path.IsPathRooted(options.Dossier) ? options.Dossier : Path.Combine(builder.Environment.ContentRootPath, options.Dossier);
        var texteModele = File.ReadAllText(Path.Combine(dossier, "modele.json"));
        var source = JsonNode.Parse(texteModele)!.AsObject();
        var modele = ChargeurModele.Charger(texteModele);
        JsonObject? jeuEssai = essai ? JsonNode.Parse(File.ReadAllText(Path.Combine(dossier, "essai.json")))!.AsObject() : null;

        var services = builder.Services;
        services.AddSingleton(options);
        services.AddSingleton(modele);
        services.AddSingleton(provider =>
        {
            var constructeur = new NpgsqlDataSourceBuilder(options.ChaineConnexion + $";Search Path={options.Schema}");
            return constructeur.Build();
        });
        services.AddSingleton(provider =>
        {
            var assemblages = new List<Assembly>(options.AssemblagesIlots);
            if (Assembly.GetEntryAssembly() is { } entree) assemblages.Add(entree);
            return RegistreIlots.Recenser(modele, assemblages, essai, [MoteurDonnees.AttenteDecision]);
        });
        services.AddSingleton(provider =>
        {
            var moteur = new MoteurDonnees(modele, new Magasin(modele, provider.GetRequiredService<NpgsqlDataSource>()),
                provider.GetRequiredService<RegistreIlots>());
            MoteurProcessus.Installer(moteur);
            return moteur;
        });
        services.AddHostedService<ReprisePeriodique>();
        services.AddSingleton(provider =>
        {
            var moteur = provider.GetRequiredService<MoteurDonnees>();
            var api = new ApiDefar(moteur, source, essai);
            if (jeuEssai is null) return new ApplicationDefar(moteur, null, ApiDefar.Routeur(api, new SansAuthentification(), essai: false));
            var modeEssai = new ModeEssai(moteur, jeuEssai);
            return new ApplicationDefar(moteur, modeEssai, ApiDefar.Routeur(api, modeEssai, essai: true, modeEssai.Ajouter));
        });
        return builder;
    }

    /// <summary>
    /// Sert l'API sous <c>/api/</c> et la sonde <c>/sante</c> par une route attrape-tout qui confie la requête au
    /// <see cref="Routeur"/>. En mode essai, le schéma est recréé et le jeu d'essai chargé au démarrage.
    /// </summary>
    public static WebApplication MapDefar(this WebApplication app)
    {
        var options = app.Services.GetRequiredService<OptionsDefar>();
        var essai = app.Environment.IsEnvironment(EnvironnementEssai);
        var journal = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Defar");
        if (essai)
        {
            journal.LogWarning("MODE ESSAI : authentification Basic par persona, jeu d'essai, schéma « {Schema} » recréé. Jamais en production.", options.Schema);
            RecreerSchema(app.Services.GetRequiredService<ModeleResolu>(), options);
            var refs = app.Services.GetRequiredService<ApplicationDefar>().Essai!.Charger();
            journal.LogInformation("Jeu d'essai chargé ({Nombre} enregistrements nommés).", refs.Count);
        }
        var routeur = app.Services.GetRequiredService<ApplicationDefar>().Routeur;

        var origines = (options.CorsOrigines ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        app.Use(async (contexte, suite) =>
        {
            var entetes = contexte.Response.Headers;
            entetes["X-Content-Type-Options"] = "nosniff";
            entetes["X-Frame-Options"] = "DENY";
            entetes["Referrer-Policy"] = "same-origin";
            // CORS : ouvert en essai (l'origine reçue, sinon *), fermé hors essai sauf origines déclarées.
            var origine = contexte.Request.Headers.Origin.FirstOrDefault();
            var admise = essai || (origine is not null && origines.Contains(origine));
            if (admise)
            {
                entetes.AccessControlAllowOrigin = origine ?? "*";
                entetes.AccessControlAllowHeaders = "authorization, content-type";
                entetes.AccessControlAllowMethods = "GET, POST, PATCH, DELETE, OPTIONS";
                entetes.Vary = "origin";
                if (HttpMethods.IsOptions(contexte.Request.Method))
                {
                    contexte.Response.StatusCode = StatusCodes.Status204NoContent;
                    return;
                }
            }
            await suite(contexte);
        });
        app.Map("/api/{**reste}", (HttpContext contexte) => Servir(routeur, contexte));
        app.Map("/sante", (HttpContext contexte) => Servir(routeur, contexte));
        return app;
    }

    /// <summary>Mode essai : supprime et recrée le schéma PostgreSQL de l'application d'après le modèle.</summary>
    public static void RecreerSchema(ModeleResolu modele, OptionsDefar options)
    {
        using var connexion = new NpgsqlConnection(options.ChaineConnexion);
        connexion.Open();
        void Executer(string sql)
        {
            using var commande = new NpgsqlCommand(sql, connexion);
            commande.ExecuteNonQuery();
        }
        var schema = NomsSql.Guillemets(options.Schema);
        Executer($"DROP SCHEMA IF EXISTS {schema} CASCADE");
        Executer($"CREATE SCHEMA {schema}");
        Executer($"SET search_path TO {schema}");
        foreach (var instruction in SchemaSql.Instructions(modele)) Executer(instruction);
    }

    /// <summary>Traduit la requête HTTP pour le routeur, puis écrit sa réponse.</summary>
    public static async Task Servir(Routeur routeur, HttpContext contexte)
    {
        var requete = await LireRequete(contexte);
        var reponse = await Task.Run(() => routeur.Traiter(requete));
        var http = contexte.Response;
        http.StatusCode = reponse.Statut;
        foreach (var (nom, valeur) in reponse.Entetes ?? new Dictionary<string, string>()) http.Headers[nom] = valeur;
        if (reponse.TypeContenu is not null) http.ContentType = reponse.TypeContenu;
        var octets = reponse.OctetsDuCorps();
        if (octets.Length > 0) await http.Body.WriteAsync(octets);
    }

    private static async Task<Requete> LireRequete(HttpContext contexte)
    {
        var http = contexte.Request;
        // Un paramètre répété vaut sa dernière valeur, comme la référence (contrat-api.md, « Paramètres d'une liste »).
        var parametres = http.Query.ToDictionary(p => p.Key, p => (string?)p.Value.LastOrDefault(), StringComparer.Ordinal);
        FichierRecu? fichier = null;
        var formulaire = new Dictionary<string, string>(StringComparer.Ordinal);
        byte[]? corps = null;
        if (http.HasFormContentType)
        {
            var form = await http.ReadFormAsync();
            foreach (var (cle, valeur) in form) formulaire[cle] = valeur.ToString();
            if (form.Files.GetFile("file") is { } f)
            {
                using var flux = new MemoryStream();
                await f.CopyToAsync(flux);
                fichier = new FichierRecu(f.FileName, string.IsNullOrEmpty(f.ContentType) ? "application/octet-stream" : f.ContentType, flux.ToArray());
            }
        }
        else
        {
            using var flux = new MemoryStream();
            await http.Body.CopyToAsync(flux);
            corps = flux.ToArray();
        }
        return new Requete
        {
            Methode = http.Method.ToUpperInvariant(),
            Chemin = http.Path.Value ?? "/",
            Parametres = parametres,
            Corps = corps,
            TypeContenu = http.ContentType,
            Autorisation = http.Headers.Authorization.FirstOrDefault(),
            Fichier = fichier,
            Formulaire = formulaire,
        };
    }
}
