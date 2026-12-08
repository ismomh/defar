using System.Reflection;
using System.Text.Json.Nodes;
using Defar.Socle.Api;
using Defar.Socle.Donnees;
using Defar.Socle.Essai;
using Defar.Socle.Ilots;
using Defar.Socle.Json;
using Defar.Socle.Migrations;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;
using Defar.Socle.Processus;
using Defar.Socle.Securite;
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

    /// <summary>
    /// Dossier des migrations (<c>V&lt;n&gt;__&lt;nom&gt;.sql</c>), relatif au dossier de l'application ; hors essai, celles
    /// qui ne sont pas encore dans la table de suivi sont appliquées au démarrage.
    /// </summary>
    public string Migrations { get; set; } = "migrations";

    /// <summary>Hors essai : appliquer les migrations en attente au démarrage (vrai par défaut).</summary>
    public bool AppliquerMigrations { get; set; } = true;

    /// <summary>Hors essai : comparer la base au schéma du modèle au démarrage et refuser de démarrer sur un écart (vrai par défaut).</summary>
    public bool VerifierBase { get; set; } = true;

    /// <summary>Production : vérification des jetons porteurs (section <c>Defar:Oidc</c>, à défaut <c>DEFAR_OIDC_*</c>).</summary>
    public OptionsOidc Oidc { get; set; } = new();

    /// <summary>Production : personnes connues de l'annuaire avant de s'être présentées (<c>Defar:Annuaire</c>).</summary>
    public List<PersonneConfiguree> Annuaire { get; set; } = [];

    /// <summary>
    /// Production : délai avant de réécrire dans l'annuaire une personne inchangée (<c>Defar:AnnuaireRafraichissement</c>, à
    /// défaut <c>DEFAR_ANNUAIRE_RAFRAICHISSEMENT</c> ; <c>5m</c> par défaut).
    /// </summary>
    public string? AnnuaireRafraichissement { get; set; }

    /// <summary>
    /// Production : durée après la dernière connexion au-delà de laquelle une personne est oubliée de l'annuaire
    /// (<c>Defar:AnnuaireConservation</c>, à défaut <c>DEFAR_ANNUAIRE_CONSERVATION</c> ; sans limite par défaut).
    /// </summary>
    public string? AnnuaireConservation { get; set; }

    /// <summary>
    /// Adresse publique de l'application (<c>Defar:AdressePublique</c>, à défaut <c>DEFAR_ADRESSE_PUBLIQUE</c>,
    /// <c>https://…</c>) : ressource des métadonnées RFC 9728 et adresse qu'en donne <c>WWW-Authenticate</c>. Sans elle,
    /// elles sont déduites de la requête.
    /// </summary>
    public string? AdressePublique { get; set; }
}

/// <summary>Le socle d'une application démarrée : moteur de données, mode essai s'il est actif, routeur de l'API.</summary>
public sealed record ApplicationDefar(MoteurDonnees Moteur, ModeEssai? Essai, Routeur Routeur)
{
    /// <summary>Production avec OIDC : les jetons porteurs sont vérifiés par <c>JwtBearer</c> avant le routeur.</summary>
    public bool Oidc => Routeur.Authentification is AuthentificationOidc;
}

/// <summary>
/// Branchement du socle dans une application ASP.NET Core : <c>builder.AddDefar()</c> puis <c>app.MapDefar()</c>.
/// Le mode essai n'est actif que dans l'environnement <c>Essai</c> (<c>ASPNETCORE_ENVIRONMENT=Essai</c>) ; il
/// refuse de démarrer si une configuration OIDC de production est présente. Hors essai, l'authentification est
/// celle de la production : jeton porteur OIDC (<see cref="AuthentificationOidc"/>) ; sans émetteur configuré, le
/// démarrage est refusé, sauf <c>Defar:SansAuthentification=true</c> (toute route authentifiée répond alors <c>401</c>).
/// Hors essai encore, les migrations en attente sont appliquées et la base vérifiée au démarrage.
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
        string? Variable(string nom) => builder.Configuration[nom] ?? Environment.GetEnvironmentVariable(nom);
        options.Oidc.Emetteur ??= Variable("DEFAR_OIDC_ISSUER");
        options.Oidc.JwkSetUri ??= Variable("DEFAR_OIDC_JWK_SET_URI");
        options.Oidc.ClientId ??= Variable("DEFAR_OIDC_CLIENT_ID");
        options.Oidc.Audiences ??= Variable("DEFAR_OIDC_AUDIENCES");
        options.Oidc.Tolerance ??= Variable("DEFAR_OIDC_TOLERANCE");
        options.AnnuaireRafraichissement ??= Variable("DEFAR_ANNUAIRE_RAFRAICHISSEMENT");
        options.AnnuaireConservation ??= Variable("DEFAR_ANNUAIRE_CONSERVATION");
        options.AdressePublique ??= Variable("DEFAR_ADRESSE_PUBLIQUE");
        if (Variable("DEFAR_OIDC_SCOPE") is { Length: > 0 } portee && builder.Configuration["Defar:Oidc:Scope"] is null) options.Oidc.Scope = portee;
        configurer?.Invoke(options);
        var essai = builder.Environment.IsEnvironment(EnvironnementEssai);
        if (essai)
        {
            var presente = VariablesOidc.Where(v => !string.IsNullOrEmpty(builder.Configuration[v] ?? Environment.GetEnvironmentVariable(v)))
                .Concat(builder.Configuration.GetSection("Defar:Oidc").GetChildren().Where(c => !string.IsNullOrEmpty(c.Value)).Select(c => c.Path))
                .ToList();
            if (presente.Count > 0)
                throw new InvalidOperationException(
                    $"mode essai refusé : une configuration OIDC de production est présente ({string.Join(", ", presente)})");
        }
        if (string.IsNullOrWhiteSpace(options.ChaineConnexion))
            throw new InvalidOperationException("chaîne de connexion absente : ConnectionStrings:Defar ou DEFAR_PG");
        var reglagesAnnuaire = ReglagesAnnuaire.Lire(options.AnnuaireRafraichissement, options.AnnuaireConservation);
        var oidc = !essai && !string.IsNullOrWhiteSpace(options.Oidc.Emetteur);
        if (!essai && !oidc && !builder.Configuration.GetValue<bool>("Defar:SansAuthentification"))
            throw new InvalidOperationException(
                "émetteur OIDC absent (DEFAR_OIDC_ISSUER ou Defar:Oidc:Emetteur) : hors essai, les appels s'authentifient par un jeton porteur");
        var dossier = Path.IsPathRooted(options.Dossier) ? options.Dossier : Path.Combine(builder.Environment.ContentRootPath, options.Dossier);
        var texteModele = File.ReadAllText(Path.Combine(dossier, "modele.json"));
        var source = JsonNode.Parse(texteModele)!.AsObject();
        var modele = ChargeurModele.Charger(texteModele);
        JsonObject? jeuEssai = essai ? JsonNode.Parse(File.ReadAllText(Path.Combine(dossier, "essai.json")))!.AsObject() : null;
        if (oidc) AuthentificationOidc.Configurer(builder.Services, options.Oidc, modele.App.Name);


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
            var magasin = new Magasin(modele, provider.GetRequiredService<NpgsqlDataSource>());
            var horloge = new Horloge();
            // À l'essai, l'annuaire est celui des personas (en mémoire) ; en production, la table defar_utilisateur.
            var annuaire = essai ? new Annuaire() : new AnnuairePersistant(magasin, horloge, reglagesAnnuaire);
            var moteur = new MoteurDonnees(modele, magasin, provider.GetRequiredService<RegistreIlots>(), annuaire, horloge);
            MoteurProcessus.Installer(moteur);
            if (!essai)
                foreach (var personne in options.Annuaire.Where(p => p.Login.Length > 0))
                    moteur.Annuaire.Inscrire(new PersonneAnnuaire(personne.Login, personne.Libelle ?? personne.Login,
                        personne.Roles.Where(modele.Roles.ContainsKey).Distinct(StringComparer.Ordinal).ToList()));
            return moteur;
        });
        services.AddHostedService<ReprisePeriodique>();
        services.AddSingleton(provider =>
        {
            var moteur = provider.GetRequiredService<MoteurDonnees>();
            var publication = oidc
                ? new Objet { ["mode"] = "oidc", ["issuer"] = options.Oidc.Emetteur, ["clientId"] = options.Oidc.ClientId, ["scope"] = options.Oidc.Scope }
                : null;
            var api = new ApiDefar(moteur, source, essai, publication);
            if (jeuEssai is null)
                return new ApplicationDefar(moteur, null,
                    ApiDefar.Routeur(api, oidc ? new AuthentificationOidc(moteur, AuthentificationOidc.AdresseDesMetadonnees(options.AdressePublique))
                        : new SansAuthentification(), essai: false));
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
        var modele = app.Services.GetRequiredService<ModeleResolu>();
        if (essai)
        {
            journal.LogWarning("MODE ESSAI : authentification Basic par persona, jeu d'essai, schéma « {Schema} » recréé. Jamais en production.", options.Schema);
            RecreerSchema(modele, options);
            var refs = app.Services.GetRequiredService<ApplicationDefar>().Essai!.Charger();
            journal.LogInformation("Jeu d'essai chargé ({Nombre} enregistrements nommés).", refs.Count);
        }
        else PreparerBase(modele, options, app.Environment.ContentRootPath, journal);
        var defar = app.Services.GetRequiredService<ApplicationDefar>();
        var routeur = defar.Routeur;
        var oidc = defar.Oidc;
        var politique = essai ? null : PolitiqueDeContenu(options.Oidc.Emetteur);
        var politiqueRetour = essai ? null : PolitiqueDeContenu(options.Oidc.Emetteur, encadrableParLApplication: true);
        if (!essai && app.Services.GetRequiredService<MoteurDonnees>().Annuaire is AnnuairePersistant persistant)
            journal.LogInformation("Annuaire : table « {Table} » ; {Declarees} personne(s) déclarée(s) ; rafraîchissement {Rafraichissement} ; conservation {Conservation}.",
                SchemaSql.TableUtilisateurs, options.Annuaire.Count(p => p.Login.Length > 0), persistant.Reglages.Rafraichissement,
                persistant.Reglages.Conservation?.ToString() ?? "sans limite");

        var origines = (options.CorsOrigines ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        app.Use(async (contexte, suite) =>
        {
            var entetes = contexte.Response.Headers;
            entetes["X-Content-Type-Options"] = "nosniff";
            // Seul /oidc/retour (retour du fournisseur d'identité, aussi dans le cadre caché du renouvellement silencieux)
            // peut être encadré, et par l'application seule ; toute autre réponse refuse l'encadrement (contrat-api.md).
            var retour = string.Equals(contexte.Request.Path.Value, CheminRetourOidc, StringComparison.Ordinal);
            entetes["X-Frame-Options"] = retour && !essai ? "SAMEORIGIN" : "DENY";
            entetes["Referrer-Policy"] = "same-origin";
            if (politique is not null) entetes["Content-Security-Policy"] = retour ? politiqueRetour! : politique;
            if (contexte.Request.IsHttps) entetes["Strict-Transport-Security"] = "max-age=31536000";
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
        // Interface web construite (wwwroot/), servie à la racine ; tout chemin sans extension hors de /api/ rend index.html.
        var interfaceWeb = app.Environment.WebRootFileProvider.GetFileInfo("index.html").Exists;
        if (interfaceWeb)
        {
            app.UseDefaultFiles();
            app.UseStaticFiles();
        }
        if (oidc)
        {
            // Métadonnées de la ressource protégée (RFC 9728) : la ressource est l'adresse publique configurée ; sans elle,
            // l'origine de la requête (que l'appelant peut choisir : DEFAR_ADRESSE_PUBLIQUE est recommandée).
            var adresse = string.IsNullOrWhiteSpace(options.AdressePublique) ? null : options.AdressePublique.Trim().TrimEnd('/');
            app.MapMethods(AuthentificationOidc.CheminMetadonnees, [HttpMethods.Get, HttpMethods.Head], (HttpContext contexte) =>
                Results.Text(AuthentificationOidc.Metadonnees(adresse ?? $"{contexte.Request.Scheme}://{contexte.Request.Host}",
                    options.Oidc.Emetteur!, modele.App.Name).ToJsonString(), "application/json"));
        }
        app.Map("/api/{**reste}", (HttpContext contexte) => Servir(routeur, contexte, oidc));
        app.Map("/sante", (HttpContext contexte) => Servir(routeur, contexte, oidc));
        if (interfaceWeb) app.MapFallbackToFile("{*chemin:nonfile}", "index.html");
        // Icône que les navigateurs demandent d'office : 204 sans contenu si l'interface n'en fournit pas (contrat-api.md,
        // « Authentification », fichiers de l'interface web) ; tout autre fichier absent répond 404.
        if (interfaceWeb && !app.Environment.WebRootFileProvider.GetFileInfo("favicon.ico").Exists)
            app.MapMethods("/favicon.ico", [HttpMethods.Get, HttpMethods.Head], () => Results.NoContent());
        return app;
    }

    /// <summary>
    /// Production : applique les migrations en attente (dossier <see cref="OptionsDefar.Migrations"/>), puis compare la
    /// base au schéma du modèle ; un écart arrête le démarrage avec la liste des écarts.
    /// </summary>
    public static void PreparerBase(ModeleResolu modele, OptionsDefar options, string racine, ILogger journal)
    {
        IReadOnlyList<int> futures = [];
        if (options.AppliquerMigrations)
        {
            var dossier = Path.IsPathRooted(options.Migrations) ? options.Migrations : Path.Combine(racine, options.Migrations);
            var faites = ExecutantMigrations.Appliquer(options.ChaineConnexion!, options.Schema, dossier, out futures);
            if (faites.Count > 0) journal.LogInformation("Migrations appliquées : {Migrations}.", string.Join(", ", faites));
            else journal.LogInformation("Aucune migration en attente.");
        }
        // Retour en arrière : la base a été migrée par une version plus récente de l'application.
        var plusRecente = futures.Count == 0 ? null
            : $"la base a été migrée par une version plus récente de l'application (migration(s) {string.Join(", ", futures.Select(v => $"V{v}"))} " +
              "appliquée(s), absente(s) de cette version)";
        if (plusRecente is not null) journal.LogWarning("Base : {Avertissement}.", plusRecente);
        if (!options.VerifierBase) return;
        var verification = VerificationBase.Verifier(options.ChaineConnexion!, options.Schema, modele);
        foreach (var avertissement in verification.Avertissements) journal.LogWarning("Base : {Avertissement}.", avertissement);
        if (!verification.Conforme)
            throw new ErreurMigration(
                (plusRecente is null ? "" : $"{plusRecente} : redéployez la version qui l'a migrée, ou restaurez la sauvegarde prise avant ces " +
                    "migrations ; n'écrivez pas de migration pour cela.\n") +
                $"la base ne correspond pas au modèle ({verification.Ecarts.Count} écart(s)) :\n- {string.Join("\n- ", verification.Ecarts)}");
        journal.LogInformation("Base conforme au modèle (schéma « {Schema} »).", options.Schema);
    }

    /// <summary>Route du client web où revient le fournisseur d'identité (contrat-api.md, « Authentification »).</summary>
    public const string CheminRetourOidc = "/oidc/retour";

    /// <summary>
    /// Politique de contenu de la production : tout de l'origine de l'application, et l'origine du fournisseur d'identité
    /// (<c>connect-src</c>, <c>frame-src 'self' &lt;émetteur&gt;</c>, <c>form-action</c>). Aucun encadrement
    /// (<c>frame-ancestors 'none'</c>), sauf pour <c>/oidc/retour</c>, encadrable par l'application seule (<c>'self'</c>).
    /// </summary>
    public static string PolitiqueDeContenu(string? emetteur, bool encadrableParLApplication = false)
    {
        var fournisseur = Uri.TryCreate(emetteur, UriKind.Absolute, out var uri) ? $" {uri.GetLeftPart(UriPartial.Authority)}" : "";
        var ancetres = encadrableParLApplication ? "'self'" : "'none'";
        return $"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; " +
               $"connect-src 'self'{fournisseur}; frame-src 'self'{fournisseur}; form-action 'self'{fournisseur}; frame-ancestors {ancetres}; base-uri 'self'; object-src 'none'";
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
        // Garde : un schéma mené par les migrations (table de suivi présente) est celui d'une base de production ; le
        // mode essai, pointé dessus par erreur, en effacerait toutes les données.
        using (var garde = new NpgsqlCommand("SELECT to_regclass(@t) IS NOT NULL", connexion))
        {
            garde.Parameters.AddWithValue("t", $"{schema}.{NomsSql.Guillemets(ExecutantMigrations.TableSuivi)}");
            if (garde.ExecuteScalar() is true)
                throw new ErreurMigration(
                    $"mode essai refusé : le schéma « {options.Schema} » porte la table {ExecutantMigrations.TableSuivi}, c'est celui d'une base " +
                    "de production menée par les migrations ; le mode essai le supprimerait (Defar:Schema désigne le schéma d'essai)");
        }
        Executer($"DROP SCHEMA IF EXISTS {schema} CASCADE");
        Executer($"CREATE SCHEMA {schema}");
        Executer($"SET search_path TO {schema}");
        foreach (var instruction in SchemaSql.Instructions(modele)) Executer(instruction);
    }

    /// <summary>Traduit la requête HTTP pour le routeur, puis écrit sa réponse.</summary>
    public static async Task Servir(Routeur routeur, HttpContext contexte, bool oidc = false)
    {
        var requete = await LireRequete(contexte, oidc ? await AuthentificationOidc.Verifier(contexte) : null);
        var reponse = await Task.Run(() => routeur.Traiter(requete));
        var http = contexte.Response;
        http.StatusCode = reponse.Statut;
        foreach (var (nom, valeur) in reponse.Entetes ?? new Dictionary<string, string>()) http.Headers[nom] = valeur;
        if (reponse.TypeContenu is not null) http.ContentType = reponse.TypeContenu;
        var octets = reponse.OctetsDuCorps();
        if (octets.Length > 0) await http.Body.WriteAsync(octets);
    }

    private static async Task<Requete> LireRequete(HttpContext contexte, ResultatJeton? jeton)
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
            Jeton = jeton,
            Fichier = fichier,
            Formulaire = formulaire,
        };
    }
}
